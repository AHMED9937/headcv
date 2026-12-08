// @vitest-environment happy-dom

import type { AtsIssue, AtsReport } from "@headcv/resume/ats";
import type { ReactElement } from "react";
import type { AtsAi } from "./ats-ai";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { Accordion } from "@headcv/ui/components/accordion";
import { inertAtsAi } from "./ats-ai";

const ats = vi.hoisted(() => ({ ai: null as unknown as AtsAi, editIssue: vi.fn() }));
vi.mock("./ats-context", () => ({ useAts: () => ats }));

const { AtsAiBar, AtsJobCard } = await import("./ats-ai-panel");
const { AtsIssueCard } = await import("./ats-issue-card");
const { JobDescriptionField } = await import("@/features/resume/job-description-field");

const ui = (element: ReactElement) => render(<I18nProvider i18n={i18n}>{element}</I18nProvider>);
const setAi = (overrides: Partial<AtsAi>) => {
	ats.ai = {
		...inertAtsAi,
		available: true,
		analyze: vi.fn(),
		askAI: vi.fn(),
		...overrides,
	};
};

const line = {
	id: "experience/job#0",
	hash: "h1",
	text: "Worked on reports",
	kind: "achievement" as const,
	target: { section: "experience" as const, itemId: "job" },
	index: 0,
	isListItem: true,
	hasLink: false,
	current: false,
};
const issue = (overrides: Partial<AtsIssue> = {}): AtsIssue => ({
	id: "measurable:experience/job#0",
	category: "measurable",
	checks: ["result"],
	target: line.target,
	line,
	details: [],
	points: 4,
	impact: "high",
	...overrides,
});
const openCard = (card: AtsIssue) =>
	ui(
		<Accordion defaultValue={[card.id]}>
			<AtsIssueCard issue={card} />
		</Accordion>,
	);

beforeAll(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
beforeEach(() => {
	vi.clearAllMocks();
	setAi({});
});

describe("AtsAiBar", () => {
	it("offers the first check", async () => {
		setAi({ status: "never" });
		ui(<AtsAiBar />);
		await userEvent.click(screen.getByRole("button", { name: "Analyze with AI" }));

		expect(ats.ai.analyze).toHaveBeenCalledWith();
	});

	it.each([
		[{ status: "stale", changes: 2 }, "2 lines changed since the last AI check."],
		[{ status: "stale", changes: 1 }, "1 line changed since the last AI check."],
		[{ status: "stale", changes: 0 }, "Your target role changed since the last AI check."],
		[
			{ status: "stale", changes: 3, outdated: true },
			"The AI checks have improved. Check again to see what they find.",
		],
	] as const)("asks to check again when %j", async (state, text) => {
		setAi(state);
		ui(<AtsAiBar />);

		expect(screen.getByText(text)).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
	});

	it("says when everything is checked, and while it is checking", () => {
		setAi({ status: "current" });
		const { unmount } = ui(<AtsAiBar />);
		expect(screen.getByText("Every line has been checked by AI.")).toBeInTheDocument();
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
		unmount();

		setAi({ isAnalyzing: true });
		ui(<AtsAiBar />);
		expect(screen.getByRole("status")).toHaveTextContent("AI is checking your resume…");
	});

	it("is not there without an AI provider", () => {
		setAi({ available: false });
		const { container } = ui(<AtsAiBar />);

		expect(container).toBeEmptyDOMElement();
	});
});

describe("an issue", () => {
	const phone: AtsIssue = {
		...issue(),
		id: "phone:basics",
		category: "structure",
		checks: ["phone"],
		line: undefined,
		target: { section: "basics" },
	};

	it.each([
		["a line", issue()],
		["a line with several problems", issue({ checks: ["verb", "outcome", "language"] })],
		["part of the resume", phone],
	])("about %s offers exactly two ways to fix it, and no suggestion", async (_name, card) => {
		openCard(card);
		const actions = screen.getAllByRole("button").filter((button) => button.getAttribute("aria-expanded") === null);

		expect(actions.map((button) => button.textContent)).toEqual(["Edit manually", "Edit with AI"]);
		for (const name of ["Keep", "Regenerate", "Suggest a fix", "Revert"]) {
			expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
		}
		expect(screen.queryByText("AI suggestion")).not.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Edit with AI" }));
		await userEvent.click(screen.getByRole("button", { name: "Edit manually" }));
		expect(ats.ai.askAI).toHaveBeenCalledWith(expect.objectContaining({ id: card.id }));
		expect(ats.editIssue).toHaveBeenCalledWith(expect.objectContaining({ id: card.id }));
	});

	it("offers only manual editing without an AI provider", () => {
		setAi({ available: false });
		openCard(issue());

		expect(screen.queryByRole("button", { name: "Edit with AI" })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit manually" })).toBeInTheDocument();
	});

	it("quotes the line it is about once", () => {
		openCard(issue());
		expect(screen.getAllByText("Worked on reports").filter(({ tagName }) => tagName === "BLOCKQUOTE")).toHaveLength(1);
	});
});

describe("the job card", () => {
	const report = (keywords: AtsReport["keywords"]): AtsReport => ({
		overall: 50,
		categories: {
			structure: { score: 50, issues: 0 },
			measurable: { score: 50, issues: 0 },
			keywords: { score: 50, issues: 0 },
		},
		issues: [],
		keywords,
	});

	it("invites a job description, and matches the resume to it", async () => {
		ui(<AtsJobCard report={report(null)} />);
		await userEvent.click(screen.getByText("Match a job description"));
		await userEvent.type(screen.getByLabelText("Job description"), "  We need SQL  ");
		await userEvent.click(screen.getByRole("button", { name: "Match to this job" }));

		expect(ats.ai.analyze).toHaveBeenCalledWith("We need SQL");
	});

	it("says how many keywords were found", () => {
		setAi({ jobDescription: "We need SQL" });
		ui(<AtsJobCard report={report({ fromJob: true, found: ["SQL"], missing: ["Python", "Tableau"] })} />);

		expect(screen.getByText("Matched to your job description")).toBeInTheDocument();
		expect(screen.getByText("1 of 3 keywords found")).toBeInTheDocument();
	});
});

describe("JobDescriptionField", () => {
	it("saves trimmed text, only when it changed, and can remove it", async () => {
		const onSave = vi.fn();
		ui(<JobDescriptionField value="Old post" maxLength={20} onSave={onSave} saveLabel="Save" />);
		const field = screen.getByLabelText("Job description");
		const save = screen.getByRole("button", { name: "Save" });

		expect(save).toBeDisabled();
		await userEvent.clear(field);
		await userEvent.type(field, "x".repeat(25));
		expect(field).toHaveValue("x".repeat(20));
		expect(screen.getByText("20 / 20")).toBeInTheDocument();
		await userEvent.click(save);
		await userEvent.click(screen.getByRole("button", { name: "Remove" }));

		expect(onSave.mock.calls).toEqual([["x".repeat(20)], [""]]);
	});

	it("cannot save an empty post", async () => {
		ui(<JobDescriptionField value="" maxLength={20} onSave={vi.fn()} saveLabel="Save" />);
		await userEvent.type(screen.getByLabelText("Job description"), "   ");

		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
		expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
	});
});
