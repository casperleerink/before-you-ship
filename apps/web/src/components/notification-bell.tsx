import { api } from "@project-manager/backend/convex/_generated/api";
import type { Id } from "@project-manager/backend/convex/_generated/dataModel";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Bell, CheckCheck } from "lucide-react";
import { useMemo } from "react";

import { useAppMutation } from "@/lib/convex-mutation";
import { notificationsListQuery } from "@/lib/convex-query-options";
import { cn, formatRelativeTime } from "@/lib/utils";

import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

export default function NotificationBell({
	align,
	expanded,
}: {
	align?: "start" | "center" | "end";
	expanded?: boolean;
}) {
	const navigate = useNavigate();
	const { data: notifications = [] } = useQuery(notificationsListQuery());
	const unreadCount = useMemo(
		() => notifications.filter((n) => !n.isRead).length,
		[notifications]
	);
	const { mutate: markAsRead } = useAppMutation(api.notifications.markAsRead);
	const { mutate: markAllAsRead } = useAppMutation(
		api.notifications.markAllAsRead
	);

	function handleNotificationClick(notification: {
		_id: Id<"notifications">;
		isRead: boolean;
		orgSlug: string;
		taskId: Id<"tasks">;
	}) {
		if (!notification.isRead) {
			markAsRead({ notificationId: notification._id });
		}
		navigate({
			to: "/$orgSlug",
			params: { orgSlug: notification.orgSlug },
			search: { tab: "my-tasks", taskId: notification.taskId },
		});
	}

	return (
		<Popover>
			<PopoverTrigger
				className={cn(
					"relative flex shrink-0 items-center transition-colors",
					expanded
						? "w-full gap-2 rounded-md px-3 py-2 text-muted-foreground text-sm hover:bg-accent/50 hover:text-accent-foreground"
						: "h-7 w-7 justify-center rounded-md border border-border text-muted-foreground hover:bg-accent"
				)}
			>
				<Bell className="h-4 w-4" />
				{expanded && "Notifications"}
				{unreadCount > 0 && (
					<span
						className={cn(
							"flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-medium text-[10px] text-primary-foreground",
							expanded ? "ml-auto" : "absolute -top-1 -right-1"
						)}
					>
						{unreadCount > 99 ? "99+" : unreadCount}
					</span>
				)}
				{!expanded && <span className="sr-only">Notifications</span>}
			</PopoverTrigger>
			<PopoverContent align={align} className="w-80 p-0">
				<div className="flex items-center justify-between border-b px-3 py-2">
					<h3 className="font-semibold text-sm">Notifications</h3>
					{unreadCount > 0 && (
						<button
							className="flex items-center gap-1 text-muted-foreground text-xs transition-colors hover:text-foreground"
							onClick={() => markAllAsRead({})}
							type="button"
						>
							<CheckCheck className="h-3 w-3" />
							Mark all read
						</button>
					)}
				</div>
				<div className="max-h-80 overflow-y-auto">
					{notifications.length === 0 ? (
						<div className="px-3 py-8 text-center text-muted-foreground text-sm">
							No notifications yet
						</div>
					) : (
						notifications.map((notification) => (
							<button
								className={cn(
									"flex w-full gap-3 border-b px-3 py-2.5 text-left transition-colors last:border-b-0 hover:bg-accent/50",
									!notification.isRead && "bg-accent/30"
								)}
								key={notification._id}
								onClick={() => handleNotificationClick(notification)}
								type="button"
							>
								{!notification.isRead && (
									<span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
								)}
								<div
									className={cn(
										"min-w-0 flex-1",
										notification.isRead && "pl-5"
									)}
								>
									<p className="text-sm">
										<span className="font-medium">
											{notification.actorName}
										</span>{" "}
										assigned you{" "}
										<span className="font-medium">
											{notification.taskTitle}
										</span>
									</p>
									<p className="mt-0.5 text-muted-foreground text-xs">
										{formatRelativeTime(notification.createdAt)}
									</p>
								</div>
							</button>
						))
					)}
				</div>
			</PopoverContent>
		</Popover>
	);
}
