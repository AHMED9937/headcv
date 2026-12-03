import type { AtsImpact, AtsIssue } from "@headcv/resume/ats";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { CheckIcon, SparkleIcon, WarningCircleIcon, WarningIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { listUnresolvedPlaceholders, resolvePlaceholders } from "@headcv/content/utils";
import { AccordionContent, AccordionItem, AccordionTrigger } from "@headcv/ui/components/accordion";
import { Badge } from "@headcv/ui/components/badge";
import { Button } from "@headcv/ui/components/button";
import { Input } from "@headcv/ui/components/input";
import { Label } from "@headcv/ui/components/label";
import { Spinner } from "@headcv/ui/components/spinner";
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

				{issue.rewrite && line ? (
					// A new suggestion starts with empty blanks.
					<AtsSuggestion key={issue.rewrite} issue={issue} rewrite={issue.rewrite} />
				) : (
					<div className="flex flex-wrap gap-2">
						{line && ai.available && <SuggestButton issue={issue} />}
						<EditActions
							onEditManually={() => editIssue(issue)}
							onEditWithAI={ai.available ? () => ai.askAI(issue) : undefined}
						/>
					</div>
				)}
			</AccordionContent>
		</AccordionItem>
	);
}

/** Asks the AI for a version of a line that has no suggestion yet. */
function SuggestButton({ issue }: { issue: AtsIssue }) {
	const { ai } = useAts();
	const isBusy = ai.isAnalyzing || ai.regenerating === issue.line?.hash;

	return (
		<Button size="sm" className="gap-1.5 max-lg:min-h-11" disabled={isBusy} onClick={() => ai.suggest(issue)}>
			{isBusy ? (
				<Spinner className="size-3.5" aria-hidden="true" />
			) : (
				<SparkleIcon weight="fill" className="size-3.5" aria-hidden="true" />
			)}
			<Trans>Suggest a fix</Trans>
		</Button>
	);
}

/** Names of the gaps the AI leaves where only the user knows the number. */
function getPlaceholderLabel(placeholder: string): string {
	const [name = "", count] = placeholder.split(" ");
	const label =
		{
			number: t({ comment: "A blank in an AI suggestion the user fills in", message: "Number" }),
			percent: t({ comment: "A blank in an AI suggestion the user fills in", message: "Percent" }),
			amount: t({ comment: "A blank in an AI suggestion the user fills in", message: "Amount" }),
			time: t({ comment: "A blank in an AI suggestion the user fills in", message: "Time" }),
			people: t({ comment: "A blank in an AI suggestion the user fills in", message: "People" }),
			how: t({ comment: "A blank in an AI suggestion the user fills in", message: "How you did it" }),
			outcome: t({ comment: "A blank in an AI suggestion the user fills in", message: "What it achieved" }),
		}[name] ?? name;
	return count ? `${label} ${count}` : label;
}

/** The AI's version of a line: what changes, the blanks only the user can fill, and Keep. */
function AtsSuggestion({ issue, rewrite }: { issue: AtsIssue; rewrite: string }) {
	const { editIssue, ai } = useAts();
	const id = useId();
	const [values, setValues] = useState<Record<string, string>>({});
	const line = issue.line;
	if (!line) return null;

	const blanks = listUnresolvedPlaceholders(rewrite);
	const { text, unresolved } = resolvePlaceholders(rewrite, values);
	const isRegenerating = ai.regenerating === line.hash;

	return (
		<div className="space-y-3 rounded-xl border border-primary/20 bg-background p-3">
			<p className="flex items-center gap-1.5 font-semibold text-primary text-sm">
				<SparkleIcon weight="fill" className="size-4" aria-hidden="true" />
				<Trans>AI suggestion</Trans>
			</p>
			{/* The current line is quoted above, so only the new version is shown here. */}
			<p
				className="whitespace-pre-wrap break-words rounded-lg border border-green-200 bg-green-50 p-3 text-green-950 leading-relaxed dark:border-green-900 dark:bg-green-950/30 dark:text-green-50"
				dir="auto"
			>
				{text}
			</p>
			<p className="text-muted-foreground text-sm">
				<Trans>Keep it only if every word is true for you.</Trans>
			</p>

			{blanks.length > 0 && (
				<fieldset className="space-y-2">
					<legend className="text-sm">
						<Trans>Fill in the blanks with what is true before you keep this line.</Trans>
					</legend>
					<div className="grid @md:grid-cols-2 gap-2">
						{blanks.map((blank) => (
							<div key={blank} className="space-y-1">
								<Label htmlFor={`${id}-${blank}`}>{getPlaceholderLabel(blank)}</Label>
								<Input
									id={`${id}-${blank}`}
									value={values[blank] ?? ""}
									onChange={(event) => setValues((current) => ({ ...current, [blank]: event.target.value }))}
									className="max-lg:min-h-11"
								/>
							</div>
						))}
					</div>
				</fieldset>
			)}

			{line.hasLink && (
				<p className="text-muted-foreground text-sm">
					<Trans>This line has a link, so edit it by hand to keep the link.</Trans>
				</p>
			)}

			<div className="flex flex-wrap gap-2">
				{!line.hasLink && (
					<Button
						size="sm"
						className="gap-1.5 max-lg:min-h-11"
						disabled={unresolved.length > 0 || isRegenerating}
						onClick={() => ai.keep(issue, text)}
						title={unresolved.length > 0 ? t`Fill in the blanks first` : undefined}
					>
						<CheckIcon className="size-3.5" weight="bold" aria-hidden="true" />
						<Trans>Keep</Trans>
					</Button>
				)}
				<EditActions
					onEditManually={() => editIssue(issue)}
					onEditWithAI={() => ai.askAI(issue)}
					onRegenerate={() => ai.regenerate(issue)}
					isBusy={isRegenerating}
				/>
			</div>
		</div>
	);
}
