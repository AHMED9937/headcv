// @vitest-environment happy-dom

import type { AtsIssue } from "@headcv/resume/ats";
import type { AtsHighlights } from "./ats-highlights";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { AtsLineHighlight, useAtsEditorHighlight } from "./ats-editor-highlight";
import { AtsHighlightsContext } from "./ats-highlights";
import { AtsLineAction } from "./ats-line-action";

const FLAGGED = "Worked on reports for the sales team";
const issue = { id: "outcome-1", line: { text: FLAGGED }, checks: ["outcome"], details: [] } as unknown as AtsIssue;

let editor: Editor;

/** A real editor with the Review page's underlines, and the button under test. */
function Harness({ highlights }: { highlights: AtsHighlights | null }) {
	return (
		<I18nProvider i18n={i18n}>
			<AtsHighlightsContext.Provider value={highlights}>
				<Underlines />
				<AtsLineAction editor={editor} />
			</AtsHighlightsContext.Provider>
		</I18nProvider>
	);
}
function Underlines() {
	useAtsEditorHighlight(editor);
	return null;
}

const renderEditor = (askAI: AtsHighlights["askAI"]) => {
	editor = new Editor({
		element: document.body.appendChild(document.createElement("div")),
		extensions: [StarterKit, AtsLineHighlight],
		content: `<p>Intro line</p><ul><li><p>${FLAGGED}</p></li></ul>`,
	});
	const highlights = { issues: [issue], selectedIssueId: null, selectIssue: vi.fn(), setView: vi.fn(), askAI };
	render(<Harness highlights={highlights} />);
};
const flaggedLine = () => document.querySelector<HTMLElement>("[data-ats-issue]");
/** A caret position inside the given words. */
const inside = (words: string) => {
	let at = -1;
	editor.state.doc.descendants((node, pos) => {
		if (node.isText && node.text?.includes(words)) at = pos + 2;
	});
	return at;
};
const button = () => screen.queryByRole("button", { name: "Edit with AI" });

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
afterEach(() => editor?.destroy());

describe("Edit with AI on a flagged line", () => {
	it("appears when the pointer is on the line, and asks AI about that line's issue", async () => {
		const askAI = vi.fn();
		renderEditor(askAI);
		await waitFor(() => expect(flaggedLine()).not.toBeNull());
		expect(button()).toBeNull();

		fireEvent.mouseOver(flaggedLine() as HTMLElement);
		await userEvent.click(await screen.findByRole("button", { name: "Edit with AI" }));

		expect(askAI).toHaveBeenCalledWith(issue);
		await waitFor(() => expect(button()).toBeNull());
	});

	it("appears when the caret is in the line, for touch screens and keyboards", async () => {
		renderEditor(vi.fn());
		await waitFor(() => expect(flaggedLine()).not.toBeNull());

		// The browser's focus event, then the caret into the flagged list item, then into the plain first line.
		fireEvent.focus(editor.view.dom);
		act(() => {
			editor.commands.setTextSelection(inside(FLAGGED));
		});
		expect(await screen.findByRole("button", { name: "Edit with AI" })).toBeInTheDocument();

		act(() => {
			editor.commands.setTextSelection(inside("Intro line"));
		});
		await waitFor(() => expect(button()).toBeNull());
	});

	it("goes away once the pointer leaves the line", async () => {
		renderEditor(vi.fn());
		await waitFor(() => expect(flaggedLine()).not.toBeNull());
		fireEvent.mouseOver(flaggedLine() as HTMLElement);
		await screen.findByRole("button", { name: "Edit with AI" });

		fireEvent.mouseOver(editor.view.dom.querySelector("p") as HTMLElement);

		await waitFor(() => expect(button()).toBeNull());
	});

	it("stays while the pointer moves onto it, whatever order the browser reports that in", async () => {
		renderEditor(vi.fn());
		await waitFor(() => expect(flaggedLine()).not.toBeNull());
		fireEvent.mouseOver(flaggedLine() as HTMLElement);
		const popup = (await screen.findByRole("button", { name: "Edit with AI" })).closest(
			"[data-slot=hover-card-content]",
		);

		// Real browsers: the pointer enters the button first, and only then does the editor report it was left.
		fireEvent.pointerEnter(popup as Element);
		fireEvent.mouseLeave(editor.view.dom);
		await new Promise((resolve) => setTimeout(resolve, 450));
		expect(button()).toBeInTheDocument();

		fireEvent.pointerLeave(popup as Element);
		await waitFor(() => expect(button()).toBeNull());
	});

	it("is not offered without AI, though the line stays marked", async () => {
		renderEditor(null);
		await waitFor(() => expect(flaggedLine()).not.toBeNull());

		fireEvent.mouseOver(flaggedLine() as HTMLElement);

		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(button()).toBeNull();
	});
});
