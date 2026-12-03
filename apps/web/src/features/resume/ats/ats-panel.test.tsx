// @vitest-environment happy-dom

import type { AtsIssue, AtsReport } from "@headcv/resume/ats";
import type { ReactElement, ReactNode } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { ATS_CHECKS } from "@headcv/resume/ats";
import { useDialogStore } from "@/dialogs/store";
import { formatPoints, getCheckText, getGrade } from "./ats-labels";

const ats = vi.hoisted(() => ({
	access: "granted",
	report: null as unknown,
	selectedIssueId: null as string | null,
	selectIssue: vi.fn(),
	editIssue: vi.fn(),
	retry: vi.fn(),
	ai: { available: false, fixes: [] },
}));
const highlights = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@headcv/ui/components/scroll-area", () => ({
	ScrollArea: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("./ats-context", () => ({ useAts: () => ats }));
vi.mock("./ats-highlights", () => ({ useAtsHighlights: () => highlights.value }));

// The panel loads the report lazily; loading it here first keeps slow machines out of the test results.
await import("./ats-report");
const { AtsPanel } = await import("./ats-panel");
const { AtsEntryMarker, AtsSectionMarker, useAtsEntryIssues } = await import("./ats-markers");

const issue = (overrides: Partial<AtsIssue>): AtsIssue => ({
	id: "phone:basics",
	category: "structure",
	checks: ["phone"],
	target: { section: "basics" },
	details: [],
	points: 3.7,
	impact: "high",
	rewrite: null,
	...overrides,
});

const lineIssue = issue({
	id: "measurable:experience/job#0",
	category: "measurable",
	checks: ["result", "verb"],
	target: { section: "experience", itemId: "job" },
	points: 2.4,
	impact: "medium",
	line: {
		id: "experience/job#0",
		hash: "abc",
		text: "Worked on <b>reports</b>",
		kind: "achievement",
		target: { section: "experience", itemId: "job" },
		index: 0,
		isListItem: true,
		hasLink: false,
		current: false,
	},
});
const skillsIssue = issue({
	id: "skills-evidence",
	category: "keywords",
	checks: ["skills-evidence"],
	target: { section: "skills" },
	details: Array.from({ length: 14 }, (_, index) => `Skill ${index + 1}`),
	points: 0.4,
	impact: "low",
});

const report: AtsReport = {
	overall: 58,
	categories: {
		structure: { score: 70, issues: 1 },
		measurable: { score: 46, issues: 1 },
		keywords: { score: 90, issues: 1 },
	},
	issues: [issue({}), lineIssue, skillsIssue],
	keywords: null,
};

const renderUi = (ui: ReactElement) => render(<I18nProvider i18n={i18n}>{ui}</I18nProvider>);
const renderReport = async () => {
	const view = renderUi(<AtsPanel />);
	await screen.findByRole("heading", { name: "HeadCV ATS Score" });
	return view;
};

const getFilter = (category: string) =>
	within(screen.getByRole("group", { name: "Filter issues by category" })).getByRole("button", {
		name: new RegExp(category),
	});

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));

beforeEach(() => {
	vi.clearAllMocks();
	Object.assign(ats, { access: "granted", report, selectedIssueId: null });
	highlights.value = null;
	useDialogStore.setState({ open: false, activeDialog: null });
	Element.prototype.scrollIntoView = vi.fn();
});

