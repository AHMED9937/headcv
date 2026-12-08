import { t } from "@lingui/core/macro";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useDialogStore } from "@/dialogs/store";
import { ProCrown } from "@/features/billing/pro-crown";
import { useSubscription } from "@/features/billing/use-subscription";
import { BaseCard } from "./base-card";

export function ImportResumeCard() {
	const { openDialog } = useDialogStore();
	// The dialog itself shows a used-up import and offers the upgrade, so it always opens.
	const { sub } = useSubscription();
	const noImportsLeft = sub?.usage.importsLeft === 0;

	return (
		<BaseCard
			title={t`Import an existing resume`}
			description={t`Continue where you left off`}
			onClick={() => openDialog("resume.import", undefined)}
		>
			<div className="absolute inset-0 flex items-center justify-center">
				<DownloadSimpleIcon weight="thin" className="size-12" />
			</div>
			{noImportsLeft && <ProCrown className="absolute end-3 top-3 size-5" />}
		</BaseCard>
	);
}
