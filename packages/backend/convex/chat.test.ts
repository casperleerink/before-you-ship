import { expect, test } from "vitest";

import { createActor, createConversationGraph } from "../test/fixtures";
import { api } from "./_generated/api";
import { initConvexTest } from "./test.setup";

test("chat.sendMessage rejects users outside the conversation project", async () => {
	const t = initConvexTest();
	const owner = await createActor(t, {
		email: "owner@example.com",
		name: "Owner",
	});
	const outsider = await createActor(t, {
		email: "outsider@example.com",
		name: "Outsider",
	});
	const { conversationId } = await createConversationGraph(t, owner);
	const threadId = await t.run(async (ctx) => {
		const conversation = await ctx.db.get(conversationId);
		if (!conversation) {
			throw new Error("Conversation not found");
		}
		return conversation.threadId;
	});

	await expect(
		outsider.as.mutation(api.chat.sendMessage, {
			prompt: "Can I access this?",
			threadId,
		})
	).rejects.toThrow("Not a member of this organization");
});
