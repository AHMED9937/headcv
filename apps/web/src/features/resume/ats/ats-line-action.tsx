import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { HoverCard, HoverCardContent } from "@headcv/ui/components/hover-card";
import { EditWithAiButton } from "@/features/resume/builder/edit-actions";
import { useAtsHighlights } from "./ats-highlights";

/** Long enough to move the pointer from the line onto the button. */
const HIDE_DELAY_MS = 300;

/** The flagged line a DOM node is in, if any. */
const flaggedLineOf = (node: Node | null | undefined) =>
	(node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>("[data-ats-issue]") ?? null;

const isStillFlagged = (line: HTMLElement | null) =>
	line?.isConnected && line.hasAttribute("data-ats-issue") ? line : null;

/**
 * "Edit with AI" above the flagged line under the pointer or the caret, on the Review page. The caret counts too,
 * so it also works on touch screens and with the keyboard, where nothing hovers.
 */
export function AtsLineAction({ editor }: { editor: Editor }) {
	const highlights = useAtsHighlights();
	const askAI = highlights?.askAI ?? null;
	const [hovered, setHovered] = useState<HTMLElement | null>(null);
	const [caret, setCaret] = useState<HTMLElement | null>(null);
	const hideTimer = useRef<number | undefined>(undefined);
	// Checked when the timer fires rather than relied on to cancel it: React reports entering the button before the
	// browser reports leaving the editor, so cancelling on enter would be undone by that later leave.
	const onButton = useRef(false);

	const keepOpen = useCallback(() => window.clearTimeout(hideTimer.current), []);
	const hideSoon = useCallback(() => {
		window.clearTimeout(hideTimer.current);
		hideTimer.current = window.setTimeout(() => {
			if (!onButton.current) setHovered(null);
		}, HIDE_DELAY_MS);
	}, []);
	const hide = useCallback(() => {
		window.clearTimeout(hideTimer.current);
		onButton.current = false;
		setHovered(null);
		setCaret(null);
	}, []);

	useEffect(() => {
		if (!askAI || editor.isDestroyed) return;
		const dom = editor.view.dom;

		const onPointerOver = (event: MouseEvent) => {
			const line = flaggedLineOf(event.target as Node);
			if (!line) return hideSoon();
			keepOpen();
			setHovered(line);
		};
		// The line holding the caret is the paragraph or list item it sits in, which carries the mark.
		const onCaretMove = () => {
			const { $from } = editor.state.selection;
			const inLine = editor.isFocused && $from.depth > 0 && $from.parent.isTextblock;
			setCaret(inLine ? flaggedLineOf(editor.view.nodeDOM($from.before())) : null);
		};
		// Typing can take the line's mark away, or redraw it: never point at a line that is no longer flagged.
		const onChange = () => {
			setHovered(isStillFlagged);
			onCaretMove();
		};

		dom.addEventListener("mouseover", onPointerOver);
		dom.addEventListener("mouseleave", hideSoon);
		editor.on("selectionUpdate", onCaretMove);
		editor.on("focus", onCaretMove);
		editor.on("blur", onCaretMove);
		editor.on("transaction", onChange);
		return () => {
			dom.removeEventListener("mouseover", onPointerOver);
			dom.removeEventListener("mouseleave", hideSoon);
			editor.off("selectionUpdate", onCaretMove);
			editor.off("focus", onCaretMove);
			editor.off("blur", onCaretMove);
			editor.off("transaction", onChange);
			window.clearTimeout(hideTimer.current);
		};
	}, [editor, askAI, hideSoon, keepOpen]);

	const line = isStillFlagged(hovered) ?? isStillFlagged(caret);
	const issue = line && highlights?.issues.find(({ id }) => id === line.dataset.atsIssue);
	if (!askAI || !line || !issue) return null;

	return (
		<HoverCard open onOpenChange={(open) => !open && hide()}>
			<HoverCardContent
				anchor={line}
				side="top"
				align="end"
				sideOffset={6}
				className="w-auto p-1"
				onPointerEnter={() => {
					onButton.current = true;
				}}
				onPointerLeave={() => {
					onButton.current = false;
					hideSoon();
				}}
				// Keeps the caret in the editor, so a tap on the button is not lost to the editor losing focus.
				onMouseDown={(event) => event.preventDefault()}
			>
				<EditWithAiButton
					onClick={() => {
						hide();
						askAI(issue);
					}}
				/>
			</HoverCardContent>
		</HoverCard>
	);
}
