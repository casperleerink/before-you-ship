import type { Id } from "./_generated/dataModel";

type TaskLevel = "low" | "medium" | "high";

export interface ScoredTaskInput {
	blocksCount: number;
	createdAt: number;
	isBlocked: boolean;
	risk: TaskLevel;
	status: "ready" | "in_progress" | "done";
	urgency: TaskLevel;
}

export interface TaskScore {
	blocksCount: number;
	createdAt: number;
	hasUnblocks: boolean;
	isBlocked: boolean;
	isInProgress: boolean;
	rankReasons: string[];
	riskWeight: number;
	urgencyWeight: number;
}

function levelWeight(level: TaskLevel): number {
	switch (level) {
		case "high":
			return 3;
		case "medium":
			return 2;
		default:
			return 1;
	}
}

function urgencyReason(urgency: TaskLevel): string {
	switch (urgency) {
		case "high":
			return "High urgency";
		case "medium":
			return "Medium urgency";
		default:
			return "Low urgency";
	}
}

/**
 * Single pass produces both sort values AND reason labels — impossible to drift.
 * Lexicographic comparison: blocked > unblocks > urgency > risk > status > blocks count > creation time
 */
export function scoreTask(
	task: ScoredTaskInput,
	blockerTitle?: string
): TaskScore {
	const reasons: string[] = [];

	if (task.isBlocked) {
		reasons.push(`Blocked by ${blockerTitle ?? "another task"}`);
	}
	if (task.blocksCount > 0) {
		reasons.push(
			`Unblocks ${task.blocksCount} task${task.blocksCount === 1 ? "" : "s"}`
		);
	}
	if (task.urgency !== "low") {
		reasons.push(urgencyReason(task.urgency));
	}
	if (task.risk === "high") {
		reasons.push("High risk");
	}
	if (task.status === "in_progress") {
		reasons.push("Already in progress");
	}
	if (reasons.length === 0) {
		reasons.push("Ready to pick up");
	}

	return {
		isBlocked: task.isBlocked,
		hasUnblocks: task.blocksCount > 0,
		urgencyWeight: levelWeight(task.urgency),
		riskWeight: levelWeight(task.risk),
		isInProgress: task.status === "in_progress",
		blocksCount: task.blocksCount,
		createdAt: task.createdAt,
		rankReasons: reasons.slice(0, 3),
	};
}

/**
 * Lexicographic comparison over TaskScore fields.
 * Order: blocked → unblocks → urgency → risk → in_progress → blocks count → creation time (FIFO)
 */
export function compareTaskScores(a: TaskScore, b: TaskScore): number {
	const comparisons = [
		// Not blocked beats blocked
		Number(a.isBlocked) - Number(b.isBlocked),
		// Has unblocks beats no unblocks
		Number(b.hasUnblocks) - Number(a.hasUnblocks),
		// Higher urgency beats lower
		b.urgencyWeight - a.urgencyWeight,
		// Higher risk beats lower
		b.riskWeight - a.riskWeight,
		// In-progress beats not in-progress
		Number(b.isInProgress) - Number(a.isInProgress),
		// More blocks beats fewer
		b.blocksCount - a.blocksCount,
		// Older beats newer (FIFO)
		a.createdAt - b.createdAt,
	];

	return comparisons.find((c) => c !== 0) ?? 0;
}

/**
 * Count how many tasks in a set each task unblocks.
 */
export function computeBlocksCounts(
	taskIds: Set<Id<"tasks">>,
	blockersByTask: Map<Id<"tasks">, { taskId: Id<"tasks"> }[]>
): Map<Id<"tasks">, number> {
	const blocksCount = new Map<Id<"tasks">, number>(
		[...taskIds].map((id) => [id, 0])
	);
	for (const [taskId, blockers] of blockersByTask) {
		if (!taskIds.has(taskId)) {
			continue;
		}
		for (const blocker of blockers) {
			if (taskIds.has(blocker.taskId)) {
				blocksCount.set(
					blocker.taskId,
					(blocksCount.get(blocker.taskId) ?? 0) + 1
				);
			}
		}
	}
	return blocksCount;
}
