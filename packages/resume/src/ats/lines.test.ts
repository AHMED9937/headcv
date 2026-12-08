import type { ResumeData } from "@headcv/schema/resume/data";
import { describe, expect, it } from "vitest";
import { defaultResumeData } from "@headcv/schema/resume/default";
import { getLineField, htmlToText, listLines, replaceBlockText, replaceLine, setLineField } from "./lines";
import { hashText } from "./text";

const website = { url: "", label: "", inlineLink: false };

const job = (overrides: Partial<ResumeData["sections"]["experience"]["items"][number]> = {}) => ({
	id: "job",
	hidden: false,
	company: "Acme",
	position: "Engineer",
	location: "",
	website,
	description: "",
	roles: [],
	...overrides,
});

const resume = (change: (data: ResumeData) => void) => {
	const data = structuredClone(defaultResumeData);
	change(data);
	return data;
};

describe("htmlToText", () => {
	it("reads every paragraph and list item once, nested lists included", () => {
		const html =
			"<p>Intro &amp; <strong>bold</strong></p><ul><li><p>One &lt;5%&gt;</p><ul><li><p>Nested</p></li></ul></li><li>Plain</li></ul><p></p>loose";

		expect(htmlToText(html).split("\n")).toEqual(["Intro & bold", "One <5%>", "Nested", "Plain", "loose"]);
	});

	it("keeps words separated by a line break apart", () => {
		expect(htmlToText("<p>one<br>two</p>")).toBe("one two");
	});

	it.each(["", "   ", "<p></p>", "<ul></ul>"])("has no text for %j", (html) => {
		expect(htmlToText(html)).toBe("");
	});
});

describe("replaceBlockText", () => {
	const html = "<p>Intro</p><ul><li><p>Worked on <strong>reports</strong></p></li><li>Plain item</li></ul>";

	it("replaces one line and leaves the rest of the markup untouched", () => {
		expect(replaceBlockText(html, 1, hashText("Worked on reports"), "Built 12 reports")).toBe(
			"<p>Intro</p><ul><li><p>Built 12 reports</p></li><li>Plain item</li></ul>",
		);
		expect(replaceBlockText(html, 2, hashText("Plain item"), "New")).toContain("<li>New</li>");
	});

	it("keeps a nested list when its parent item is replaced", () => {
		const nested = "<ul><li>Parent<ul><li>Child</li></ul></li></ul>";
		expect(replaceBlockText(nested, 0, hashText("Parent"), "New")).toBe("<ul><li>New<ul><li>Child</li></ul></li></ul>");
	});

	it("writes text, never markup", () => {
		expect(replaceBlockText("<p>Old</p>", 0, hashText("Old"), '<img src=x onerror="a()"> & co')).toBe(
			'<p>&lt;img src=x onerror="a()"&gt; &amp; co</p>',
		);
	});

	it("refuses a line that changed or is gone", () => {
		expect(replaceBlockText(html, 1, hashText("Something else"), "New")).toBeNull();
		expect(replaceBlockText(html, 9, hashText("Intro"), "New")).toBeNull();
	});
});

