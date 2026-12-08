import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { t } from "@lingui/core/macro";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Extension } from "@tiptap/react";
import { useEffect, useMemo } from "react";
import { useAtsHighlights } from "./ats-highlights";

/** Each flagged line's words, and the issue to open for it. */
type FlaggedLines = ReadonlyMap<string, string>;

const key = new PluginKey<FlaggedLines>("atsLineHighlight");
const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

/** Where the flagged lines are in a document: every paragraph or list item whose words match one. */
export function findFlaggedBlocks(doc: ProseMirrorNode, lines: FlaggedLines) {
	const blocks: { from: number; to: number; issueId: string }[] = [];
	if (lines.size === 0) return blocks;
	doc.descendants((node, pos) => {
		if (!node.isTextblock) return true;
		const issueId = lines.get(normalize(node.textContent));
		if (issueId !== undefined) blocks.push({ from: pos, to: pos + node.nodeSize, issueId });
		return false;
	});
	return blocks;
}

/** The underlines for an editor state. Decorations only change how the editor looks, never what it saves. */
export function getAtsDecorations(state: EditorState) {
	const blocks = findFlaggedBlocks(state.doc, key.getState(state) ?? new Map());
	if (blocks.length === 0) return null;

	const title = t`The HeadCV ATS Score flags this line`;
	return DecorationSet.create(
		state.doc,
		blocks.map(({ from, to, issueId }) =>
			Decoration.node(from, to, {
				class: "underline decoration-2 decoration-danger decoration-wavy underline-offset-4",
				"data-ats-flagged": "",
				"data-ats-issue": issueId,
				title,
			}),
		),
	);
}

/** Underlines the paragraphs and list items the ATS score flags, on the Review page only. */
export const AtsLineHighlight = Extension.create({
	name: "atsLineHighlight",

	addProseMirrorPlugins() {
		return [
			new Plugin<FlaggedLines>({
				key,
				state: {
					init: () => new Map(),
					apply: (tr, lines) => (tr.getMeta(key) as FlaggedLines | undefined) ?? lines,
				},
				props: { decorations: getAtsDecorations },
			}),
		];
	},
});

/** The flagged lines an editor should underline: none outside the Review page. */
export function useAtsFlaggedLines(): FlaggedLines {
	const highlights = useAtsHighlights();
	return useMemo(() => {
		const lines = new Map<string, string>();
		// Issues come most important first, so a line with several opens its most important one.
		for (const { id, line } of highlights?.issues ?? []) {
			const text = line && normalize(line.text);
			if (text !== undefined && !lines.has(text)) lines.set(text, id);
		}
		return lines;
	}, [highlights]);
}

/** Keeps an editor's underlines in step with the issues of the Review page. */
export function useAtsEditorHighlight(editor: Editor | null) {
	const lines = useAtsFlaggedLines();

	useEffect(() => {
		if (!editor || editor.isDestroyed) return;
		editor.view.dispatch(editor.state.tr.setMeta(key, lines).setMeta("addToHistory", false));
	}, [editor, lines]);
}
