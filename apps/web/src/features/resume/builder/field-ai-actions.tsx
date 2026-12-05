import type { Editor } from "@tiptap/react";
import type { InlineResumeFormContextValue } from "@/libs/inline-resume-form-context";
import type { RouterInput } from "@/libs/orpc/client";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ORPCError } from "@orpc/client";
import { ArrowClockwiseIcon, ArrowCounterClockwiseIcon, CircleNotchIcon, SparkleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEditorState } from "@tiptap/react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@headcv/ui/components/button";
import { sanitizeHtml } from "@headcv/utils/sanitize";
import { useDialogStore } from "@/dialogs/store";
import { leaveOpenEditor } from "@/features/resume/ats/ats-navigation";
import { getAiErrorMessage } from "@/libs/error-message";
import { useInlineEditPreviewOverrideStore } from "@/libs/inline-edit-preview-override";
import { useInlineResumeFormContext } from "@/libs/inline-resume-form-context";
import { orpc } from "@/libs/orpc/client";
import { describeItem } from "@/libs/resume/describe-item";
import { useResumeStore } from "./draft";
import { AiButton } from "./edit-actions";

type FieldAiAction = RouterInput["ai"]["rewriteField"]["action"];

const ACTIONS: FieldAiAction[] = ["improve", "suggest", "grammar", "shorten"];

const getActionLabel = (action: FieldAiAction) => {
	switch (action) {
		case "improve":
			return t`Improve writing`;
		case "suggest":
			return t`Suggest content`;
		case "grammar":
			return t`Grammar check`;
		case "shorten":
			return t`Shorter`;
	}
};

/** The live values of the entry being edited, unsaved typing included. */
const getOpenItem = () => {
	const override = useInlineEditPreviewOverrideStore.getState().override;
	return override && (override.kind === undefined || override.kind === "item") ? override.values : undefined;
};

type Change = { action: FieldAiAction; before: string; after: string };

/**
 * Improve writing, Suggest content, Grammar check and Shorter under a resume text field. The AI rewrites what is in
 * the field now, unsaved typing included, and the result replaces it in place: nothing is saved until the entry is,
 * and Undo (or Ctrl+Z) brings the old text back. Shown only in the content editor's entries, when AI is set up.
 */
export function FieldAiActions({ editor }: { editor: Editor }) {
	const form = useInlineResumeFormContext();
	return form ? <EntryFieldAiActions editor={editor} form={form} /> : null;
}

function EntryFieldAiActions({ editor, form }: { editor: Editor; form: InlineResumeFormContextValue }) {
	const { data: providers } = useQuery(orpc.aiProviders.list.queryOptions());
	const available = providers?.some(({ enabled, testStatus }) => enabled && testStatus === "success") ?? false;
	const isEmpty = useEditorState({ editor, selector: ({ editor }) => editor.isEmpty });
	const [pending, setPending] = useState<FieldAiAction | null>(null);
	const [change, setChange] = useState<Change | null>(null);
	const [needsUpgrade, setNeedsUpgrade] = useState(false);
	const { mutateAsync } = useMutation({ ...orpc.ai.rewriteField.mutationOptions(), meta: { noInvalidate: true } });

	// Undo would throw away anything typed after the AI's change, so the offer ends with the first edit.
	useEffect(() => {
		if (!change) return;
		const onUpdate = () => setChange((current) => (current && editor.getHTML() !== current.after ? null : current));
		editor.on("update", onUpdate);
		return () => {
			editor.off("update", onUpdate);
		};
	}, [editor, change]);

	if (!available) return null;

	const run = async (action: FieldAiAction, before: string) => {
		const item = getOpenItem();
		setPending(action);
		setNeedsUpgrade(false);
		// Typing while the AI works would be overwritten by its answer.
		editor.setEditable(false, false);
		try {
			const { text } = await mutateAsync({
				action,
				text: before,
				section: form.sectionType,
				entry: (item && describeItem(item)) ?? "",
				role: useResumeStore.getState().resume?.data.basics.headline ?? "",
			});
			if (editor.isDestroyed) return;
			editor.setEditable(true, false);
			editor.commands.setContent(sanitizeHtml(text));
			setChange({ action, before, after: editor.getHTML() });
		} catch (error) {
			// Offered here rather than in the upgrade dialog, which would replace this entry and lose its unsaved text.
			if (error instanceof ORPCError && error.code === "UPGRADE_REQUIRED") {
				setNeedsUpgrade(true);
				return;
			}
			toast.error(t`The AI could not change this text.`, { description: getAiErrorMessage(error) });
		} finally {
			if (!editor.isDestroyed) editor.setEditable(true, false);
			setPending(null);
		}
	};

	const undo = () => {
		if (!change) return;
		editor.commands.setContent(change.before);
		setChange(null);
	};

	// The upgrade dialog takes the entry editor's place, so unsaved changes are asked about first, as on any leave.
	const upgrade = async () => {
		if (await leaveOpenEditor()) useDialogStore.getState().openDialog("billing.upgrade", { reason: "ai-limit" });
	};

	return (
		<div className="mt-2 space-y-1.5">
			{/* min-w-0: a fieldset is otherwise as wide as its content, which would widen narrow screens. */}
			<fieldset aria-label={t`Edit with AI`} className="flex min-w-0 flex-wrap items-center gap-1.5">
				<SparkleIcon aria-hidden className="size-4 shrink-0 text-green-700 dark:text-green-300" weight="fill" />
				{ACTIONS.map((action) => (
					<AiButton
						key={action}
						disabled={pending !== null || (isEmpty && action !== "suggest")}
						aria-busy={pending === action}
						onClick={() => void run(action, editor.getHTML())}
					>
						{pending === action && <CircleNotchIcon aria-hidden className="animate-spin" />}
						{getActionLabel(action)}
					</AiButton>
				))}
			</fieldset>

			<div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs">
				{needsUpgrade && (
					<>
						<span>
							<Trans>Upgrade to Pro to let AI edit your resume.</Trans>
						</span>
						<Button size="xs" variant="outline" onClick={() => void upgrade()}>
							<Trans id="billing.badge.upgrade">Upgrade</Trans>
						</Button>
					</>
				)}
				{change && (
					<>
						<span>
							<Trans>AI changed this text.</Trans>
							{change.after.includes("[") && <> {t`Replace the [brackets] with your own details.`}</>}
						</span>
						<Button size="xs" variant="ghost" disabled={pending !== null} onClick={undo}>
							<ArrowCounterClockwiseIcon aria-hidden />
							<Trans>Undo</Trans>
						</Button>
						<Button
							size="xs"
							variant="ghost"
							disabled={pending !== null}
							onClick={() => void run(change.action, change.before)}
						>
							<ArrowClockwiseIcon aria-hidden />
							<Trans>Try again</Trans>
						</Button>
					</>
				)}
			</div>
		</div>
	);
}
