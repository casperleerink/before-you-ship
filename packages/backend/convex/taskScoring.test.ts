import { describe, expect, test } from "vitest";

import {
	compareTaskScores,
	computeBlocksCounts,
	scoreTask,
} from "./taskScoring";

function makeInput(
	overrides: Partial<Parameters<typeof scoreTask>[0]> = {}
): Parameters<typeof scoreTask>[0] {
	return {
		blocksCount: 0,
		createdAt: 1000,
		isBlocked: false,
		risk: "low",
		status: "ready",
		urgency: "medium",
		...overrides,
	};
}

describe("scoreTask", () => {
	test("produces rankReasons for a blocked task", () => {
		const score = scoreTask(
			makeInput({ isBlocked: true }),
			"Set up API contract"
		);
		expect(score.isBlocked).toBe(true);
		expect(score.rankReasons).toContain("Blocked by Set up API contract");
	});

	test("produces unblocks reason when blocksCount > 0", () => {
		const score = scoreTask(makeInput({ blocksCount: 2 }));
		expect(score.hasUnblocks).toBe(true);
		expect(score.rankReasons).toContain("Unblocks 2 tasks");
	});

	test("singular unblocks reason for blocksCount === 1", () => {
		const score = scoreTask(makeInput({ blocksCount: 1 }));
		expect(score.rankReasons).toContain("Unblocks 1 task");
	});

	test("includes urgency reason for non-low urgency", () => {
		expect(scoreTask(makeInput({ urgency: "high" })).rankReasons).toContain(
			"High urgency"
		);
		expect(scoreTask(makeInput({ urgency: "medium" })).rankReasons).toContain(
			"Medium urgency"
		);
		expect(scoreTask(makeInput({ urgency: "low" })).rankReasons).not.toContain(
			"Low urgency"
		);
	});

	test("includes high risk reason", () => {
		expect(scoreTask(makeInput({ risk: "high" })).rankReasons).toContain(
			"High risk"
		);
		expect(scoreTask(makeInput({ risk: "medium" })).rankReasons).not.toContain(
			"High risk"
		);
	});

	test("includes in-progress reason", () => {
		expect(
			scoreTask(makeInput({ status: "in_progress" })).rankReasons
		).toContain("Already in progress");
	});

	test("defaults to 'Ready to pick up' when no special conditions", () => {
		const score = scoreTask(makeInput({ urgency: "low" }));
		expect(score.rankReasons).toEqual(["Ready to pick up"]);
	});

	test("limits reasons to 3", () => {
		const score = scoreTask(
			makeInput({
				blocksCount: 1,
				isBlocked: true,
				risk: "high",
				status: "in_progress",
				urgency: "high",
			}),
			"Other task"
		);
		expect(score.rankReasons).toHaveLength(3);
	});
});

describe("compareTaskScores", () => {
	function compare(
		a: Partial<Parameters<typeof scoreTask>[0]>,
		b: Partial<Parameters<typeof scoreTask>[0]>
	) {
		return compareTaskScores(scoreTask(makeInput(a)), scoreTask(makeInput(b)));
	}

	test("not-blocked sorts before blocked", () => {
		expect(compare({ isBlocked: false }, { isBlocked: true })).toBeLessThan(0);
	});

	test("unblocks-others sorts before no-unblocks", () => {
		expect(compare({ blocksCount: 1 }, { blocksCount: 0 })).toBeLessThan(0);
	});

	test("higher urgency sorts before lower urgency", () => {
		expect(compare({ urgency: "high" }, { urgency: "medium" })).toBeLessThan(0);
		expect(compare({ urgency: "medium" }, { urgency: "low" })).toBeLessThan(0);
	});

	test("higher risk sorts before lower risk", () => {
		expect(compare({ risk: "high" }, { risk: "medium" })).toBeLessThan(0);
	});

	test("in_progress sorts before ready", () => {
		expect(
			compare({ status: "in_progress" }, { status: "ready" })
		).toBeLessThan(0);
	});

	test("more blocks count sorts before fewer", () => {
		expect(compare({ blocksCount: 3 }, { blocksCount: 1 })).toBeLessThan(0);
	});

	test("older creation sorts before newer (FIFO)", () => {
		expect(compare({ createdAt: 100 }, { createdAt: 200 })).toBeLessThan(0);
	});

	test("blocked status dominates urgency", () => {
		// Blocked high-urgency should sort AFTER unblocked low-urgency
		expect(
			compare(
				{ isBlocked: true, urgency: "high" },
				{ isBlocked: false, urgency: "low" }
			)
		).toBeGreaterThan(0);
	});

	test("unblocks dominates urgency", () => {
		// Task that unblocks others with low urgency beats high urgency with no unblocks
		expect(
			compare(
				{ blocksCount: 1, urgency: "low" },
				{ blocksCount: 0, urgency: "high" }
			)
		).toBeLessThan(0);
	});

	test("equal tasks return 0", () => {
		expect(compare({}, {})).toBe(0);
	});
});

describe("computeBlocksCounts", () => {
	test("counts how many tasks each blocker unblocks within the set", () => {
		const taskA = "taskA" as any;
		const taskB = "taskB" as any;
		const taskC = "taskC" as any;

		const taskIds = new Set([taskA, taskB, taskC]);
		const blockersByTask = new Map([
			[taskB, [{ taskId: taskA }]], // B is blocked by A
			[taskC, [{ taskId: taskA }]], // C is blocked by A
		]);

		const counts = computeBlocksCounts(taskIds, blockersByTask);
		expect(counts.get(taskA)).toBe(2); // A unblocks B and C
		expect(counts.get(taskB)).toBe(0);
		expect(counts.get(taskC)).toBe(0);
	});

	test("ignores blockers outside the task set", () => {
		const taskA = "taskA" as any;
		const taskB = "taskB" as any;
		const external = "external" as any;

		const taskIds = new Set([taskA, taskB]);
		const blockersByTask = new Map([
			[taskA, [{ taskId: external }]], // blocker not in set
		]);

		const counts = computeBlocksCounts(taskIds, blockersByTask);
		expect(counts.get(taskA)).toBe(0);
		expect(counts.get(taskB)).toBe(0);
	});
});
