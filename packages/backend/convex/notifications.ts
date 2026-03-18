import { v } from "convex/values";

import { internal } from "./_generated/api";
import {
	internalMutation,
	internalQuery,
	mutation,
	query,
} from "./_generated/server";
import { getAppUser, requireUser } from "./helpers";

// ── Queries ──────────────────────────────────────────────────────────────────

export const list = query({
	args: {},
	handler: async (ctx) => {
		const appUser = await getAppUser(ctx);
		if (!appUser) {
			return [];
		}

		return ctx.db
			.query("notifications")
			.withIndex("by_userId_createdAt", (q) => q.eq("userId", appUser._id))
			.order("desc")
			.take(50);
	},
});

export const getPushEnabled = query({
	args: {},
	handler: async (ctx) => {
		const appUser = await getAppUser(ctx);
		if (!appUser) {
			return false;
		}
		return appUser.pushEnabled ?? false;
	},
});

// ── Mutations ────────────────────────────────────────────────────────────────

export const markAsRead = mutation({
	args: {
		notificationId: v.id("notifications"),
	},
	handler: async (ctx, args) => {
		const appUser = await requireUser(ctx);

		const notification = await ctx.db.get(args.notificationId);
		if (!notification || notification.userId !== appUser._id) {
			throw new Error("Notification not found");
		}

		await ctx.db.patch(args.notificationId, { isRead: true });
	},
});

export const markAllAsRead = mutation({
	args: {},
	handler: async (ctx) => {
		const appUser = await requireUser(ctx);

		const unread = await ctx.db
			.query("notifications")
			.withIndex("by_userId_isRead", (q) =>
				q.eq("userId", appUser._id).eq("isRead", false)
			)
			.collect();

		await Promise.all(unread.map((n) => ctx.db.patch(n._id, { isRead: true })));
	},
});

export const savePushSubscription = mutation({
	args: {
		endpoint: v.string(),
		p256dh: v.string(),
		auth: v.string(),
	},
	handler: async (ctx, args) => {
		const appUser = await requireUser(ctx);

		// Upsert by endpoint
		const existing = await ctx.db
			.query("pushSubscriptions")
			.withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint))
			.first();

		if (existing) {
			await ctx.db.patch(existing._id, {
				userId: appUser._id,
				p256dh: args.p256dh,
				auth: args.auth,
			});
		} else {
			await ctx.db.insert("pushSubscriptions", {
				userId: appUser._id,
				endpoint: args.endpoint,
				p256dh: args.p256dh,
				auth: args.auth,
				createdAt: Date.now(),
			});
		}
	},
});

export const removePushSubscription = mutation({
	args: {
		endpoint: v.string(),
	},
	handler: async (ctx, args) => {
		const appUser = await requireUser(ctx);

		const sub = await ctx.db
			.query("pushSubscriptions")
			.withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint))
			.first();

		if (sub && sub.userId === appUser._id) {
			await ctx.db.delete(sub._id);
		}
	},
});

export const setPushEnabled = mutation({
	args: {
		enabled: v.boolean(),
	},
	handler: async (ctx, args) => {
		const appUser = await requireUser(ctx);
		await ctx.db.patch(appUser._id, { pushEnabled: args.enabled });
	},
});

// ── Internal mutations ───────────────────────────────────────────────────────

export const create = internalMutation({
	args: {
		userId: v.id("users"),
		type: v.literal("task_assigned"),
		taskId: v.id("tasks"),
		taskTitle: v.string(),
		projectId: v.id("projects"),
		actorName: v.string(),
		actorId: v.optional(v.id("users")),
	},
	handler: async (ctx, args) => {
		// Resolve orgSlug from project → org
		const project = await ctx.db.get(args.projectId);
		if (!project) {
			return;
		}

		const org = await ctx.db.get(project.organizationId);
		if (!org) {
			return;
		}

		const notificationId = await ctx.db.insert("notifications", {
			userId: args.userId,
			type: args.type,
			taskId: args.taskId,
			taskTitle: args.taskTitle,
			projectId: args.projectId,
			orgSlug: org.slug,
			actorName: args.actorName,
			actorId: args.actorId,
			isRead: false,
			createdAt: Date.now(),
		});

		// Schedule push notification delivery
		await ctx.scheduler.runAfter(0, internal.notificationsPush.sendPush, {
			notificationId,
		});
	},
});

export const cleanupOld = internalMutation({
	args: {},
	handler: async (ctx) => {
		const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

		// Use index to scan only old notifications, then filter for read
		const oldNotifications = await ctx.db
			.query("notifications")
			.withIndex("by_createdAt", (q) => q.lt("createdAt", thirtyDaysAgo))
			.filter((q) => q.eq(q.field("isRead"), true))
			.take(500);

		await Promise.all(oldNotifications.map((n) => ctx.db.delete(n._id)));
	},
});

// ── Internal query helpers (used by sendPush action) ─────────────────────────

export const getById = internalQuery({
	args: { notificationId: v.id("notifications") },
	handler: (ctx, args) => {
		return ctx.db.get(args.notificationId);
	},
});

export const getUserPushStatus = internalQuery({
	args: { userId: v.id("users") },
	handler: async (ctx, args) => {
		const user = await ctx.db.get(args.userId);
		if (!user) {
			return null;
		}
		return { pushEnabled: user.pushEnabled ?? false };
	},
});

export const listPushSubscriptions = internalQuery({
	args: { userId: v.id("users") },
	handler: (ctx, args) => {
		return ctx.db
			.query("pushSubscriptions")
			.withIndex("by_userId", (q) => q.eq("userId", args.userId))
			.collect();
	},
});

export const removeExpiredSubscriptions = internalMutation({
	args: { ids: v.array(v.id("pushSubscriptions")) },
	handler: async (ctx, args) => {
		await Promise.all(args.ids.map((id) => ctx.db.delete(id)));
	},
});
