export type { ProjectColorName } from "@project-manager/backend/convex/schema";

import type { ProjectColorName } from "@project-manager/backend/convex/schema";
import { Check } from "lucide-react";
import { useTheme } from "next-themes";
import { useState } from "react";

import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface ProjectColor {
	dark: string;
	light: string;
	name: ProjectColorName;
}

export const PROJECT_COLORS: ProjectColor[] = [
	{ name: "blue", light: "oklch(0.55 0.24 260)", dark: "oklch(0.65 0.22 260)" },
	{
		name: "violet",
		light: "oklch(0.55 0.24 290)",
		dark: "oklch(0.65 0.22 290)",
	},
	{
		name: "emerald",
		light: "oklch(0.55 0.2 160)",
		dark: "oklch(0.65 0.19 160)",
	},
	{
		name: "amber",
		light: "oklch(0.65 0.2 80)",
		dark: "oklch(0.75 0.18 80)",
	},
	{ name: "rose", light: "oklch(0.55 0.24 15)", dark: "oklch(0.65 0.22 15)" },
	{ name: "cyan", light: "oklch(0.55 0.15 200)", dark: "oklch(0.65 0.15 200)" },
	{ name: "pink", light: "oklch(0.55 0.24 330)", dark: "oklch(0.65 0.22 330)" },
	{ name: "teal", light: "oklch(0.55 0.15 180)", dark: "oklch(0.65 0.15 180)" },
];

const COLOR_BY_NAME = new Map(PROJECT_COLORS.map((c) => [c.name, c]));

function hashName(name: string): number {
	let hash = 0;
	for (const char of name) {
		hash = hash * 31 + char.charCodeAt(0);
	}
	return Math.abs(hash);
}

function resolveColor(
	color: ProjectColor,
	resolvedTheme: string | undefined
): string {
	return resolvedTheme === "dark" ? color.dark : color.light;
}

export function getProjectColor(
	name: string,
	colorOverride?: string
): ProjectColor {
	if (colorOverride) {
		const found = COLOR_BY_NAME.get(colorOverride as ProjectColorName);
		if (found) {
			return found;
		}
	}
	return PROJECT_COLORS[hashName(name) % PROJECT_COLORS.length];
}

export function ProjectDot({
	name,
	color,
	className,
}: {
	name: string;
	color?: string;
	className?: string;
}) {
	const { resolvedTheme } = useTheme();
	const projectColor = getProjectColor(name, color);

	return (
		<div
			className={cn("h-2.5 w-2.5 shrink-0 rounded-full", className)}
			style={{ backgroundColor: resolveColor(projectColor, resolvedTheme) }}
		/>
	);
}

export function ProjectColorPicker({
	name,
	color,
	onColorChange,
	className,
}: {
	name: string;
	color?: string;
	onColorChange: (colorName: ProjectColorName) => void;
	className?: string;
}) {
	const { resolvedTheme } = useTheme();
	const currentColor = getProjectColor(name, color);
	const [open, setOpen] = useState(false);

	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger
				className={cn(
					"inline-flex shrink-0 cursor-pointer rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring",
					className
				)}
			>
				<ProjectDot color={color} name={name} />
			</PopoverTrigger>
			<PopoverContent className="w-auto p-2">
				<div className="grid grid-cols-4 gap-1.5">
					{PROJECT_COLORS.map((c) => {
						const isSelected = c.name === currentColor.name;
						return (
							<button
								aria-label={c.name}
								className="flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-ring"
								key={c.name}
								onClick={() => {
									onColorChange(c.name);
									setOpen(false);
								}}
								style={{
									backgroundColor: resolveColor(c, resolvedTheme),
								}}
								type="button"
							>
								{isSelected && <Check className="h-3.5 w-3.5 text-white" />}
							</button>
						);
					})}
				</div>
			</PopoverContent>
		</Popover>
	);
}
