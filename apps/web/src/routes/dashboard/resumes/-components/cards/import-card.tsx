import { t } from "@lingui/core/macro";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useDialogStore } from "@/dialogs/store";
import { ProCrown } from "@/features/billing/pro-crown";
import { useResumeSlot } from "@/features/billing/use-resume-slot";
import { BaseCard } from "./base-card";

export function ImportResumeCard() {
	const { openDialog } = useDialogStore();
	const { isFull, guard } = useResumeSlot();

	return (
		<BaseCard
			title={t`Import an existing resume`}
			description={t`Continue where you left off`}
			onClick={guard(() => openDialog("resume.import", undefined))}
		>
			<div className="absolute inset-0 flex items-center justify-center">
				<DownloadSimpleIcon weight="thin" className="size-12" />
			</div>
			{isFull && <ProCrown className="absolute end-3 top-3 size-5" />}
		</BaseCard>
	);
}