describe("who sees what", () => {
	it("shows a placeholder, and never the offer, while the plan is loading", () => {
		Object.assign(ats, { access: "loading", report: null });
		renderUi(<AtsPanel />);

		expect(screen.getByRole("status")).toHaveTextContent("Calculating your HeadCV ATS Score");
		expect(screen.queryByText(/Unlock/)).not.toBeInTheDocument();
	});

	it("offers the upgrade to free users and shows none of their results", async () => {
		Object.assign(ats, { access: "locked" });
		renderUi(<AtsPanel />);

		expect(screen.getByRole("heading", { name: "Unlock your HeadCV ATS Score" })).toBeInTheDocument();
		expect(screen.getByText("Example")).toBeInTheDocument();
		expect(screen.queryByText("58")).not.toBeInTheDocument();
		expect(screen.queryByText("Add a phone number")).not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Unlock my ATS Score" }));
		expect(useDialogStore.getState().activeDialog).toEqual({ type: "billing.upgrade", data: { reason: "ats-score" } });
	});

	it("keeps the example picture away from screen readers", () => {
		Object.assign(ats, { access: "locked" });
		renderUi(<AtsPanel />);

		expect(screen.getByText("64").closest("[aria-hidden=true]")).not.toBeNull();
	});

	it("offers another try when loading failed", async () => {
		Object.assign(ats, { access: "error", report: null });
		renderUi(<AtsPanel />);
		await userEvent.click(screen.getByRole("button", { name: "Try again" }));

		expect(ats.retry).toHaveBeenCalledOnce();
	});
});

describe("the report", () => {
	it("states the overall score and each category in words and numbers", async () => {
		await renderReport();

		expect(screen.getByText("Overall Score")).toBeInTheDocument();
		expect(screen.getByText("Needs work")).toBeInTheDocument();
		expect(screen.getByText("Overall Score: 58 out of 100")).toHaveAttribute("aria-live", "polite");
		expect(getFilter("Resume Structure")).toHaveTextContent("1 issue70");
		expect(getFilter("Measurable Results")).toHaveTextContent("1 issue46");
		expect(getFilter("Keyword Usage")).toHaveTextContent("1 issue90");
	});

	it("lists every issue with its impact and points", async () => {
		await renderReport();

		expect(screen.getByRole("heading", { name: "3 issues" })).toBeInTheDocument();
		const phone = screen.getByRole("button", { name: /Add a phone number/ });
		expect(phone).toHaveTextContent("Resume Structure · High impact");
		expect(phone).toHaveTextContent("+4");
		expect(screen.getByRole("button", { name: /Show your skills/ })).toHaveTextContent("<1");
	});

	it("filters by category and back", async () => {
		await renderReport();
		const filter = getFilter("Measurable Results");

		await userEvent.click(filter);
		expect(filter).toHaveAttribute("aria-pressed", "true");
		expect(screen.queryByRole("button", { name: /Add a phone number/ })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Show a measurable result/ })).toBeInTheDocument();

		await userEvent.click(filter);
		expect(screen.getByRole("button", { name: /Add a phone number/ })).toBeInTheDocument();
	});

	it("shows an issue opened from the content side even when the list is filtered", async () => {
		const { rerender } = await renderReport();
		await userEvent.click(getFilter("Measurable Results"));

		Object.assign(ats, { selectedIssueId: "phone:basics", report: { ...report } });
		rerender(
			<I18nProvider i18n={i18n}>
				<AtsPanel />
			</I18nProvider>,
		);

		expect(screen.getByRole("button", { name: /Add a phone number/ })).toHaveAttribute("aria-expanded", "true");
		expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
	});

	it("selects and unselects an issue", async () => {
		await renderReport();
		await userEvent.click(screen.getByRole("button", { name: /Add a phone number/ }));

		expect(ats.selectIssue).toHaveBeenLastCalledWith("phone:basics");
	});

	it("celebrates when nothing is left", async () => {
		ats.report = { ...report, overall: 100, issues: [] } satisfies AtsReport;
		await renderReport();

		expect(screen.getByText("Nothing left to fix here")).toBeInTheDocument();
		expect(screen.getByText("Strong")).toBeInTheDocument();
	});

	it("explains every check and weight behind the score", async () => {
		await renderReport();
		await userEvent.click(screen.getByRole("button", { name: "How it works" }));

		const dialog = await screen.findByRole("dialog");
		for (const weight of ["40%", "35%", "25%"]) expect(within(dialog).getByText(weight)).toBeInTheDocument();
		expect(within(dialog).getAllByRole("listitem")).toHaveLength(Object.keys(ATS_CHECKS).length);
	});
});

