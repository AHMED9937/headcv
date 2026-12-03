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

const { AtsAiBar, AtsFixes, AtsJobCard } = await import("./ats-ai-panel");
const { AtsIssueCard } = await import("./ats-issue-card");
const { JobDescriptionField } = await import("@/features/resume/job-description-field");

const ui = (element: ReactElement) => render(<I18nProvider i18n={i18n}>{element}</I18nProvider>);
const setAi = (overrides: Partial<AtsAi>) => {
	ats.ai = {
		...inertAtsAi,
		available: true,
		analyze: vi.fn(),
		keep: vi.fn(),
		revert: vi.fn(),
		regenerate: vi.fn(),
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
	rewrite: "Built [number] reports in [time]",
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

describe("an AI suggestion", () => {
	it("keeps the line only once every blank is filled, with the real values", async () => {
		openCard(issue());
		const keep = screen.getByRole("button", { name: "Keep" });
		expect(keep).toBeDisabled();

		await userEvent.type(screen.getByLabelText("Number"), "12");
		expect(keep).toBeDisabled();
		await userEvent.type(screen.getByLabelText("Time"), "2 weeks");
		await userEvent.click(keep);

		expect(ats.ai.keep).toHaveBeenCalledWith(
			expect.objectContaining({ id: issue().id }),
			"Built 12 reports in 2 weeks",
		);
	});

	it("asks you for how you did it and what it achieved, never guessing them", async () => {
		openCard(issue({ rewrite: "Built reports that [outcome] by [how]" }));
		const keep = screen.getByRole("button", { name: "Keep" });

		await userEvent.type(screen.getByLabelText("What it achieved"), "cut closing time 2 days");
		expect(keep).toBeDisabled();
		await userEvent.type(screen.getByLabelText("How you did it"), "automating the exports");
		await userEvent.click(keep);

		expect(ats.ai.keep).toHaveBeenCalledWith(
			expect.objectContaining({ id: issue().id }),
			"Built reports that cut closing time 2 days by automating the exports",
		);
	});

	it("shows the current line once and the suggestion once", () => {
		openCard(issue({ rewrite: "Built weekly reports" }));

		expect(screen.getByText("Built weekly reports")).toBeInTheDocument();
		expect(screen.getAllByText("Worked on reports").filter(({ tagName }) => tagName === "BLOCKQUOTE")).toHaveLength(1);
	});

	it("shows the values typed into the blanks in the suggestion", async () => {
		openCard(issue());
		await userEvent.type(screen.getByLabelText("Number"), "12");

		expect(screen.getByText("Built 12 reports in [time]")).toBeInTheDocument();
	});

	it("offers every way to change the line", async () => {
		openCard(issue());
		await userEvent.click(screen.getByRole("button", { name: "Regenerate" }));
		await userEvent.click(screen.getByRole("button", { name: "Edit with AI" }));
		await userEvent.click(screen.getByRole("button", { name: "Edit manually" }));

		expect(ats.ai.regenerate).toHaveBeenCalledOnce();
		expect(ats.ai.askAI).toHaveBeenCalledOnce();
		expect(ats.editIssue).toHaveBeenCalledOnce();
	});

	it("is not kept in one click when it would drop a link", () => {
		openCard(issue({ line: { ...line, hasLink: true } }));

		expect(screen.queryByRole("button", { name: "Keep" })).not.toBeInTheDocument();
		expect(screen.getByText("This line has a link, so edit it by hand to keep the link.")).toBeInTheDocument();
	});

	it("waits while a new suggestion is on its way", () => {
		setAi({ regenerating: "h1" });
		openCard(issue({ rewrite: "Built weekly reports" }));

		expect(screen.getByRole("button", { name: "Keep" })).toBeDisabled();
		expect(screen.getByRole("button", { name: "Regenerate" })).toBeDisabled();
	});

	it("starts with empty blanks when a new suggestion arrives", async () => {
		const { rerender } = openCard(issue());
		await userEvent.type(screen.getByLabelText("Number"), "12");

		rerender(
			<I18nProvider i18n={i18n}>
				<Accordion defaultValue={[issue().id]}>
					<AtsIssueCard issue={issue({ rewrite: "Made [number] reports" })} />
				</Accordion>
			</I18nProvider>,
		);
		expect(screen.getByLabelText("Number")).toHaveValue("");
	});

	it("asks you to check it is true before you keep it", () => {
		openCard(issue());
		expect(screen.getByText("Keep it only if every word is true for you.")).toBeInTheDocument();
	});

	it("can be asked for when a line has none yet", async () => {
		const suggest = vi.fn();
		setAi({ suggest });
		openCard(issue({ rewrite: null }));
		await userEvent.click(screen.getByRole("button", { name: "Suggest a fix" }));

		expect(suggest).toHaveBeenCalledWith(expect.objectContaining({ id: issue().id }));
		expect(screen.queryByRole("button", { name: "Keep" })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit with AI" })).toBeInTheDocument();
	});

	it.each([
		["while the AI checks the resume", { isAnalyzing: true }],
		["while this line gets its suggestion", { regenerating: "h1" }],
	])("waits %s", (_name, state) => {
		setAi(state);
		openCard(issue({ rewrite: null }));
		expect(screen.getByRole("button", { name: "Suggest a fix" })).toBeDisabled();
	});

	it("is not offered for an issue that is not about one line", () => {
		openCard(issue({ rewrite: null, line: undefined, checks: ["phone"] }));
		expect(screen.queryByRole("button", { name: "Suggest a fix" })).not.toBeInTheDocument();
	});

	it("offers only manual editing without an AI provider", () => {
		setAi({ available: false });
		openCard(issue({ rewrite: null }));

		expect(screen.queryByRole("button", { name: "Suggest a fix" })).not.toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Edit with AI" })).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Edit manually" })).toBeInTheDocument();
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

describe("AtsFixes", () => {
	it("lists what was kept, what it gained, and reverts it", async () => {
		const fix = {
			issueId: "i1",
			target: line.target,
			before: "<p>a</p>",
			after: "<p>b</p>",
			text: "Built 12 reports",
			gained: 4,
		};
		ui(<AtsFixes fixes={[fix]} />);

		expect(screen.getByRole("heading", { name: "Fixed" })).toBeInTheDocument();
		expect(screen.getByText("+4")).toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Revert: Built 12 reports" }));
		expect(ats.ai.revert).toHaveBeenCalledWith(fix);
	});

	it("shows nothing before anything is fixed", () => {
		const { container } = ui(<AtsFixes fixes={[]} />);
		expect(container).toBeEmptyDOMElement();
	});
});
