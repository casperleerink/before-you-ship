"use node";

import { v } from "convex/values";
import webpush from "web-push";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";

export const sendPush = internalAction({
	args: {
		notificationId: v.id("notifications"),
	},
	handler: async (ctx, args) => {
		const notification = await ctx.runQuery(internal.notifications.getById, {
			notificationId: args.notificationId,
		});
		if (!notification) {
			return;
		}

		// Fetch push status and subscriptions in parallel
		const [user, subscriptions] = await Promise.all([
			ctx.runQuery(internal.notifications.getUserPushStatus, {
				userId: notification.userId,
			}),
			ctx.runQuery(internal.notifications.listPushSubscriptions, {
				userId: notification.userId,
			}),
		]);
		if (!user?.pushEnabled || subscriptions.length === 0) {
			return;
		}

		const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
		const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
		const vapidSubject = process.env.VAPID_SUBJECT;
		if (!(vapidPublicKey && vapidPrivateKey && vapidSubject)) {
			console.warn("VAPID keys not configured, skipping push notification");
			return;
		}

		webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

		const url = `/${notification.orgSlug}?tab=my-tasks&taskId=${notification.taskId}`;
		const payload = JSON.stringify({
			title: "Task Assigned",
			body: `${notification.actorName} assigned you "${notification.taskTitle}"`,
			url,
		});

		const expiredEndpoints: Id<"pushSubscriptions">[] = [];

		await Promise.all(
			subscriptions.map(async (sub) => {
				try {
					await webpush.sendNotification(
						{
							endpoint: sub.endpoint,
							keys: { p256dh: sub.p256dh, auth: sub.auth },
						},
						payload
					);
				} catch (error: unknown) {
					const statusCode =
						error instanceof webpush.WebPushError ? error.statusCode : 0;
					if (statusCode === 404 || statusCode === 410) {
						expiredEndpoints.push(sub._id);
					}
				}
			})
		);

		if (expiredEndpoints.length > 0) {
			await ctx.runMutation(internal.notifications.removeExpiredSubscriptions, {
				ids: expiredEndpoints,
			});
		}
	},
});
