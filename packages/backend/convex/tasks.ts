import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internalMutation, mutation, query } from "./_generated/server";
import {
	getAppUser,
	getOrgMembership,
	getProjectMember,
	isProjectAssignmentCandidate,
	requireProjectMember,
} from "./helpers";
import {
	taskLevelValidator,
	taskStatusValidator,
	taskUrgencyValidator,
} from "./schema";
import { insertTask, resolveBlockers } from "./taskLifecycle";
import {
	compareTaskScores,
	computeBlocksCounts,
	scoreTask,
} from "./taskScoring";

// ── Notification helper ──────────────────────────────────────────────────────

function scheduleTaskAssignedNotification(
	ctx: MutationCtx,
	opts: {
		assigneeId: Id<"users">;
		taskId: Id<"tasks">;
		taskTitle: string;
		projectId: Id<"projects">;
		actorName: string;
		actorId?: Id<"users">;
	}
) {
	return ctx.scheduler.runAfter(0, internal.notifications.create, {
		userId: opts.assigneeId,
		type: "task_assigned" as const,
		taskId: opts.taskId,
		taskTitle: opts.taskTitle,
		projectId: opts.projectId,
		actorName: opts.actorName,
		actorId: opts.actorId,
	});
}

// ── Queries ──────────────────────────────────────────────────────────────────

export const list = query({
	args: {
		projectId: v.id("projects"),
	},
	handler: async (ctx, args) => {
		const auth = await getProjectMember(ctx, args.projectId);
		if (!auth) {
			return [];
		}

		return ctx.db
			.query("tasks")
			.withIndex("by_projectId_createdAt", (q) =>
				q.eq("projectId", args.projectId)
			)
			.order("desc")
			.collect();
	},
});

export const listByAssignee = query({
	args: {
		orgId: v.id("organizations"),
	},
	handler: async (ctx, args) => {
		const appUser = await getAppUser(ctx);
		if (!appUser) {
			return [];
		}

		const membership = await getOrgMembership(ctx, args.orgId, appUser._id);
		if (!membership) {
			return [];
		}

		const tasks = await ctx.db
			.query("tasks")
			.withIndex("by_assigneeId", (q) => q.eq("assigneeId", appUser._id))
			.order("desc")
			.collect();

		// Filter to only tasks belonging to projects in this org and collect names
		const projectIds = [...new Set(tasks.map((t) => t.projectId))];
		const projects = await Promise.all(projectIds.map((id) => ctx.db.get(id)));
		const projectMap = new Map<(typeof tasks)[number]["projectId"], string>();
		for (const p of projects) {
			if (p && p.organizationId === args.orgId) {
				projectMap.set(p._id, p.name);
			}
		}

		const orgTasks = tasks.filter((t) => projectMap.has(t.projectId));

		return orgTasks.map((task) => ({
			...task,
			projectName: projectMap.get(task.projectId) ?? "Unknown",
		}));
	},
});

