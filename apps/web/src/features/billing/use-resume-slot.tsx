import { Trans } from "@lingui/react/macro";
import { CrownSimpleIcon } from "@phosphor-icons/react";
import { cn } from "@headcv/utils/style";
import { useDialogStore } from "@/dialogs/store";
import { useSubscription } from "./use-subscription";

/**
 * Whether the plan has room for another resume. `guard` wraps any action that would create one (new, import,
 * duplicate): on a full plan it opens the upgrade prompt instead. The server enforces the same limit on every path;
 * this only spares the user a form they could not submit.
 */
export function useResumeSlot() {
	const { sub } = useSubscription();
	const { openDialog } = useDialogStore();
	const isFull = !!sub && sub.usage.resumesLimit !== -1 && sub.usage.resumesUsed >= sub.usage.resumesLimit;

	const guard = (action: () => void) => () => {
		if (isFull) openDialog("billing.upgrade", { reason: "resume-limit" });
		else action();
	};

	return { isFull, guard };
}

/** Marks an action as Pro-only, for screen readers too. */
export function ProCrown({ className }: { className?: string }) {
	return (
		<>
			<CrownSimpleIcon weight="fill" aria-hidden="true" className={cn("size-3.5 shrink-0 text-primary", className)} />
			<span className="sr-only">
				<Trans>Pro feature</Trans>
			</span>
		</>
	);
}
