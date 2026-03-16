import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { OrgDashboardSkeleton } from "@/components/skeletons";
import { useAuthState } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated")({
	component: AuthenticatedLayout,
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
