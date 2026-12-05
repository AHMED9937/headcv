import type { DialogProps } from "../store";
import { Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@headcv/ui/components/dialog";
import { PlanPicker } from "@/features/billing/plan-picker";
import { useSubscription } from "@/features/billing/use-subscription";
import { useDialogStore } from "../store";

export function UpgradeDialog({ data }: DialogProps<"billing.upgrade">) {
	const { trialEligible } = useSubscription();
	const closeDialog = useDialogStore((state) => state.closeDialog);

	return (
		<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
			<DialogHeader>
				<DialogTitle className="font-display text-2xl">
					{data.reason === "ai-pro" ? (
						<Trans id="billing.upgrade.aiPro.title">AI is a Pro feature</Trans>
					) : data.reason === "resume-limit" ? (
						<Trans id="billing.upgrade.oneResume.title">The free plan includes 1 resume</Trans>
					) : data.reason === "import-limit" ? (
						<Trans id="billing.upgrade.importLimit.title">You have used your free import</Trans>
					) : data.reason === "delete-pro" ? (
						<Trans id="billing.upgrade.deletePro.title">Deleting resumes is a Pro feature</Trans>
					) : data.reason === "ats-score" ? (
						<Trans id="billing.upgrade.atsScore.title">Unlock your HeadCV ATS Score</Trans>
					) : (
						<Trans id="billing.upgrade.badge.title">Land your next job faster with Pro</Trans>
					)}
				</DialogTitle>
				<DialogDescription>
					{data.reason === "ai-pro" ? (
						<Trans id="billing.upgrade.aiPro.description">
							AI edits your resume for you — keep or undo every change. Upgrade to Pro to use it.
						</Trans>
					) : data.reason === "resume-limit" ? (
						<Trans id="billing.upgrade.oneResume.description">
							Tailor a resume to every job you apply for — Pro gives you unlimited resumes.
						</Trans>
					) : data.reason === "import-limit" ? (
						<Trans id="billing.upgrade.importLimit.description">
							Pro gives you unlimited imports: PDF, Word, a photo or pasted text.
						</Trans>
					) : data.reason === "delete-pro" ? (
						<Trans id="billing.upgrade.deletePro.description">
							Free resumes are yours to keep, but removing them is a Pro feature. Upgrade to delete resumes you no
							longer need — plus unlimited resumes, cover letters, imports and AI assistance.
						</Trans>
					) : data.reason === "ats-score" ? (
						<Trans id="billing.upgrade.atsScore.description">
							See every issue in your resume, fix it with AI and match it to the job you want — plus unlimited resumes,
							cover letters and imports.
						</Trans>
					) : (
						<Trans id="billing.upgrade.badge.description">
							Unlimited resumes, cover letters, imports and AI assistance — tailored to every application.
						</Trans>
					)}
				</DialogDescription>
			</DialogHeader>

			<PlanPicker hideTrial={!trialEligible} />

			<Link
				to="/dashboard/settings/billing"
				onClick={closeDialog}
				className="text-center text-muted-foreground text-sm underline-offset-4 hover:underline"
			>
				<Trans id="billing.upgrade.manageLink">View my plan and usage</Trans>
			</Link>
		</DialogContent>
	);
}
