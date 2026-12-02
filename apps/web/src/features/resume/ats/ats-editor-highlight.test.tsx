// @vitest-environment happy-dom

import type { AtsIssue } from "@headcv/resume/ats";
import type { ReactNode } from "react";
import type { AtsHighlights } from "./ats-highlights";
import { renderHook } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { Schema } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { AtsLineHighlight, findFlaggedBlocks, getAtsDecorations, useAtsFlaggedLines } from "./ats-editor-highlight";
import { AtsHighlightsContext } from "./ats-highlights";

// A plain ProseMirror schema: the logic is tested without mounting an editor.
const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*" },
		bulletList: { group: "block", content: "listItem+" },
		listItem: { content: "paragraph+" },
		text: {},
	},
});
const p = (text: string) => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const doc = schema.node("doc", null, [
	p("Intro line"),
	schema.node("bulletList", null, [
		schema.node("listItem", null, [p("Worked on   reports")]),
		schema.node("listItem", null, [p("Cut costs 30% for 4 teams")]),
	]),
	p(""),
]);

const lineIssue = (text: string) =>
	({
		id: text,
		line: { text },
		checks: ["result"],
		details: [],
		target: { section: "experience" },
	}) as unknown as AtsIssue;
const highlights = (texts: string[]): AtsHighlights => ({
	issues: texts.map(lineIssue),
	selectedIssueId: null,
	selectIssue: vi.fn(),
	setView: vi.fn(),
});

/** An editor state with the extension's plugin, given the lines it should underline. */
const stateWith = (lines: string[]) => {
	const plugins = AtsLineHighlight.config.addProseMirrorPlugins?.call({} as never) ?? [];
	const state = EditorState.create({ doc, plugins });
	const [plugin] = plugins;
	return state.apply(state.tr.setMeta(plugin?.spec.key as never, new Set(lines)));
};

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));

describe("findFlaggedBlocks", () => {
	it("finds paragraphs and list items by their words, whatever their spacing", () => {
		const blocks = findFlaggedBlocks(doc, new Set(["Worked on reports", "Intro line"]));

		expect(blocks.map(({ from, to }) => doc.textBetween(from, to))).toEqual(["Intro line", "Worked on   reports"]);
	});

	it("finds nothing without flagged lines, or for empty paragraphs", () => {
		expect(findFlaggedBlocks(doc, new Set())).toEqual([]);
		expect(findFlaggedBlocks(doc, new Set([""]))).toHaveLength(1);
		expect(findFlaggedBlocks(doc, new Set(["Not in the document"]))).toEqual([]);
	});
});

describe("the editor plugin", () => {
	it("underlines exactly the flagged blocks, with a label", () => {
		const decorations = getAtsDecorations(stateWith(["Cut costs 30% for 4 teams"]))?.find() ?? [];

		expect(decorations).toHaveLength(1);
		expect(doc.textBetween(decorations[0]?.from ?? 0, decorations[0]?.to ?? 0)).toBe("Cut costs 30% for 4 teams");
		expect((decorations[0] as unknown as { type: { attrs: Record<string, string> } }).type.attrs).toMatchObject({
			"data-ats-flagged": "",
			title: "The HeadCV ATS Score flags this line",
		});
	});

	it("draws nothing until it is told what to underline", () => {
		const plugins = AtsLineHighlight.config.addProseMirrorPlugins?.call({} as never) ?? [];

		expect(getAtsDecorations(EditorState.create({ doc, plugins }))).toBeNull();
		expect(getAtsDecorations(stateWith([]))).toBeNull();
	});

	it("never changes the document", () => {
		expect(stateWith(["Intro line"]).doc.eq(doc)).toBe(true);
	});
});

describe("useAtsFlaggedLines", () => {
	const wrapper =
		(value: AtsHighlights | null) =>
		({ children }: { children: ReactNode }) => (
			<AtsHighlightsContext.Provider value={value}>{children}</AtsHighlightsContext.Provider>
		);

	it("lists the flagged lines on the Review page", () => {
		const { result } = renderHook(useAtsFlaggedLines, {
			wrapper: wrapper({
				...highlights(["Worked  on reports"]),
				issues: [...highlights(["Worked  on reports"]).issues, { ...lineIssue("x"), line: undefined }],
			}),
		});

		expect([...result.current]).toEqual(["Worked on reports"]);
	});

	it("lists nothing anywhere else", () => {
		const { result } = renderHook(useAtsFlaggedLines, { wrapper: wrapper(null) });

		expect(result.current.size).toBe(0);
	});
});
