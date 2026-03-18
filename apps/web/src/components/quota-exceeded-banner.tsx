import { AlertTriangle } from "lucide-react";

export function QuotaExceededBanner({ message }: { message: string }) {
	return (
		<div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
			<AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
			<div className="space-y-1">
				<p className="font-medium text-amber-700 text-sm dark:text-amber-400">
					Daily message limit reached
				</p>
				<p className="text-muted-foreground text-sm">{message}</p>
			</div>
		</div>
	);
}