export const listMyRankedQueue = query({
	args: {
		orgId: v.id("organizations"),
	},
	handler: async (ctx, args) => {
		const appUser = await getAppUser(ctx);
		if (!appUser) {
			return [];
		}

		const membership = await getOrgMembership(ctx, args.orgId, appUser._id);
		if (!membership) {
			return [];
		}

		const assignedTasks = await ctx.db
			.query("tasks")
			.withIndex("by_assigneeId", (q) => q.eq("assigneeId", appUser._id))
			.order("desc")
			.collect();

		const projectIds = [
			...new Set(assignedTasks.map((task) => task.projectId)),
		];
		const projects = await Promise.all(
			projectIds.map((projectId) => ctx.db.get(projectId))
		);
		const projectInfoMap = new Map<
			Id<"projects">,
			{ name: string; color: string | undefined }
		>();
		for (const project of projects) {
			if (project && project.organizationId === args.orgId) {
				projectInfoMap.set(project._id, {
					name: project.name,
					color: project.color,
				});
			}
		}

		const openTasks = assignedTasks.filter(
			(task) => task.status !== "done" && projectInfoMap.has(task.projectId)
		);

		const blockersByTask = await resolveBlockers(ctx, openTasks);
		const myTaskIds = new Set(openTasks.map((task) => task._id));
		const blocksMyTasksCount = computeBlocksCounts(myTaskIds, blockersByTask);

		const rankedTasks = openTasks
			.map((task) => {
				const blockedBy = blockersByTask.get(task._id) ?? [];
				const blocksCount = blocksMyTasksCount.get(task._id) ?? 0;
				const score = scoreTask(
					{
						blocksCount,
						createdAt: task.createdAt,
						isBlocked: blockedBy.length > 0,
						risk: task.risk,
						status: task.status,
						urgency: task.urgency,
					},
					blockedBy[0]?.title
				);
				return {
					...task,
					blockedBy,
					blocksMyTasksCount: blocksCount,
					isBlocked: score.isBlocked,
					projectColor: projectInfoMap.get(task.projectId)?.color,
					projectName: projectInfoMap.get(task.projectId)?.name ?? "Unknown",
					rankReasons: score.rankReasons,
					_score: score,
				};
			})
			.sort((a, b) => compareTaskScores(a._score, b._score));

		return rankedTasks.map((task, index) => {
			const { _score, ...rest } = task;
			return { ...rest, rank: index + 1 };
		});
	},
});

export const listPrioritized = query({
	args: {
		projectId: v.id("projects"),
	},
	handler: async (ctx, args) => {
		const auth = await getProjectMember(ctx, args.projectId);
		if (!auth) {
			return [];
		}

		const allTasks = await ctx.db
			.query("tasks")
			.withIndex("by_projectId_createdAt", (q) =>
				q.eq("projectId", args.projectId)
			)
			.order("desc")
			.collect();

		const openTasks = allTasks.filter((task) => task.status !== "done");
		const doneTasks = allTasks.filter((task) => task.status === "done");

		const blockersByTask = await resolveBlockers(ctx, openTasks);
		const allOpenTaskIds = new Set(openTasks.map((t) => t._id));
		const globalBlocksCount = computeBlocksCounts(
			allOpenTaskIds,
			blockersByTask
		);

		// Global priority sort (no round-robin interleaving)
		const scored = openTasks
			.map((task) => {
				const blockedBy = blockersByTask.get(task._id) ?? [];
				const blocksCount = globalBlocksCount.get(task._id) ?? 0;
				const score = scoreTask({
					blocksCount,
					createdAt: task.createdAt,
					isBlocked: blockedBy.length > 0,
					risk: task.risk,
					status: task.status,
					urgency: task.urgency,
				});
				return { task, score };
			})
			.sort((a, b) => compareTaskScores(a.score, b.score))
			.map(({ task }) => task);

		// Append done tasks at the end (by creation time desc, already sorted)
		return [...scored, ...doneTasks];
	},
});

export const getById = query({
	args: {
		taskId: v.id("tasks"),
	},
	handler: async (ctx, args) => {
		const [appUser, task] = await Promise.all([
			getAppUser(ctx),
			ctx.db.get(args.taskId),
		]);
		if (!(appUser && task)) {
			return null;
		}

		const project = await ctx.db.get(task.projectId);
		if (!project) {
			return null;
		}

		const membership = await getOrgMembership(
			ctx,
			project.organizationId,
			appUser._id
		);
		if (!membership) {
			return null;
		}

		return task;
	},
});

