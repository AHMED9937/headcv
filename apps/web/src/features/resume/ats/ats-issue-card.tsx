import type { AtsImpact, AtsIssue } from "@headcv/resume/ats";
import { Trans } from "@lingui/react/macro";
import { WarningCircleIcon, WarningIcon } from "@phosphor-icons/react";
import { AccordionContent, AccordionItem, AccordionTrigger } from "@headcv/ui/components/accordion";
import { Badge } from "@headcv/ui/components/badge";
import { cn } from "@headcv/utils/style";
import { EditActions } from "@/features/resume/builder/edit-actions";
import { useAts } from "./ats-context";
import { formatPoints, getCategoryLabel, getCheckText, getImpactLabel } from "./ats-labels";

const MAX_DETAILS = 12;

/** Impact is said in words and shown by the icon's shape, so it never depends on telling colors apart. */
const impactClassName: Record<AtsImpact, string> = {
	high: "text-danger-dark",
	medium: "text-warning-dark",
	low: "text-muted-foreground",
};

export function AtsIssueCard({ issue }: { issue: AtsIssue }) {
	const { editIssue, ai } = useAts();
	const { checks, line, details, points, impact, category } = issue;
	const [first, ...others] = checks.map(getCheckText);
	const ImpactIcon = impact === "high" ? WarningIcon : WarningCircleIcon;

	return (
		<AccordionItem
			id={`ats-issue-${issue.id}`}
			value={issue.id}
			className="scroll-m-4 rounded-2xl border not-last:border-b bg-background has-aria-expanded:border-primary/40 has-aria-expanded:shadow-sm"
		>
			<AccordionTrigger className="min-h-11 items-center gap-3 px-4 py-3 font-sans hover:no-underline rtl:font-arabic">
				<ImpactIcon
					weight={impact === "low" ? "regular" : "fill"}
					className={cn("size-5 shrink-0", impactClassName[impact])}
					aria-hidden="true"
				/>
				<span className="min-w-0 flex-1 space-y-0.5">
					<span className="block font-semibold">{first?.title}</span>
					{line && <span className="line-clamp-1 font-normal text-muted-foreground text-xs">{line.text}</span>}
					<span className="block font-normal text-muted-foreground text-xs">
						{getCategoryLabel(category)} · {getImpactLabel(impact)}
					</span>
				</span>
				<Badge variant="secondary" className="tabular-nums">
					<span className="sr-only">
						<Trans>Points:</Trans>
					</span>
					<span dir="ltr">{formatPoints(points)}</span>
				</Badge>
			</AccordionTrigger>

			<AccordionContent className="space-y-3 border-t px-4 pt-3 pb-4">
				{line && (
					<blockquote className="break-words rounded-e-lg border-warning border-s-4 bg-warning/10 px-3 py-2" dir="auto">
						{line.text}
					</blockquote>
				)}

				<p className="text-muted-foreground">{first?.why}</p>
				{others.map(({ title, why }) => (
					<p key={title}>
						<span className="font-medium">{title}.</span> <span className="text-muted-foreground">{why}</span>
					</p>
				))}

				{details.length > 0 && (
					<ul className="flex flex-wrap gap-1.5" aria-label={first?.title}>
						{details.slice(0, MAX_DETAILS).map((detail, index) => (
							<li key={`${detail}-${index}`}>
								<Badge variant="outline" className="h-auto max-w-full whitespace-normal" render={<span dir="auto" />}>
									{detail}
								</Badge>
							</li>
						))}
						{details.length > MAX_DETAILS && (
							<li className="self-center text-muted-foreground text-xs">
								<Trans>and {details.length - MAX_DETAILS} more</Trans>
							</li>
						)}
					</ul>
				)}

				{/* The fix is the user's: by hand, or with the AI Assistant and a prompt written for this issue. */}
				<EditActions
					onEditManually={() => editIssue(issue)}
					onEditWithAI={ai.available ? () => ai.askAI(issue) : undefined}
				/>
			</AccordionContent>
		</AccordionItem>
	);
}
