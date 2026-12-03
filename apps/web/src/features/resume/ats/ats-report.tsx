import type { AtsCategory, AtsReport } from "@headcv/resume/ats";
import { t } from "@lingui/core/macro";
import { Plural, Trans } from "@lingui/react/macro";
import { CheckCircleIcon, InfoIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { ATS_CATEGORIES, ATS_CHECKS, ATS_WEIGHTS } from "@headcv/resume/ats";
import { Accordion } from "@headcv/ui/components/accordion";
import { Button } from "@headcv/ui/components/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@headcv/ui/components/popover";
import { cn } from "@headcv/utils/style";
import { AtsAiBar, AtsFixes, AtsJobCard } from "./ats-ai-panel";
import { useAts } from "./ats-context";
import { AtsIssueCard } from "./ats-issue-card";
import { getCategoryLabel, getCheckText, getGrade, getGradeLabel } from "./ats-labels";
import { AtsMeter, AtsRing, AtsScrollArea, gradeTextClassName } from "./ats-score";

export function AtsReportView({ report }: { report: AtsReport }) {
	const { selectedIssueId, selectIssue, ai } = useAts();
	const [filter, setFilter] = useState<AtsCategory | null>(null);

	const selected = report.issues.find(({ id }) => id === selectedIssueId);
	// An issue opened from the content side must be visible, whatever the list was filtered by.
	const activeFilter = selected && filter && selected.category !== filter ? null : filter;
	const issues = activeFilter ? report.issues.filter(({ category }) => category === activeFilter) : report.issues;

	useEffect(() => {
		if (!selected?.id) return;
		const card = document.getElementById(`ats-issue-${selected.id}`);
		card?.scrollIntoView({ behavior: "smooth", block: "nearest" });
	}, [selected?.id]);

	return (
		<AtsScrollArea>
			<ScoreCard
				report={report}
				filter={activeFilter}
				onFilterChange={(category) => {
					selectIssue(null);
					setFilter(category === activeFilter ? null : category);
				}}
			/>

			<AtsJobCard report={report} />

			<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
				<h3 className="font-sans font-semibold text-base rtl:font-arabic">
					<Plural value={issues.length} one="# issue" other="# issues" />
					{activeFilter && <span className="text-muted-foreground"> · {getCategoryLabel(activeFilter)}</span>}
				</h3>
				{issues.length > 1 && (
					<p className="text-muted-foreground text-xs">
						<Trans>Most valuable fix first</Trans>
					</p>
				)}
			</div>

			{issues.length === 0 ? (
				<div className="flex flex-col items-center gap-2 rounded-2xl border bg-background p-8 text-center">
					<CheckCircleIcon weight="fill" className="size-8 text-success-dark" aria-hidden="true" />
					<p className="font-medium">
						<Trans>Nothing left to fix here</Trans>
					</p>
				</div>
			) : (
				<Accordion
					className="gap-2"
					value={selected ? [selected.id] : []}
					onValueChange={(value: string[]) => selectIssue(value[0] ?? null)}
				>
					{issues.map((issue) => (
						<AtsIssueCard key={issue.id} issue={issue} />
					))}
				</Accordion>
			)}

			<AtsFixes fixes={ai.fixes} />
		</AtsScrollArea>
	);
}

type ScoreCardProps = {
	report: AtsReport;
	filter: AtsCategory | null;
	onFilterChange: (category: AtsCategory) => void;
};

function ScoreCard({ report, filter, onFilterChange }: ScoreCardProps) {
	const { overall, categories } = report;
	const grade = getGrade(overall);

	return (
		<section className="space-y-5 rounded-2xl border bg-background p-4 shadow-sm sm:p-6" aria-labelledby="ats-title">
			<div className="flex items-center justify-between gap-2">
				<h2 id="ats-title" className="font-display font-semibold text-xl sm:text-2xl rtl:font-arabic">
					<Trans>HeadCV ATS Score</Trans>
				</h2>
				<HowItWorks />
			</div>

			<div className="flex @lg:flex-row flex-col items-center @lg:gap-6 gap-5">
				<div className="flex flex-col items-center gap-1.5">
					<AtsRing score={overall} />
					<p className="font-semibold text-sm">
						<Trans>Overall Score</Trans>
					</p>
					<p className={cn("font-medium text-sm", gradeTextClassName[grade])}>{getGradeLabel(grade)}</p>
					<p className="sr-only" aria-live="polite">
						<Trans>Overall Score: {overall} out of 100</Trans>
					</p>
				</div>

				<fieldset className="w-full flex-1 space-y-1" aria-label={t`Filter issues by category`}>
					{ATS_CATEGORIES.map((category) => {
						const { score, issues } = categories[category];
						return (
							<button
								key={category}
								type="button"
								aria-pressed={filter === category}
								onClick={() => onFilterChange(category)}
								className={cn(
									"min-h-11 w-full space-y-1.5 rounded-xl border border-transparent px-3 py-2 text-start transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
									filter === category && "border-primary/30 bg-primary/5",
								)}
							>
								<span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
									<span className="font-medium">{getCategoryLabel(category)}</span>
									<span className="text-muted-foreground text-xs">
										<Plural value={issues} one="# issue" other="# issues" />
										<span className="ms-2 font-semibold text-foreground tabular-nums">{score}</span>
									</span>
								</span>
								<AtsMeter score={score} />
							</button>
						);
					})}
				</fieldset>
			</div>
			<AtsAiBar />
		</section>
	);
}

/** Everything the score checks and how much it counts. A score nobody can check is a score nobody trusts. */
function HowItWorks() {
	const checks = Object.entries(ATS_CHECKS) as [
		keyof typeof ATS_CHECKS,
		(typeof ATS_CHECKS)[keyof typeof ATS_CHECKS],
	][];

	return (
		<Popover>
			<PopoverTrigger
				render={
					<Button variant="ghost" size="sm" className="shrink-0 gap-1.5 max-lg:min-h-11 max-lg:min-w-11">
						<InfoIcon aria-hidden="true" />
						{/* Icon only where the title needs the room. */}
						<span className="sr-only @md:not-sr-only">
							<Trans>How it works</Trans>
						</span>
					</Button>
				}
			/>
			<PopoverContent align="end" className="max-h-[min(28rem,70svh)] w-80 overflow-y-auto p-4">
				<PopoverTitle className="font-semibold">
					<Trans>How your score is calculated</Trans>
				</PopoverTitle>
				<p className="text-muted-foreground">
					<Trans>
						HeadCV checks what applicant tracking systems and recruiters look for. Fixed rules calculate every point, so
						the score never changes by chance.
					</Trans>
				</p>
				<p className="text-muted-foreground">
					<Trans>Strong lines follow the XYZ formula: accomplished X, as measured by Y, by doing Z.</Trans>
				</p>
				{ATS_CATEGORIES.map((category) => (
					<div key={category} className="space-y-1">
						<p className="flex justify-between gap-3 font-medium">
							<span>{getCategoryLabel(category)}</span>
							<span className="tabular-nums">{ATS_WEIGHTS[category]}%</span>
						</p>
						<ul className="list-disc space-y-0.5 ps-5 text-muted-foreground text-xs">
							{checks
								.filter(([, { category: own }]) => own === category)
								.map(([check]) => (
									<li key={check}>{getCheckText(check).title}</li>
								))}
						</ul>
					</div>
				))}
			</PopoverContent>
		</Popover>
	);
}
