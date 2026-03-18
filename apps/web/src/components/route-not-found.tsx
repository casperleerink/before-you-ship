import { Link } from "@tanstack/react-router";
import { ArrowLeft, Compass, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RouteNotFound({
	icon: Icon = Compass,
	title = "Page not found",
	description = "The page you're looking for doesn't exist or has been moved.",
}: {
	icon?: LucideIcon;
	title?: string;
	description?: string;
} = {}) {
	return (
		<div className="flex h-full items-center justify-center px-4">
			<div className="w-full max-w-md space-y-6 text-center">
				<div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-muted">
					<Icon className="h-8 w-8 text-muted-foreground" />
				</div>

				<div className="space-y-2">
					<h1 className="font-semibold text-xl tracking-tight">{title}</h1>
					<p className="text-muted-foreground text-sm leading-relaxed">
						{description}
					</p>
				</div>

				<Button render={<Link to="/" />} size="sm" variant="outline">
					<ArrowLeft data-icon="inline-start" />
					Back to home
				</Button>
			</div>
		</div>
	);
}
