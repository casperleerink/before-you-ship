import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Building2 } from "lucide-react";

import { RouteError } from "@/components/route-error";
import { RouteNotFound } from "@/components/route-not-found";
import { OrgDashboardSkeleton } from "@/components/skeletons";
import { organizationBySlugQuery } from "@/lib/convex-query-options";
import { OrgProvider } from "@/lib/org-context";

export const Route = createFileRoute("/_authenticated/$orgSlug")({
	loader: async ({ context, params }) => {
		await context.queryClient.ensureQueryData(
			organizationBySlugQuery(params.orgSlug)
		);
	},
	component: OrgLayout,
	errorComponent: RouteError,
	notFoundComponent: () => <RouteNotFound />,
});

function OrgLayout() {
	const { orgSlug } = Route.useParams();
	const { data: org, isPending } = useQuery(organizationBySlugQuery(orgSlug));

	if (isPending) {
		return <OrgDashboardSkeleton />;
	}

	if (!org) {
		return (
			<RouteNotFound
				description="This organization doesn't exist or you don't have access to it."
				icon={Building2}
				title="Organization not found"
			/>
		);
	}

	return (
		<OrgProvider org={org}>
			<Outlet />
		</OrgProvider>
	);
}
