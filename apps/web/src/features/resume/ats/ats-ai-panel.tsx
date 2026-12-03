import type { AtsReport } from "@headcv/resume/ats";
import type { AtsFix } from "./ats-ai";
import { t } from "@lingui/core/macro";
import { Plural, Trans } from "@lingui/react/macro";
import { ArrowUUpLeftIcon, BriefcaseIcon, CaretDownIcon, CheckCircleIcon, SparkleIcon } from "@phosphor-icons/react";
import { ATS_JOB_DESCRIPTION_MAX_LENGTH } from "@headcv/schema/resume/analysis";
import { Button } from "@headcv/ui/components/button";
import { Spinner } from "@headcv/ui/components/spinner";
import { JobDescriptionField } from "@/features/resume/job-description-field";
import { useAts } from "./ats-context";

/** Runs the AI check, and says whether what is on screen has been checked. */
export function AtsAiBar() {
	const { ai } = useAts();
	if (!ai.available) return null;

	if (ai.isAnalyzing) {
		return (
			<p role="status" className="flex items-center gap-2 rounded-xl bg-primary/5 px-3 py-2.5 text-sm">
				{/* The sentence is the status; the spinner only decorates it. */}
				<Spinner className="size-4" role="presentation" aria-hidden="true" />
				<Trans>AI is checking your resume…</Trans>
			</p>
		);
	}

	if (ai.status === "current") {
		return (
			<p className="flex items-center gap-2 rounded-xl bg-success/10 px-3 py-2.5 text-sm text-success-dark">
				<CheckCircleIcon weight="fill" className="size-4 shrink-0" aria-hidden="true" />
				<Trans>Every line has been checked by AI.</Trans>
			</p>
		);
	}

	return (
		<div className="flex @md:flex-row flex-col @md:items-center @md:justify-between gap-3 rounded-xl bg-primary/5 p-3">
			<p className="text-sm">
				{ai.status === "never" ? (
					<Trans>Let AI check every line and suggest better wording that keeps your facts.</Trans>
				) : ai.outdated ? (
					<Trans>The AI checks have improved. Check again to see what they find.</Trans>
				) : ai.changes > 0 ? (
					<Plural
						value={ai.changes}
						one="# line changed since the last AI check."
						other="# lines changed since the last AI check."
					/>
				) : (
					<Trans>Your target role changed since the last AI check.</Trans>
				)}
			</p>
			<Button className="@md:min-h-9 min-h-11 shrink-0 gap-2" onClick={() => ai.analyze()}>
				<SparkleIcon weight="fill" className="size-4" aria-hidden="true" />
				{ai.status === "never" ? <Trans>Analyze with AI</Trans> : <Trans>Check again</Trans>}
			</Button>
		</div>
	);
}

/** The job post the keywords are matched against. Collapsed until the user wants it. */
export function AtsJobCard({ report }: { report: AtsReport }) {
	const { ai } = useAts();
	if (!ai.available) return null;

	const { keywords } = report;
	const hasJob = ai.jobDescription.trim() !== "";

	return (
		<details className="group rounded-2xl border bg-background shadow-sm">
			<summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
				<BriefcaseIcon className="size-5 shrink-0 text-primary" aria-hidden="true" />
				<span className="min-w-0 flex-1">
					<span className="block font-semibold">
						{hasJob ? <Trans>Matched to your job description</Trans> : <Trans>Match a job description</Trans>}
					</span>
					<span className="block text-muted-foreground text-xs">
						{keywords?.fromJob ? (
							<Trans>
								{keywords.found.length} of {keywords.found.length + keywords.missing.length} keywords found
							</Trans>
						) : (
							<Trans>Optional. Keyword Usage then checks for the terms this job asks for.</Trans>
						)}
					</span>
				</span>
				<CaretDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
			</summary>
			<div className="border-t px-4 pt-3 pb-4">
				<JobDescriptionField
					value={ai.jobDescription}
					maxLength={ATS_JOB_DESCRIPTION_MAX_LENGTH}
					isSaving={ai.isAnalyzing}
					onSave={(value) => ai.analyze(value)}
					saveLabel={<Trans>Match to this job</Trans>}
				/>
			</div>
		</details>
	);
}

/** Lines replaced with an AI suggestion in this session. Each can be put back while it is unchanged. */
export function AtsFixes({ fixes }: { fixes: AtsFix[] }) {
	const { ai } = useAts();
	if (fixes.length === 0) return null;

	return (
		<section className="space-y-2" aria-labelledby="ats-fixes-title">
			<h3 id="ats-fixes-title" className="font-sans font-semibold text-base rtl:font-arabic">
				<Trans>Fixed</Trans>
			</h3>
			<ul className="space-y-2">
				{fixes.map((fix) => (
					<li
						key={fix.issueId}
						className="flex items-start gap-3 rounded-2xl border border-success/40 bg-background p-4"
					>
						<CheckCircleIcon weight="fill" className="mt-0.5 size-5 shrink-0 text-success-dark" aria-hidden="true" />
						<p className="min-w-0 flex-1 break-words" dir="auto">
							{fix.text}
						</p>
						{fix.gained > 0 && (
							<span className="shrink-0 font-semibold text-sm text-success-dark tabular-nums" dir="ltr">
								+{fix.gained}
							</span>
						)}
						<Button
							variant="ghost"
							size="sm"
							className="shrink-0 gap-1.5 max-lg:min-h-11"
							aria-label={t`Revert: ${fix.text}`}
							onClick={() => ai.revert(fix)}
						>
							<ArrowUUpLeftIcon aria-hidden="true" />
							<Trans>Revert</Trans>
						</Button>
					</li>
				))}
			</ul>
		</section>
	);
}
