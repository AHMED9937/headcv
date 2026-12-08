import type { ButtonProps } from "@headcv/ui/components/button";
import { Trans } from "@lingui/react/macro";
import { ArrowClockwiseIcon, PencilSimpleIcon, SparkleIcon } from "@phosphor-icons/react";
import { Button } from "@headcv/ui/components/button";
import { cn } from "@headcv/utils/style";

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
			{onEditWithAI && <EditWithAiButton disabled={isBusy} onClick={onEditWithAI} />}
			{onRegenerate && (
				<Button size="sm" variant="outline" className="gap-1.5" disabled={isBusy} onClick={onRegenerate}>
					<ArrowClockwiseIcon className="size-3.5" weight="bold" />
					<Trans>Regenerate</Trans>
				</Button>
			)}
		</div>
	);
}

/** The "Edit with AI" button. Shared so every place that offers it looks and reads the same. */
export function EditWithAiButton({
	onClick,
	disabled = false,
	className,
	"aria-label": ariaLabel,
}: {
	onClick: () => void;
	disabled?: boolean;
	className?: string;
	"aria-label"?: string;
}) {
	return (
		<AiButton className={className} disabled={disabled} onClick={onClick} aria-label={ariaLabel}>
			<SparkleIcon className="size-3.5" weight="fill" />
			<Trans>Edit with AI</Trans>
		</AiButton>
	);
}

/** The look of every button that asks the AI, so AI reads the same wherever it is offered. */
export function AiButton({ className, ...props }: ButtonProps) {
	return (
		<Button
			size="sm"
			variant="outline"
			className={cn(
				"gap-1.5 text-green-800 hover:text-green-900 dark:text-green-300 dark:hover:text-green-200",
				className,
			)}
			{...props}
		/>
	);
}
