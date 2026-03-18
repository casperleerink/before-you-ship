import {
	type ErrorComponentProps,
	Link,
	useRouter,
} from "@tanstack/react-router";
import { AlertCircle, ArrowLeft, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RouteError({ error, reset }: ErrorComponentProps) {
	const router = useRouter();
	const message =
		error instanceof Error ? error.message : "An unexpected error occurred";

	return (
		<div className="flex h-full items-center justify-center px-4">
			<div className="w-full max-w-md space-y-6 text-center">
				<div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-destructive/10">
					<AlertCircle className="h-8 w-8 text-destructive" />
				</div>

				<div className="space-y-2">
					<h1 className="font-semibold text-xl tracking-tight">
						Something went wrong
					</h1>
					<p className="text-muted-foreground text-sm leading-relaxed">
						{message}
					</p>
				</div>

				<div className="flex items-center justify-center gap-3">
					<Button
						onClick={() => {
							reset();
							router.invalidate();
						}}
						size="sm"
						variant="outline"
					>
						<RotateCcw data-icon="inline-start" />
						Try again
					</Button>
					<Button render={<Link to="/" />} size="sm" variant="ghost">
						<ArrowLeft data-icon="inline-start" />
						Go home
					</Button>
				</div>
			</div>
		</div>
	);
}
