import type { ReactNode } from "react";
import type { AtsGrade } from "./ats-labels";
import { ScrollArea } from "@headcv/ui/components/scroll-area";
import { cn } from "@headcv/utils/style";
import { getGrade } from "./ats-labels";

// The plain success, warning and danger tokens are too faint for text; their `-dark` versions read well in both themes.
export const gradeTextClassName: Record<AtsGrade, string> = {
	strong: "text-success-dark",
	fair: "text-warning-dark",
	weak: "text-danger-dark",
};

const gradeFillClassName: Record<AtsGrade, string> = {
	strong: "bg-success",
	fair: "bg-warning",
	weak: "bg-danger",
};

/** Scrolls on its own, and ends clear of the floating AI button. */
export function AtsScrollArea({ children }: { children: ReactNode }) {
	return (
		<ScrollArea className="@container h-full min-h-0 min-w-0">
			<div className="mx-auto max-w-3xl space-y-4 p-4 pb-24 sm:p-6 sm:pb-28">{children}</div>
		</ScrollArea>
	);
}

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** The overall score as a ring. The number inside is the information; the ring only illustrates it. */
export function AtsRing({ score }: { score: number }) {
	const grade = getGrade(score);

	return (
		<div className="relative size-28 shrink-0">
			<svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
				<circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="9" className="stroke-muted" />
				<circle
					cx="50"
					cy="50"
					r={RADIUS}
					fill="none"
					strokeWidth="9"
					strokeLinecap="round"
					strokeDasharray={CIRCUMFERENCE}
					strokeDashoffset={CIRCUMFERENCE * (1 - score / 100)}
					className={cn(
						"stroke-current transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none",
						score === 0 && "opacity-0",
						grade === "strong" ? "text-success" : grade === "fair" ? "text-warning" : "text-danger",
					)}
				/>
			</svg>
			<span className="absolute inset-0 flex items-center justify-center font-bold font-sans text-3xl text-foreground tabular-nums rtl:font-arabic">
				{score}
			</span>
		</div>
	);
}

/** A thin bar that illustrates a score written next to it. */
export function AtsMeter({ score }: { score: number }) {
	return (
		<div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
			<div
				className={cn(
					"h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
					gradeFillClassName[getGrade(score)],
				)}
				style={{ width: `${score}%` }}
			/>
		</div>
	);
}