export const update = mutation({
	args: {
		taskId: v.id("tasks"),
		status: v.optional(taskStatusValidator),
		assigneeId: v.optional(v.union(v.id("users"), v.null())),
		urgency: v.optional(taskUrgencyValidator),
	},
	handler: async (ctx, args) => {
		const task = await ctx.db.get(args.taskId);
		if (!task) {
			throw new Error("Task not found");
		}
		const { appUser } = await requireProjectMember(ctx, task.projectId);

		const updates: Partial<
			Pick<typeof task, "status" | "assigneeId" | "urgency">
		> = {};
		if (args.status !== undefined) {
			updates.status = args.status;
		}
		if (args.assigneeId !== undefined) {
			if (
				args.assigneeId !== null &&
				!(await isProjectAssignmentCandidate(
					ctx,
					task.projectId,
					args.assigneeId
				))
			) {
				throw new Error("Selected assignee is not eligible for this project");
			}
			updates.assigneeId =
				args.assigneeId === null ? undefined : args.assigneeId;
		}
		if (args.urgency !== undefined) {
			updates.urgency = args.urgency;
		}

		await ctx.db.patch(args.taskId, updates);

		const parts: string[] = [];
		if (args.status !== undefined) {
			parts.push(`changed status to ${args.status}`);
		}
		if (args.assigneeId !== undefined) {
			parts.push(args.assigneeId === null ? "unassigned" : "reassigned");
		}
		if (args.urgency !== undefined) {
			parts.push(`changed urgency to ${args.urgency}`);
		}

		await ctx.scheduler.runAfter(0, internal.activity.record, {
			projectId: task.projectId,
			userId: appUser._id,
			action: "updated",
			entityType: "task",
			entityId: args.taskId,
			description: parts.join(", "),
		});

		// Notify assignee (skip self-assignment)
		if (
			args.assigneeId !== undefined &&
			args.assigneeId !== null &&
			args.assigneeId !== appUser._id
		) {
			await scheduleTaskAssignedNotification(ctx, {
				assigneeId: args.assigneeId,
				taskId: args.taskId,
				taskTitle: task.title,
				projectId: task.projectId,
				actorName: appUser.name,
				actorId: appUser._id,
			});
		}
	},
});

export const createFromAgent = internalMutation({
	args: {
		projectId: v.id("projects"),
		conversationId: v.id("conversations"),
		title: v.string(),
		brief: v.string(),
		affectedAreas: v.array(v.string()),
		risk: taskLevelValidator,
		complexity: taskLevelValidator,
		effort: taskLevelValidator,
		urgency: taskUrgencyValidator,
		assigneeId: v.optional(v.id("users")),
	},
	handler: async (ctx, args) => {
		if (
			args.assigneeId &&
			!(await isProjectAssignmentCandidate(
				ctx,
				args.projectId,
				args.assigneeId
			))
		) {
			throw new Error("Selected assignee is not eligible for this project");
		}
		const taskId = await insertTask(ctx, args);

		if (args.assigneeId) {
			await scheduleTaskAssignedNotification(ctx, {
				assigneeId: args.assigneeId,
				taskId,
				taskTitle: args.title,
				projectId: args.projectId,
				actorName: "AI Agent",
			});
		}

		return taskId;
	},
});

