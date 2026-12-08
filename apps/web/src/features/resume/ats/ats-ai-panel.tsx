import type { AtsReport } from "@headcv/resume/ats";
import { Plural, Trans } from "@lingui/react/macro";
import { BriefcaseIcon, CaretDownIcon, CheckCircleIcon, SparkleIcon } from "@phosphor-icons/react";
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
