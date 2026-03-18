import { Link, useMatch } from "@tanstack/react-router";
import { useAuthState } from "@/lib/auth";
import NotificationBell from "./notification-bell";
import { Skeleton } from "./ui/skeleton";
import UserMenu from "./user-menu";

export default function Header() {
	const { isAuthenticated, isPending } = useAuthState();
	const isProjectRoute = useMatch({
		from: "/_authenticated/$orgSlug/projects/$projectId",
		shouldThrow: false,
	});

	if (isProjectRoute) {
		return null;
	}

	return (
		<header className="border-border border-b">
			<div className="flex items-center justify-between px-6 py-3">
				{isPending ? (
					<>
						<Skeleton className="h-5 w-28" />
						<Skeleton className="h-8 w-8 rounded-full" />
					</>
				) : (
					<>
						<nav className="flex items-center gap-4 font-medium text-sm">
							{isAuthenticated ? (
								<Link to="/">Organizations</Link>
							) : (
								<Link to="/sign-in">Sign In</Link>
							)}
						</nav>
						{isAuthenticated ? (
							<div className="flex items-center gap-2">
								<NotificationBell align="end" />
								<UserMenu compact />
							</div>
						) : null}
					</>
				)}
			</div>
		</header>
	);
}