export const updateFromAgent = internalMutation({
	args: {
		taskId: v.id("tasks"),
		projectId: v.id("projects"),
		status: v.optional(taskStatusValidator),
		brief: v.optional(v.string()),
		affectedAreas: v.optional(v.array(v.string())),
		risk: v.optional(taskLevelValidator),
		complexity: v.optional(taskLevelValidator),
		effort: v.optional(taskLevelValidator),
		urgency: v.optional(taskUrgencyValidator),
		assigneeId: v.optional(v.id("users")),
	},
	handler: async (ctx, args) => {
		const task = await ctx.db.get(args.taskId);
		if (!task) {
			throw new Error("Task not found");
		}
		if (task.projectId !== args.projectId) {
			throw new Error("Task does not belong to this project");
		}

		if (
			args.assigneeId &&
			!(await isProjectAssignmentCandidate(
				ctx,
				args.projectId,
				args.assigneeId
			))
		) {
			throw new Error("Selected assignee is not eligible for this project");
		}

		const updates: Partial<
			Pick<
				typeof task,
				| "status"
				| "brief"
				| "affectedAreas"
				| "risk"
				| "complexity"
				| "effort"
				| "urgency"
				| "assigneeId"
			>
		> = {};
		if (args.status !== undefined) {
			updates.status = args.status;
		}
		if (args.brief !== undefined) {
			updates.brief = args.brief;
		}
		if (args.affectedAreas !== undefined) {
			updates.affectedAreas = args.affectedAreas;
		}
		if (args.risk !== undefined) {
			updates.risk = args.risk;
		}
		if (args.complexity !== undefined) {
			updates.complexity = args.complexity;
		}
		if (args.effort !== undefined) {
			updates.effort = args.effort;
		}
		if (args.urgency !== undefined) {
			updates.urgency = args.urgency;
		}
		if (args.assigneeId !== undefined) {
			updates.assigneeId = args.assigneeId;
		}

		await ctx.db.patch(args.taskId, updates);

		if (args.brief !== undefined) {
			await ctx.scheduler.runAfter(
				0,
				internal.embeddings.generateTaskEmbedding,
				{ taskId: args.taskId }
			);
		}

		// Notify assignee when AI changes assignment
		if (args.assigneeId && args.assigneeId !== task.assigneeId) {
			await scheduleTaskAssignedNotification(ctx, {
				assigneeId: args.assigneeId,
				taskId: args.taskId,
				taskTitle: task.title,
				projectId: args.projectId,
				actorName: "AI Agent",
			});
		}

		return args.taskId;
	},
});

// ── Dependency handlers (migrated from taskDependencies.ts) ──────────────────

export const listDependenciesForTask = query({
	args: {
		taskId: v.id("tasks"),
	},
	handler: async (ctx, args) => {
		const [appUser, task] = await Promise.all([
			getAppUser(ctx),
			ctx.db.get(args.taskId),
		]);
		if (!(appUser && task)) {
			return [];
		}

		const project = await ctx.db.get(task.projectId);
		if (!project) {
			return [];
		}

		const membership = await getOrgMembership(
			ctx,
			project.organizationId,
			appUser._id
		);
		if (!membership) {
			return [];
		}

		const dependencies = await ctx.db
			.query("taskDependencies")
			.withIndex("by_projectId_blockedTaskId", (q) =>
				q.eq("projectId", task.projectId).eq("blockedTaskId", task._id)
			)
			.collect();

		const activeDependencies = dependencies.filter(
			(dependency) => dependency.state === "active"
		);
		const blockerTasks = await Promise.all(
			activeDependencies.map((dependency) =>
				ctx.db.get(dependency.blockerTaskId)
			)
		);
		const assignees = await Promise.all(
			blockerTasks.map((blockerTask) =>
				blockerTask?.assigneeId ? ctx.db.get(blockerTask.assigneeId) : null
			)
		);

		return activeDependencies
			.map((dependency, index) => {
				const blockerTask = blockerTasks[index];
				if (!blockerTask || blockerTask.status === "done") {
					return null;
				}

				return {
					_id: dependency._id,
					blockerTask: {
						_id: blockerTask._id,
						assigneeId: blockerTask.assigneeId,
						assigneeName: assignees[index]?.name,
						status: blockerTask.status,
						title: blockerTask.title,
					},
					state: dependency.state,
				};
			})
			.filter(
				(dependency): dependency is NonNullable<typeof dependency> =>
					dependency !== null
			);
	},
});

export const dismissDependency = mutation({
	args: {
		dependencyId: v.id("taskDependencies"),
	},
	handler: async (ctx, args) => {
		const dependency = await ctx.db.get(args.dependencyId);
		if (!dependency) {
			throw new Error("Dependency not found");
		}

		await requireProjectMember(ctx, dependency.projectId);

		if (dependency.state === "dismissed") {
			return;
		}

		await ctx.db.patch(args.dependencyId, {
			state: "dismissed",
			updatedAt: Date.now(),
		});
	},
});
