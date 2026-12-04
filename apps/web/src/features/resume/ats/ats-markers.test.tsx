// @vitest-environment happy-dom

import type { AtsIssue } from "@headcv/resume/ats";
import type { AtsHighlights } from "./ats-highlights";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { AtsHighlightsContext } from "./ats-highlights";
import { AtsEntryMarker } from "./ats-markers";

const issue = (id: string) => ({ id, target: { section: "experience", itemId: "job" } }) as unknown as AtsIssue;
const issues = [issue("most-important"), issue("less-important")];

const renderMarker = (askAI: AtsHighlights["askAI"]) => {
	const highlights = { issues, selectedIssueId: null, selectIssue: vi.fn(), setView: vi.fn(), askAI };
	render(
		<I18nProvider i18n={i18n}>
			<AtsHighlightsContext.Provider value={highlights}>
				<AtsEntryMarker issues={issues} title="Acme" />
			</AtsHighlightsContext.Provider>
		</I18nProvider>,
	);
	return highlights;
};

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));

describe("AtsEntryMarker", () => {
	it("offers Edit with AI for the entry's most important issue", async () => {
		const askAI = vi.fn();
		renderMarker(askAI);

		await userEvent.click(screen.getByRole("button", { name: "Edit with AI: Acme" }));

		expect(askAI).toHaveBeenCalledWith(issues[0]);
	});

	it("shows it only while the entry is hovered or focused, keeping the row quiet otherwise", () => {
		renderMarker(vi.fn());

		expect(screen.getByRole("button", { name: "Edit with AI: Acme" })).toHaveClass(
			"hidden",
			"group-hover:inline-flex",
			"group-focus-within:inline-flex",
		);
	});

	it("still opens the issue in the score panel, and offers no AI when AI is unavailable", async () => {
		const highlights = renderMarker(null);

		expect(screen.queryByRole("button", { name: "Edit with AI: Acme" })).not.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Show 2 issues of Acme" }));
		expect(highlights.selectIssue).toHaveBeenCalledWith("most-important");
	});
});
