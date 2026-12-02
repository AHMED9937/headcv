import type { DialogData, DialogProps, DialogSchema, DialogType } from "./schemas";
import { create } from "zustand/react";

export type { DialogProps };

interface DialogStoreState {
	open: boolean;
	presentation: "modal" | "inline";
	activeDialog: DialogSchema | null;
	onBeforeClose: (() => boolean | Promise<boolean>) | null;
}

interface DialogStoreActions {
	onOpenChange: (open: boolean, eventDetails?: { cancel?: () => void }) => void;
	openDialog: <T extends DialogType>(type: T, data: DialogData<T>) => void;
	openInlineDialog: <T extends DialogType>(type: T, data: DialogData<T>) => void;
	closeDialog: () => void;
	setOnBeforeClose: (handler: (() => boolean | Promise<boolean>) | null) => void;
}

type DialogStore = DialogStoreState & DialogStoreActions;

const CLOSE_ANIMATION_MS = 300;

// Opening another dialog while one is still animating out must not let the old timer clear the new dialog.
let closeTimer: ReturnType<typeof setTimeout> | undefined;

export const useDialogStore = create<DialogStore>((set) => ({
	open: false,
	presentation: "modal",
	activeDialog: null,
	onBeforeClose: null,
	onOpenChange: (open, eventDetails) => {
		if (open) return set({ open: true });

		const { onBeforeClose } = useDialogStore.getState();
		if (!onBeforeClose) return useDialogStore.getState().closeDialog();

		void Promise.resolve(onBeforeClose()).then((canClose) => {
			if (canClose) return useDialogStore.getState().closeDialog();
			eventDetails?.cancel?.();
		});
	},
	openDialog: (type, data) => {
		clearTimeout(closeTimer);
		set({
			open: true,
			presentation: "modal",
			activeDialog: { type, data } as DialogSchema,
			onBeforeClose: null,
		});
	},
	openInlineDialog: (type, data) => {
		clearTimeout(closeTimer);
		set({
			open: false,
			presentation: "inline",
			activeDialog: { type, data } as DialogSchema,
			onBeforeClose: null,
		});
	},
	closeDialog: () => {
		set({ open: false });
		clearTimeout(closeTimer);
		closeTimer = setTimeout(() => {
			set({ activeDialog: null, onBeforeClose: null, presentation: "modal" });
		}, CLOSE_ANIMATION_MS);
	},
	setOnBeforeClose: (handler) => set({ onBeforeClose: handler }),
}));
