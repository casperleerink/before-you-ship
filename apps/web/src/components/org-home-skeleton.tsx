import { Skeleton } from "@/components/ui/skeleton";

export default function OrgHomeSkeleton() {
	return (
		<div className="container mx-auto max-w-2xl px-4 py-12">
			<Skeleton className="mx-auto mb-8 h-9 w-56" />
			<div className="mb-8 space-y-3">
				<div className="rounded-xl border border-border p-6">
					<Skeleton className="mb-2 h-5 w-40" />
					<Skeleton className="h-4 w-24" />
				</div>
				<div className="rounded-xl border border-border p-6">
					<Skeleton className="mb-2 h-5 w-40" />
					<Skeleton className="h-4 w-24" />
				</div>
			</div>
			<div className="rounded-xl border border-border p-6">
				<Skeleton className="mb-4 h-5 w-48" />
				<Skeleton className="mb-4 h-9 w-full" />
				<Skeleton className="h-9 w-full" />
			</div>
		</div>
	);
}
