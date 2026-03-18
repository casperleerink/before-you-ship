import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { RouteError } from "@/components/route-error";
import { RouteNotFound } from "@/components/route-not-found";
import { OrgDashboardSkeleton } from "@/components/skeletons";
import { useAuthState } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated")({
	component: AuthenticatedLayout,
	errorComponent: RouteError,
	notFoundComponent: () => <RouteNotFound />,
});

function AuthenticatedLayout() {
	const { isAuthenticated, isPending } = useAuthState();
	const navigate = useNavigate();

	useEffect(() => {
		if (!(isPending || isAuthenticated)) {
			navigate({ to: "/sign-in" });
		}
	}, [isAuthenticated, isPending, navigate]);

	if (isPending) {
		return <OrgDashboardSkeleton />;
	}

	if (!isAuthenticated) {
		return null;
	}

	return <Outlet />;
}