describe("an open issue", () => {
	it("quotes the line as plain text and explains all of its problems", async () => {
		ats.selectedIssueId = lineIssue.id;
		await renderReport();

		const quote = screen.getAllByText("Worked on <b>reports</b>").find((element) => element.tagName === "BLOCKQUOTE");
		expect(quote).toBeInTheDocument();
		expect(screen.getByText(getCheckText("result").why)).toBeInTheDocument();
		expect(screen.getByText(getCheckText("verb").why)).toBeInTheDocument();
	});

	it("opens the manual editor", async () => {
		ats.selectedIssueId = lineIssue.id;
		await renderReport();
		await userEvent.click(screen.getByRole("button", { name: "Edit manually" }));

		expect(ats.editIssue).toHaveBeenCalledWith(lineIssue);
	});

	it("lists the first details and counts the rest", async () => {
		ats.selectedIssueId = skillsIssue.id;
		await renderReport();
		const list = screen.getByRole("list", { name: getCheckText("skills-evidence").title });

		expect(within(list).getAllByRole("listitem")).toHaveLength(13);
		expect(list).toHaveTextContent("and 2 more");
	});
});

describe("markers in the content editor", () => {
	function Entry({ id }: { id: string }) {
		const { issues, className } = useAtsEntryIssues(id);
		return (
			<div data-testid="entry" className={className}>
				<AtsEntryMarker issues={issues} title="Acme" />
			</div>
		);
	}
	const turnOn = (selectedIssueId: string | null = null) => {
		highlights.value = { issues: report.issues, selectedIssueId, selectIssue: ats.selectIssue, setView };
	};
	const setView = vi.fn();

	it("leave the editor untouched outside the Review page", () => {
		const { container } = renderUi(<AtsSectionMarker section="experience" />);
		expect(container).toBeEmptyDOMElement();

		renderUi(<Entry id="job" />);
		expect(screen.getByTestId("entry")).toBeEmptyDOMElement();
		expect(screen.getByTestId("entry").className).toBe("");
	});

	it("count the issues of a section, and tick the ones without any", () => {
		turnOn();
		renderUi(<AtsSectionMarker section="experience" />);
		expect(screen.getByText("1 issue")).toBeInTheDocument();

		renderUi(<AtsSectionMarker section="education" />);
		expect(screen.getByLabelText("No issues")).toBeInTheDocument();
	});

	it("do not tick sections that are not checked", () => {
		turnOn();
		const { container } = renderUi(<AtsSectionMarker section="interests" />);

		expect(container).toBeEmptyDOMElement();
	});

	it("lead from an entry to its issue, on phones too", async () => {
		turnOn();
		renderUi(<Entry id="job" />);
		await userEvent.click(screen.getByRole("button", { name: "Show 1 issue of Acme" }));

		expect(ats.selectIssue).toHaveBeenCalledWith(lineIssue.id);
		expect(setView).toHaveBeenCalledWith("preview");
	});

	it("show which entry the open issue is about", () => {
		turnOn(lineIssue.id);
		renderUi(<Entry id="job" />);

		expect(screen.getByTestId("entry")).toHaveClass("ring-2");
	});
});

describe("labels", () => {
	it.each([
		[100, "strong"],
		[80, "strong"],
		[79, "fair"],
		[60, "fair"],
		[59, "weak"],
		[0, "weak"],
	])("grade %i as %s", (score, grade) => {
		expect(getGrade(score)).toBe(grade);
	});

	it.each([
		[3.7, "+4"],
		[1, "+1"],
		[0.9, "<1"],
	])("format %d points as %s", (points, text) => {
		expect(formatPoints(points)).toBe(text);
	});
});
