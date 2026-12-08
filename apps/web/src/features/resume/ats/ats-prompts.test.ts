import type { AtsCheck, AtsIssue } from "@headcv/resume/ats";
import type { ResumeData } from "@headcv/schema/resume/data";
import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { ATS_CHECKS, listEntries } from "@headcv/resume/ats";
import { defaultResumeData } from "@headcv/schema/resume/default";
import { getCheckText } from "./ats-labels";
import { describeEntry, getChatPrompt } from "./ats-prompts";

// The prompts below are built while the file loads, so the locale is set first.
i18n.loadAndActivate({ locale: "en", messages: {} });

const website = { url: "", label: "", inlineLink: false };
const LINE = "Worked on reports for the sales team";
const HONEST =
	"Use only facts from my resume or that I give you. Ask me for anything you need, such as numbers or details, before you change anything.";

const line = {
	id: "experience/job#0",
	hash: "h",
	text: LINE,
	kind: "achievement" as const,
	target: { section: "experience" as const, itemId: "job" },
	index: 0,
	isListItem: true,
	hasLink: false,
	current: false,
};

const issue = (overrides: Partial<AtsIssue> = {}): AtsIssue => ({
	id: "issue",
	category: "measurable",
	checks: ["result"],
	target: line.target,
	details: [],
	points: 2,
	impact: "medium",
	...overrides,
});

describe("getChatPrompt", () => {
	it.each(Object.keys(ATS_CHECKS) as AtsCheck[])("works for %s: what to fix, why, and only true facts", (check) => {
		const prompt = getChatPrompt(issue({ checks: [check] }), undefined);
		const { title, why } = getCheckText(check);

		expect(prompt).toContain(title);
		expect(prompt).toContain(why);
		expect(prompt).toContain(HONEST);
		expect(prompt).not.toMatch(/undefined|null|""/);
	});

	it("quotes the line, names its entry and lists every problem", () => {
		const prompt = getChatPrompt(issue({ checks: ["result", "verb"], line }), "Analyst, Acme");

		expect(prompt.split("\n")).toEqual([
			"Help me improve my resume. What to fix: Show a measurable result, Start with a strong action verb.",
			`${getCheckText("result").why} ${getCheckText("verb").why}`,
			`The line, from my "Analyst, Acme" entry: "${LINE}"`,
			HONEST,
		]);
	});

	it("names the entry when the issue is about a whole entry", () => {
		expect(getChatPrompt(issue({ checks: ["entry-dates"] }), "Analyst, Acme")).toContain(
			'It is about my "Analyst, Acme" entry.',
		);
	});

	it("passes on the details, such as the missing keywords", () => {
		expect(getChatPrompt(issue({ checks: ["job-keywords"], details: ["SQL", "Power BI"] }), undefined)).toContain(
			"Details: SQL, Power BI.",
		);
	});

	it("lists the problems the way the prompt's language does", () => {
		i18n.loadAndActivate({ locale: "ar", messages: {} });
		const prompt = getChatPrompt(
			issue({ checks: ["result", "verb", "outcome"], details: ["SQL", "Power BI"] }),
			undefined,
		);
		i18n.loadAndActivate({ locale: "en", messages: {} });

		expect(prompt).toContain(`${getCheckText("result").title}، و${getCheckText("verb").title}، و`);
		expect(prompt).toContain("SQL وPower BI");
	});

	it("quotes a line even when its entry cannot be named", () => {
		expect(getChatPrompt(issue({ line }), undefined)).toContain(`The line: "${LINE}"`);
	});
});

describe("describeEntry", () => {
	const data = structuredClone(defaultResumeData) as ResumeData;
	data.sections.experience.items = [
		{
			id: "job",
			hidden: false,
			company: "Acme",
			position: "Analyst",
			location: "",
			website,
			description: "",
			roles: [{ id: "role", position: "Lead Analyst", description: "" }],
		},
	];
	data.sections.education.items = [
		{
			id: "school",
			hidden: false,
			school: "Suez Canal University",
			degree: "BSc",
			area: "",
			grade: "",
			location: "",
			website,
			description: "",
		},
	];
	// A custom section can hold an item with the same id as a built-in one.
	data.customSections = [
		{
			id: "freelance",
			type: "experience",
			title: "Freelance",
			columns: 1,
			hidden: false,
			items: [
				{
					id: "job",
					hidden: false,
					company: "Freelance",
					position: "Designer",
					location: "",
					website,
					description: "",
					roles: [],
				},
			],
		},
	];
	const entries = listEntries(data);

	it.each([
		["a job", { section: "experience", itemId: "job" }, "Analyst, Acme"],
		["a role within a job", { section: "experience", itemId: "job", roleId: "role" }, "Lead Analyst, Acme"],
		["a degree", { section: "education", itemId: "school" }, "BSc, Suez Canal University"],
		[
			"a job in a custom section",
			{ section: "experience", itemId: "job", customSectionId: "freelance" },
			"Designer, Freelance",
		],
		["something that is gone", { section: "experience", itemId: "nope" }, undefined],
	] as const)("names %s", (_name, target, expected) => {
		expect(describeEntry(entries, target)).toBe(expected);
	});
});
