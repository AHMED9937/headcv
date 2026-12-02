import { Trans } from "@lingui/react/macro";
import { ArrowClockwiseIcon, PencilSimpleIcon, SparkleIcon } from "@phosphor-icons/react";
import { Button } from "@headcv/ui/components/button";

type EditActionsProps = {
	onEditManually: () => void;
	onEditWithAI?: (() => void) | undefined;
	onRegenerate?: (() => void) | undefined;
	isBusy?: boolean;
};

/** The ways to change a part of the resume, shared by AI Review and the ATS score issues. */
export function EditActions({ onEditManually, onEditWithAI, onRegenerate, isBusy = false }: EditActionsProps) {
	return (
		<div className="flex flex-wrap gap-2">
			<Button size="sm" variant="outline" className="gap-1.5" disabled={isBusy} onClick={onEditManually}>
				<PencilSimpleIcon className="size-3.5" weight="bold" />
				<Trans>Edit manually</Trans>
			</Button>
			{onEditWithAI && (
				<Button
					size="sm"
					variant="outline"
					className="gap-1.5 text-green-700 hover:text-green-800 dark:text-green-300 dark:hover:text-green-200"
					disabled={isBusy}
					onClick={onEditWithAI}
				>
					<SparkleIcon className="size-3.5" weight="fill" />
					<Trans>Edit with AI</Trans>
				</Button>
			)}
			{onRegenerate && (
				<Button size="sm" variant="outline" className="gap-1.5" disabled={isBusy} onClick={onRegenerate}>
					<ArrowClockwiseIcon className="size-3.5" weight="bold" />
					<Trans>Regenerate</Trans>
				</Button>
			)}
		</div>
	);
}
