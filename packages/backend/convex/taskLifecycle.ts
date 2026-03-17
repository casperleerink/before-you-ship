import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { isProjectAssignmentCandidate, resolveUserNames } from "./helpers";

export interface BlockerInfo {
	assigneeId?: Id<"users">;
	assigneeName?: string;
	status: "ready" | "in_progress" | "done";
	taskId: Id<"tasks">;
	title: string;
}

type TaskLevel = "low" | "medium" | "high";

// ── Task creation ────────────────────────────────────────────────────────────

export async function validateTaskAssignee(
	ctx: MutationCtx,
	projectId: Id<"projects">,
	userId: Id<"users">
): Promise<void> {
	if (!(await isProjectAssignmentCandidate(ctx, projectId, userId))) {
		throw new Error("Selected assignee is not eligible for this project");
	}
}

export async function insertTask(
	ctx: MutationCtx,
	args: {
		affectedAreas: string[];
		assigneeId?: Id<"users">;
		brief: string;
		complexity: TaskLevel;
		conversationId: Id<"conversations">;
		effort: TaskLevel;
		projectId: Id<"projects">;
		risk: TaskLevel;
		title: string;
		urgency: TaskLevel;
	}
): Promise<Id<"tasks">> {
	const taskId = await ctx.db.insert("tasks", {
		...args,
		status: "ready",
		createdAt: Date.now(),
	});
	await ctx.scheduler.runAfter(1, internal.embeddings.generateTaskEmbedding, {
		taskId,
	});
	return taskId;
}

// ── Dependency primitives ────────────────────────────────────────────────────

export interface ResolvedDependency {
	blockedTaskId: Id<"tasks">;
	blockerTaskId: Id<"tasks">;
}

/**
 * Bulk write dependencies with deduplication.
 * Inserts with source="ai", state="active".
 * Receives already-resolved pairs — plan-domain clientId→taskId resolution stays in plans.ts.
 */
export async function insertDependencies(
	ctx: MutationCtx,
	projectId: Id<"projects">,
	pairs: ResolvedDependency[]
): Promise<void> {
	const seen = new Set<string>();
	const now = Date.now();

	await Promise.all(
		pairs.flatMap(({ blockedTaskId, blockerTaskId }) => {
			const key = `${blockedTaskId}:${blockerTaskId}`;
			if (seen.has(key)) {
				return [];
			}
			seen.add(key);
			return [
				ctx.db.insert("taskDependencies", {
					blockedTaskId,
					blockerTaskId,
					createdAt: now,
					projectId,
					source: "ai",
					state: "active",
					updatedAt: now,
				}),
			];
		})
	);
}

/**
 * Replace all dependencies for a task atomically.
 * Dismisses removed dependencies, inserts new ones.
 * Validates blocker tasks exist and are in same project.
 */
export async function replaceDependenciesForTask(
	ctx: MutationCtx,
	taskId: Id<"tasks">,
	nextBlockerIds: Id<"tasks">[]
): Promise<void> {
	const task = await ctx.db.get(taskId);
	if (!task) {
		throw new Error("Task not found");
	}

	const uniqueBlockerIds = [...new Set(nextBlockerIds)];
	for (const blockerTaskId of uniqueBlockerIds) {
		if (blockerTaskId === taskId) {
			throw new Error("Task cannot block itself");
		}
		const blockerTask = await ctx.db.get(blockerTaskId);
		if (!blockerTask) {
			throw new Error("Blocker task not found");
		}
		if (blockerTask.projectId !== task.projectId) {
			throw new Error("Blocker task must belong to the same project");
		}
	}

	const existingDependencies = await ctx.db
		.query("taskDependencies")
		.withIndex("by_projectId_blockedTaskId", (q) =>
			q.eq("projectId", task.projectId).eq("blockedTaskId", taskId)
		)
		.collect();

	const now = Date.now();
	const existingByKey = new Map(
		existingDependencies.map((dep) => [
			`${dep.blockedTaskId}:${dep.blockerTaskId}`,
			dep,
		])
	);
	const nextKeys = new Set(
		uniqueBlockerIds.map((blockerId) => `${taskId}:${blockerId}`)
	);

	// Dismiss removed dependencies
	await Promise.all(
		existingDependencies.flatMap((dep) => {
			const key = `${dep.blockedTaskId}:${dep.blockerTaskId}`;
			if (dep.state === "active" && !nextKeys.has(key)) {
				return [ctx.db.patch(dep._id, { state: "dismissed", updatedAt: now })];
			}
			return [];
		})
	);

	// Insert new dependencies
	await Promise.all(
		uniqueBlockerIds.flatMap((blockerTaskId) => {
			const key = `${taskId}:${blockerTaskId}`;
			if (existingByKey.has(key)) {
				return [];
			}
			return [
				ctx.db.insert("taskDependencies", {
					blockedTaskId: taskId,
					blockerTaskId,
					createdAt: now,
					projectId: task.projectId,
					source: "ai",
					state: "active",
					updatedAt: now,
				}),
			];
		})
	);
}

// ── Query helpers ────────────────────────────────────────────────────────────

/**
 * Fetches all active dependencies for given tasks, resolves blocker details and assignee names.
 * Filters out blockers with status "done".
 */
export async function resolveBlockers(
	ctx: QueryCtx,
	tasks: Doc<"tasks">[]
): Promise<Map<Id<"tasks">, BlockerInfo[]>> {
	const dependencyLists = await Promise.all(
		tasks.map((task) =>
			ctx.db
				.query("taskDependencies")
				.withIndex("by_projectId_blockedTaskId", (q) =>
					q.eq("projectId", task.projectId).eq("blockedTaskId", task._id)
				)
				.collect()
		)
	);

	const dependencies = dependencyLists
		.flat()
		.filter((dependency) => dependency.state === "active");

	const blockerTaskIds = [
		...new Set(dependencies.map((dependency) => dependency.blockerTaskId)),
	];
	const blockerTasks = await Promise.all(
		blockerTaskIds.map((taskId) => ctx.db.get(taskId))
	);
	const blockerMap = new Map(
		blockerTasks
			.filter((task): task is NonNullable<typeof task> => task !== null)
			.map((task) => [task._id, task])
	);

	const blockerAssigneeIds = blockerTasks.flatMap((task) =>
		task?.assigneeId ? [task.assigneeId] : []
	);
	const blockerAssigneeMap = await resolveUserNames(ctx, blockerAssigneeIds);

	const blockersByTask = new Map<Id<"tasks">, BlockerInfo[]>();

	for (const [index, task] of tasks.entries()) {
		const unresolvedBlockers = dependencyLists[index]
			.filter((dependency) => dependency.state === "active")
			.flatMap((dependency) => {
				const blockerTask = blockerMap.get(dependency.blockerTaskId);
				if (!blockerTask || blockerTask.status === "done") {
					return [];
				}
				return [
					{
						assigneeId: blockerTask.assigneeId,
						assigneeName: blockerTask.assigneeId
							? blockerAssigneeMap.get(blockerTask.assigneeId)?.name
							: undefined,
						status: blockerTask.status,
						taskId: blockerTask._id,
						title: blockerTask.title,
					},
				];
			});
		blockersByTask.set(task._id, unresolvedBlockers);
	}

	return blockersByTask;
}