describe("listLines", () => {
	it("lists the summary and achievement lines with the place they live in", () => {
		const data = resume((draft) => {
			draft.summary.content = "<p>Engineer.</p>";
			draft.sections.experience.items = [
				job({
					description: "<ul><li><p>Led a team</p></li></ul>",
					roles: [{ id: "role", position: "Lead", description: '<p>See <a href="https://a.co">this</a></p>' }],
				}),
			];
			draft.sections.awards.items = [
				{ id: "award", hidden: false, title: "Award", awarder: "", date: "", website, description: "<p>Ignored</p>" },
			];
		});

		expect(
			listLines(data).map(({ id, text, kind, isListItem, hasLink }) => ({ id, text, kind, isListItem, hasLink })),
		).toEqual([
			{ id: "summary#0", text: "Engineer.", kind: "summary", isListItem: false, hasLink: false },
			{ id: "experience/job#0", text: "Led a team", kind: "achievement", isListItem: true, hasLink: false },
			{ id: "experience/job/role#0", text: "See this", kind: "achievement", isListItem: false, hasLink: true },
		]);
	});

	it("skips everything hidden from the resume", () => {
		const data = resume((draft) => {
			draft.summary = { ...draft.summary, hidden: true, content: "<p>Hidden</p>" };
			draft.sections.experience.items = [job({ hidden: true, description: "<p>Hidden</p>" })];
			draft.sections.projects = {
				...draft.sections.projects,
				hidden: true,
				items: [{ id: "p", hidden: false, name: "P", website, description: "<p>Hidden</p>" }],
			};
		});

		expect(listLines(data)).toEqual([]);
	});

	it("includes custom sections that hold achievements, and ignores cover letters", () => {
		const custom = { title: "", columns: 1, hidden: false };
		const data = resume((draft) => {
			draft.customSections = [
				{ ...custom, id: "c1", type: "experience", items: [job({ description: "<p>Custom line</p>" })] },
				{
					...custom,
					id: "c2",
					type: "cover-letter",
					items: [{ id: "l", hidden: false, recipient: "", content: "<p>Hi</p>" }],
				},
			];
		});

		expect(listLines(data).map(({ id, text }) => [id, text])).toEqual([["c1/job#0", "Custom line"]]);
	});

	it("knows which lines describe a job the candidate still holds", () => {
		const line = "<p>Leads the team</p>";
		const data = resume((draft) => {
			draft.summary.content = "<p>Engineer.</p>";
			draft.sections.experience.items = [
				job({ id: "now", startDate: "2023-01", endDate: "", description: line }),
				job({ id: "before", startDate: "2019-01", endDate: "2022-12", description: line }),
				job({ id: "legacy", period: "2018 - Present", description: line }),
				job({ id: "arabic", period: "٢٠١٨ - حتى الآن", description: line }),
				job({
					id: "roles",
					startDate: "2015-01",
					endDate: "2018-01",
					description: "",
					roles: [
						{ id: "old", position: "A", startDate: "2015-01", endDate: "2016-01", description: line },
						{ id: "new", position: "B", startDate: "2016-01", description: line },
					],
				}),
			];
		});

		expect(Object.fromEntries(listLines(data).map(({ id, current }) => [id, current]))).toEqual({
			"summary#0": false,
			"experience/now#0": true,
			"experience/before#0": false,
			"experience/legacy#0": true,
			"experience/arabic#0": true,
			"experience/roles/old#0": false,
			"experience/roles/new#0": true,
		});
	});
});

describe("replaceLine", () => {
	const data = resume((draft) => {
		draft.summary.content = "<p>Old summary</p>";
		draft.sections.experience.items = [
			job({
				description: "<p>Old line</p>",
				roles: [{ id: "role", position: "Lead", description: "<p>Old role line</p>" }],
			}),
		];
		draft.customSections = [
			{
				id: "c1",
				type: "experience",
				title: "",
				columns: 1,
				hidden: false,
				items: [job({ description: "<p>Old custom</p>" })],
			},
		];
	});

	it.each(listLines(data).map((line) => [line.id, line] as const))("rewrites %s in place", (_id, line) => {
		const draft = structuredClone(data);

		expect(replaceLine(draft, line, "New words")).toBe(true);
		expect(listLines(draft).map(({ text }) => text)).toEqual(
			listLines(data).map(({ id, text }) => (id === line.id ? "New words" : text)),
		);
	});

	it("changes nothing when the line no longer says what it did", () => {
		const [line] = listLines(data);
		if (!line) throw new Error("expected a line");
		const draft = structuredClone(data);
		draft.summary.content = "<p>Edited meanwhile</p>";

		expect(replaceLine(draft, line, "New words")).toBe(false);
		expect(draft.summary.content).toBe("<p>Edited meanwhile</p>");
	});

	it("changes nothing when the entry was deleted", () => {
		const draft = structuredClone(data);
		draft.sections.experience.items = [];
		draft.customSections = [];

		for (const line of listLines(data).slice(1)) expect(replaceLine(draft, line, "New words")).toBe(false);
	});
});

describe("getLineField and setLineField", () => {
	const data = resume((draft) => {
		draft.summary.content = "<p>Summary</p>";
		draft.sections.experience.items = [
			job({
				description: "<p><strong>Bold</strong> line</p>",
				roles: [{ id: "role", position: "", description: "<p>Role</p>" }],
			}),
		];
	});

	it.each([
		[{ section: "summary" as const }, "<p>Summary</p>"],
		[{ section: "experience" as const, itemId: "job" }, "<p><strong>Bold</strong> line</p>"],
		[{ section: "experience" as const, itemId: "job", roleId: "role" }, "<p>Role</p>"],
	])("read and write the whole field of %j, markup included", (target, html) => {
		const draft = structuredClone(data);

		expect(getLineField(draft, target)).toBe(html);
		expect(setLineField(draft, target, "<p>New</p>")).toBe(true);
		expect(getLineField(draft, target)).toBe("<p>New</p>");
	});

	it.each([
		{ section: "basics" as const },
		{ section: "experience" as const, itemId: "gone" },
		{ section: "experience" as const, itemId: "job", roleId: "gone" },
		{ section: "experience" as const, customSectionId: "gone", itemId: "job" },
	])("find nothing for %j", (target) => {
		const draft = structuredClone(data);

		expect(getLineField(draft, target)).toBeUndefined();
		expect(setLineField(draft, target, "<p>New</p>")).toBe(false);
		expect(draft).toEqual(data);
	});
});
