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
