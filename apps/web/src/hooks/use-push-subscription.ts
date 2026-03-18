import { convexQuery } from "@convex-dev/react-query";
import { api } from "@project-manager/backend/convex/_generated/api";
import { env } from "@project-manager/env/web";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";

import { useAppMutation } from "@/lib/convex-mutation";

function getPermissionState() {
	if (typeof Notification === "undefined") {
		return "unsupported" as const;
	}
	return Notification.permission;
}

function subscribeToPermission(callback: () => void) {
	if (typeof navigator.permissions === "undefined") {
		return noop;
	}
	let cleanup = noop;
	navigator.permissions
		.query({ name: "notifications" })
		.then((status) => {
			status.addEventListener("change", callback);
			cleanup = () => status.removeEventListener("change", callback);
		})
		.catch(noop);
	return () => cleanup();
}

function noop() {
	// intentional no-op
}

export function usePushSubscription() {
	const permissionState = useSyncExternalStore(
		subscribeToPermission,
		getPermissionState,
		() => "unsupported" as const
	);

	const { data: isPushEnabled = false } = useQuery({
		...convexQuery(api.notifications.getPushEnabled, {}),
		select: (data) => data ?? false,
	});

	const { mutateAsync: saveSub } = useAppMutation(
		api.notifications.savePushSubscription
	);
	const { mutateAsync: removeSub } = useAppMutation(
		api.notifications.removePushSubscription
	);
	const { mutateAsync: setPushEnabled } = useAppMutation(
		api.notifications.setPushEnabled
	);

	const subscribe = useCallback(async () => {
		const vapidKey = env.VITE_VAPID_PUBLIC_KEY;
		if (!vapidKey) {
			throw new Error("VAPID public key not configured");
		}

		const permission = await Notification.requestPermission();
		if (permission !== "granted") {
			return false;
		}

		const registration = await navigator.serviceWorker.ready;
		let subscription = await registration.pushManager.getSubscription();

		if (!subscription) {
			subscription = await registration.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: vapidKey,
			});
		}

		const keys = subscription.toJSON().keys;
		if (!(keys?.p256dh && keys?.auth)) {
			throw new Error("Push subscription missing keys");
		}

		await saveSub({
			endpoint: subscription.endpoint,
			p256dh: keys.p256dh,
			auth: keys.auth,
		});
		await setPushEnabled({ enabled: true });
		return true;
	}, [saveSub, setPushEnabled]);

	const unsubscribe = useCallback(async () => {
		const registration = await navigator.serviceWorker.ready;
		const subscription = await registration.pushManager.getSubscription();

		if (subscription) {
			await removeSub({ endpoint: subscription.endpoint });
			await subscription.unsubscribe();
		}
		await setPushEnabled({ enabled: false });
	}, [removeSub, setPushEnabled]);

	return { isPushEnabled, permissionState, subscribe, unsubscribe };
}
