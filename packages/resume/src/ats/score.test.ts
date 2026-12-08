import type { AtsAnalysis } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import type { AtsCheck } from "./score";
import { describe, expect, it } from "vitest";
import { ATS_ANALYSIS_VERSION } from "@headcv/schema/resume/analysis";
import { defaultResumeData } from "@headcv/schema/resume/default";
import { sampleResumeData } from "@headcv/schema/resume/sample";
import { listLines, replaceLine } from "./lines";
import { getKeywordSource, listUncheckedLines, scoreResume } from "./score";
import { hashText } from "./text";

const website = { url: "", label: "", inlineLink: false };
const skill = (name: string) => ({
	id: name,
	hidden: false,
	icon: "",
	iconColor: "",
	name,
	proficiency: "",
	level: 0,
	keywords: [] as string[],
});

const STRONG_LINES = [
	"Cut checkout errors 32% by rewriting validation for 4 payment flows in TypeScript",
	"Led 6 engineers to ship a React billing system serving 40,000 users",
	"Built a Node pipeline that halved release time across 12 services",
];
const list = (lines: string[]) => `<ul>${lines.map((line) => `<li><p>${line}</p></li>`).join("")}</ul>`;

/** A resume with nothing to fix; each test breaks one thing. */
const strongResume = (change: (data: ResumeData) => void = () => {}) => {
	const data = structuredClone(defaultResumeData);
	data.basics = {
		name: "Sara Ali",
		headline: "Software Engineer",
		email: "sara@example.com",
		phone: "+20 100 123 4567",
		location: "Cairo",
		website: { url: "https://example.com", label: "" },
		customFields: [],
	};
	data.summary.content =
		"<p>Software engineer who builds billing systems in TypeScript, React and Node. Known for measured releases, clear writing and mentoring new engineers through their first launches.</p>";
	data.sections.experience.items = [
		{
			id: "job",
			hidden: false,
			company: "Acme",
			position: "Software Engineer",
			location: "Cairo",
			startDate: "2022-01",
			endDate: "",
			website,
			description: list(STRONG_LINES),
			roles: [],
		},
	];
	data.sections.education.items = [
		{
			id: "school",
			hidden: false,
			school: "Suez Canal University",
			degree: "BSc",
			area: "Computer Science",
			grade: "",
			location: "",
			startDate: "2018-09",
			endDate: "2022-06",
			website,
			description: "",
		},
	];
	data.sections.skills.items = ["TypeScript", "React", "Node", "Validation", "Billing"].map(skill);
	change(data);
	return data;
};

const UNPROVEN_SKILLS = ["Rust", "Go", "Swift", "Perl", "Ruby"];

const editJob = (data: ResumeData, change: Partial<ResumeData["sections"]["experience"]["items"][number]>) =>
	Object.assign(data.sections.experience.items[0] ?? {}, change);

const setLines = (data: ResumeData, lines: string[]) => editJob(data, { description: list(lines) });

const analysis = (overrides: Partial<AtsAnalysis> = {}): AtsAnalysis => ({
	version: ATS_ANALYSIS_VERSION,
	lines: {},
	keywords: null,
	jobDescription: "",
	...overrides,
});

const checksOf = (data: ResumeData, ai?: AtsAnalysis) => scoreResume(data, ai).issues.flatMap(({ checks }) => checks);

describe("scoreResume", () => {
	it("gives a resume with nothing to fix 100", () => {
		const report = scoreResume(strongResume());

		expect(report.issues).toEqual([]);
		expect(report.overall).toBe(100);
		expect(report.categories).toEqual({
			structure: { score: 100, issues: 0 },
			measurable: { score: 100, issues: 0 },
			keywords: { score: 100, issues: 0 },
		});
	});

	it("never shows a good category for an empty resume", () => {
		const report = scoreResume(defaultResumeData);

		expect(report.overall).toBeLessThan(10);
		expect(report.categories).toMatchObject({ measurable: { score: 0, issues: 1 }, keywords: { score: 0, issues: 1 } });
	});

	it("does not hide missing essentials behind a long history", () => {
		const data = strongResume((draft) => {
			Object.assign(draft.basics, { headline: "" });
			Object.assign(draft.summary, { content: "" });
			Object.assign(draft.sections.skills, { items: [] });
		});
		const long = structuredClone(data);
		for (let index = 0; index < 10; index++) {
			long.sections.experience.items.push(...data.sections.experience.items.map((job) => ({ ...job, id: `${index}` })));
		}

		expect(scoreResume(data).overall).toBeLessThan(80);
		expect(scoreResume(long).overall).toBe(scoreResume(data).overall);
	});

	it.each([1, 2, 3, 4])("charges for leftover template text each time, up to a limit (%i)", (count) => {
		const data = strongResume((draft) => {
			draft.sections.experience.items = draft.sections.experience.items.flatMap((job) =>
				Array.from({ length: 6 }, (_, index) => ({
					...job,
					id: `${index}`,
					company: index < count ? "{Company Name}" : "Acme",
				})),
			);
		});
		const { issues, categories } = scoreResume(data);

		expect(issues.map(({ checks }) => checks)).toEqual(Array.from({ length: count }, () => ["placeholder"]));
		// 6 of the 47 structure points: the 43 that every resume has, plus newest-first and bullets per job.
		expect(categories.structure.score).toBe(Math.round(100 * (1 - (6 / 47) * (Math.min(count, 3) / 3))));
	});

	it.each<[string, (data: ResumeData) => unknown]>([
		["name", ({ basics }) => Object.assign(basics, { name: " " })],
		["email", ({ basics }) => Object.assign(basics, { email: "not-an-email" })],
		["phone", ({ basics }) => Object.assign(basics, { phone: "123" })],
		["location", ({ basics }) => Object.assign(basics, { location: "" })],
		["headline", ({ basics }) => Object.assign(basics, { headline: "" })],
		["link", ({ basics }) => Object.assign(basics.website, { url: "" })],
		["summary", ({ summary }) => Object.assign(summary, { content: "" })],
		["summary", ({ summary }) => Object.assign(summary, { hidden: true })],
		["summary-length", ({ summary }) => Object.assign(summary, { content: "<p>Software engineer.</p>" })],
		["skills", ({ sections }) => Object.assign(sections.skills, { items: [skill("React")] })],
		["entry-title", (data) => editJob(data, { position: "" })],
		["entry-title", ({ sections }) => Object.assign(sections.education.items[0] ?? {}, { degree: "", area: "" })],
		["entry-dates", (data) => editJob(data, { startDate: "" })],
		["entry-lines", (data) => editJob(data, { description: "<p></p>" })],
		["entry-bullets", (data) => editJob(data, { description: `<p>${"Built 3 tools. ".repeat(20)}</p>` })],
		["placeholder", (data) => editJob(data, { company: "{Company Name}" })],
		["placeholder", ({ basics }) => Object.assign(basics, { headline: "[Job title]" })],
		["verb", (data) => setLines(data, ["Responsible for 4 payment flows and TypeScript", ...STRONG_LINES])],
		["length", (data) => setLines(data, ["Cut costs 30%", ...STRONG_LINES])],
		["filler", (data) => setLines(data, ["Led 3 launches as a results-driven team lead", ...STRONG_LINES])],
		["result", (data) => setLines(data, ["Designed the internal tools team members rely on"])],
		["no-lines", ({ sections }) => Object.assign(sections.experience, { items: [] })],
		["skills-evidence", ({ sections }) => Object.assign(sections.skills, { items: UNPROVEN_SKILLS.map(skill) })],
		["headline-match", ({ basics }) => Object.assign(basics, { headline: "Pastry Chef" })],
	])("flags %s", (check, change) => {
		expect(checksOf(strongResume())).not.toContain(check);
		expect(checksOf(strongResume(change))).toContain(check);
	});

	it("accepts dates and lines that live on an entry's roles", () => {
		const data = strongResume((draft) => {
			for (const item of draft.sections.experience.items) {
				item.roles = [
					{ id: "role", position: "Software Engineer", startDate: "2022-01", description: item.description },
				];
				Object.assign(item, { position: "", startDate: "", description: "" });
			}
		});

		expect(scoreResume(data).overall).toBe(100);
	});

	it("asks for results in only as many lines as the target needs, weakest first", () => {
		const data = strongResume((draft) =>
			setLines(draft, [
				"Designed the internal tools team members rely on",
				"Worked on the onboarding experience with design",
				...STRONG_LINES.slice(0, 1),
				"Wrote the TypeScript style guide the company follows",
				"Reviewed pull requests for the React platform group",
			]),
		);
		const missingResult = scoreResume(data).issues.filter(({ checks }) => checks.includes("result"));

		// 5 lines need 3 results; one has it, so two are asked for, starting with the weak opener.
		expect(missingResult.map(({ line }) => line?.index).sort()).toEqual([0, 1]);
	});

	it("asks for nothing more once enough lines show a result", () => {
		const data = strongResume((draft) =>
			setLines(draft, [
				...Array.from({ length: 7 }, (_, index) => `Shipped ${index + 2} TypeScript and React releases for billing`),
				"Wrote the TypeScript style guide the company follows",
				"Reviewed pull requests for the React platform group",
				"Designed the Node validation layer for the billing team",
			]),
		);

		expect(checksOf(data)).not.toContain("result");
	});

	it("gives part of the points for part of the skills", () => {
		const data = strongResume((draft) => Object.assign(draft.sections.skills, { items: ["React", "Node"].map(skill) }));

		// 2 of 5 skills: 40% of the 4 points out of 13 that this check is worth.
		expect(scoreResume(data).categories.keywords.score).toBe(Math.round(100 * (1 - (4 * 0.6) / 13)));
	});

	it("reads the keywords of grouped skills instead of the group's name", () => {
		const data = strongResume((draft) => {
			const group = { ...skill("Frontend"), keywords: ["TypeScript", "React", "Node", "Validation", "Billing"] };
			draft.sections.skills.items = [group];
		});

		expect(scoreResume(data).overall).toBe(100);
	});

	it("shows a line with several problems once", () => {
		const data = strongResume((draft) => setLines(draft, ["Worked on things"]));
		const issues = scoreResume(data).issues.filter(({ line }) => line);

		expect(issues).toHaveLength(1);
		expect(issues[0]).toMatchObject({ category: "measurable", checks: ["result", "verb", "length"] });
	});

	it("does not judge Arabic lines with English word lists", () => {
		const data = strongResume((draft) =>
			setLines(draft, [
				"قدت فريقًا من ٨ مهندسين لإطلاق نظام الفوترة الجديد",
				"خفضت أخطاء الدفع بنسبة 32% خلال ستة أشهر",
			]),
		);

		expect(checksOf(data)).not.toEqual(expect.arrayContaining(["verb"]));
		expect(checksOf(data)).not.toContain("result");
		expect(checksOf(data)).not.toContain("filler");
	});

	it("leaves word-list checks out of the total for Arabic, instead of passing them", () => {
		const data = strongResume((draft) => setLines(draft, ["قدت تطوير نظام الفوترة الجديد في الشركة"]));

		// Only "result" (6, failed) and "length" (1, passed) apply.
		expect(scoreResume(data).categories.measurable.score).toBe(Math.round(100 / 7));
	});

	it("ignores hidden custom sections", () => {
		const data = strongResume((draft) => {
			const items = draft.sections.experience.items.map((job) => ({ ...job, position: "", description: "" }));
			draft.customSections = [{ id: "c1", type: "experience", title: "", columns: 1, hidden: true, items }];
		});

		expect(scoreResume(data).overall).toBe(100);
	});

	it("ignores hidden entries", () => {
		const data = strongResume((draft) => {
			const [job] = draft.sections.experience.items;
			if (job) draft.sections.experience.items.push({ ...job, id: "old", hidden: true, position: "", description: "" });
		});

		expect(scoreResume(data).overall).toBe(100);
	});

	it("leaves cover letters out of the score", () => {
		const data = strongResume((draft) => {
			const letter = { id: "letter", hidden: false, recipient: "{Company Name}", content: "<p>Dear [name]</p>" };
			draft.customSections = [
				{ id: "c1", type: "cover-letter", title: "", columns: 1, hidden: false, items: [letter] },
			];
		});

		expect(scoreResume(data).overall).toBe(100);
	});

	it("catches the leftover sample text in the sample resume", () => {
		expect(checksOf(sampleResumeData)).toContain("placeholder");
	});
});

describe("the promises the UI makes", () => {
	const weak = strongResume((draft) => {
		draft.basics.phone = "";
		draft.basics.location = "";
		draft.summary.content = "<p>Team player.</p>";
		setLines(draft, ["Responsible for managing the team", "Worked on reports", STRONG_LINES[0] ?? ""]);
		draft.sections.skills.items = ["Rust", "Go"].map(skill);
	});

	it.each([
		["weak", weak],
		["sample", sampleResumeData],
		["empty", defaultResumeData],
	])("the points of every issue add up to what is missing from 100 (%s)", (_name, data) => {
		const { overall, issues } = scoreResume(data);
		const points = issues.reduce((sum, issue) => sum + issue.points, 0);

		expect(Math.abs(100 - points - overall)).toBeLessThanOrEqual(0.5);
	});

	it("scores the same resume the same way every time, without changing it", () => {
		const before = structuredClone(weak);

		expect(scoreResume(weak)).toEqual(scoreResume(structuredClone(weak)));
		expect(weak).toEqual(before);
	});

	it("lists the most valuable fix first, with a matching impact label", () => {
		const { issues } = scoreResume(weak);
		const order = { high: 0, medium: 1, low: 2 };

		expect(issues.map(({ points }) => points)).toEqual([...issues.map(({ points }) => points)].sort((a, b) => b - a));
		expect(issues.map(({ impact }) => order[impact])).toEqual([...issues.map(({ impact }) => order[impact])].sort());
	});

	it.each<[string, (data: ResumeData) => unknown]>([
		["adding a phone", ({ basics }) => Object.assign(basics, { phone: "+20 100 123 4567" })],
		["adding a location", ({ basics }) => Object.assign(basics, { location: "Cairo" })],
		["removing filler", ({ summary }) => Object.assign(summary, { content: "<p>Builds teams.</p>" })],
		["a stronger line", (data) => setLines(data, [STRONG_LINES[1] ?? "", "Worked on reports", STRONG_LINES[0] ?? ""])],
		[
			"more skills",
			({ sections }) =>
				Object.assign(sections.skills, { items: ["React", "Node", "TypeScript", "SQL", "Go"].map(skill) }),
		],
	])("never lowers the score for %s", (_name, fix) => {
		const fixed = structuredClone(weak);
		fix(fixed);

		expect(scoreResume(fixed).overall).toBeGreaterThanOrEqual(scoreResume(weak).overall);
		expect(scoreResume(fixed).issues.length).toBeLessThan(scoreResume(weak).issues.length + 1);
	});

	it("gives exactly the advertised points when one problem is fixed", () => {
		const data = strongResume((draft) => {
			draft.basics.phone = "";
		});
		const [issue] = scoreResume(data).issues;

		expect(issue?.checks).toEqual(["phone"]);
		expect(scoreResume(strongResume()).overall - scoreResume(data).overall).toBe(Math.round(issue?.points ?? 0));
	});

	it("keeps an issue's id while its words are edited", () => {
		const idOf = (line: string) =>
			scoreResume(strongResume((draft) => setLines(draft, [line]))).issues.find(({ line: found }) => found)?.id;

		expect(idOf("Worked on reports")).toBe(idOf("Worked on reports for sales"));
	});
});

describe("AI verdicts", () => {
	const line = "Shipped 5 integrated subsystems in TypeScript and React for the team";
	// Three bullets, so the job itself is fine and only the verdicts about this line count.
	const data = strongResume((draft) => setLines(draft, [line, STRONG_LINES[1] ?? "", STRONG_LINES[2] ?? ""]));

	it("add the problems only judgment can find", () => {
		const ai = analysis({ lines: { [hashText(line)]: { problems: ["method", "language"] } } });
		const [issue] = scoreResume(data, ai).issues;

		expect(checksOf(data)).toEqual([]);
		expect(issue).toMatchObject({ checks: ["method", "language"] });
	});

	it("ask how a line got its result only once it says what it achieved", () => {
		const noOutcome = analysis({ lines: { [hashText(line)]: { problems: ["outcome", "method"] } } });

		// Without an outcome the task itself is the how: X comes first.
		expect(checksOf(data, noOutcome)).toEqual(["outcome"]);
	});

	it("ask for the X and Z of XYZ only with the current questions, and ask older verdicts again", () => {
		const old = {
			...analysis({ lines: { [hashText(line)]: { problems: ["verb", "outcome", "language"] } } }),
		};
		delete old.version;

		// Until it is checked again, the old verdict still answers the questions it was asked, and only those:
		// its silence about X and Z is not a pass, so they neither cost nor earn points yet.
		expect(checksOf(data, old)).toEqual(["verb", "language"]);
		const passed = analysis({ lines: { [hashText(line)]: { problems: ["verb", "language"] } } });
		expect(scoreResume(data, old).overall).not.toBe(scoreResume(data, passed).overall);
		expect(listUncheckedLines(data, old).map(({ text }) => text)).toContain(line);
		expect(
			listUncheckedLines(data, analysis({ lines: { [hashText(line)]: { problems: [] } } })).map(({ text }) => text),
		).not.toContain(line);
	});

	it("keep the points of every issue adding up to what is missing from 100", () => {
		const weak = "Worked on reports";
		const both = strongResume((draft) => setLines(draft, [weak, line]));
		const ai = analysis({
			lines: {
				[hashText(weak)]: { problems: ["verb", "outcome", "method"] },
				[hashText(line)]: { problems: ["method", "language"] },
			},
		});
		const { overall, issues } = scoreResume(both, ai);

		expect(Math.abs(100 - issues.reduce((sum, issue) => sum + issue.points, 0) - overall)).toBeLessThanOrEqual(0.5);
	});

	it("never decide whether a line has a measurable result: the rules do", () => {
		const text = "Turned a failing release process into the standard every TypeScript and React team follows";
		const noNumber = strongResume((draft) => setLines(draft, [text]));
		const saysFine = analysis({ lines: { [hashText(text)]: { problems: [] } } });
		// Version 1 could still say "result"; a raw saved verdict like that must not count either.
		const saysMissing = analysis({ lines: { [hashText(line)]: { problems: ["result"] as never } } });

		expect(checksOf(noNumber, saysFine)).toContain("result");
		expect(checksOf(data, saysMissing)).not.toContain("result");
		expect(scoreResume(data, saysMissing).overall).toBe(scoreResume(data).overall);
	});

	it("decide whether the opening verb is strong", () => {
		const weak = "Helped 40 React teams cut release time in half";
		const strong = "Shipped 40 React releases for the billing team";
		const both = strongResume((draft) => setLines(draft, [weak, strong]));
		const ai = analysis({
			lines: {
				[hashText(weak)]: { problems: [] },
				[hashText(strong)]: { problems: ["verb"] },
			},
		});
		const flagged = (verdicts?: AtsAnalysis) =>
			scoreResume(both, verdicts)
				.issues.filter(({ checks }) => checks.includes("verb"))
				.map(({ line }) => line?.text);

		expect(flagged()).toEqual([weak]);
		expect(flagged(ai)).toEqual([strong]);
	});

	it("stop applying as soon as the words change", () => {
		const ai = analysis({ lines: { [hashText(line)]: { problems: ["outcome"] } } });
		const edited = structuredClone(data);
		const [target] = listLines(edited).filter(({ text }) => text === line);
		if (!target) throw new Error("expected the line");
		replaceLine(edited, target, "Shipped 9 integrated subsystems in TypeScript and React for the team");

		expect(checksOf(data, ai)).toContain("outcome");
		expect(checksOf(edited, ai)).not.toContain("outcome");
	});

	it("are only requested for lines the AI has not seen, once each", () => {
		const repeated = strongResume((draft) =>
			setLines(draft, [line, line, "Technologies: React, Node", "Grew [number] users"]),
		);
		const pending = listUncheckedLines(repeated);

		expect(pending.map(({ text }) => text)).toEqual([expect.stringContaining("Software engineer who builds"), line]);
		expect(listUncheckedLines(repeated, analysis({ lines: { [hashText(line)]: { problems: [] } } }))).toHaveLength(1);
	});
});

describe("target keywords", () => {
	const withTerms = (data: ResumeData, terms: string[], jobDescription = "") =>
		analysis({
			jobDescription,
			keywords: { source: getKeywordSource(data, jobDescription), fromJob: jobDescription !== "", terms },
		});

	it("are searched for by code, in the whole resume", () => {
		const data = strongResume();
		const report = scoreResume(data, withTerms(data, ["typescript", "Kubernetes", "Computer Science"], "We need…"));

		expect(report.keywords).toEqual({
			fromJob: true,
			found: ["typescript", "Computer Science"],
			missing: ["Kubernetes"],
		});
		expect(report.issues[0]).toMatchObject({ checks: ["job-keywords"], details: ["Kubernetes"] });
	});

	it("do not count when they were picked for another headline", () => {
		const data = strongResume();
		const ai = withTerms(data, ["Kubernetes"]);
		data.basics.headline = "Software Engineer, Payments";

		expect(scoreResume(data, ai).keywords).toBeNull();
		expect(checksOf(data, ai)).not.toContain("job-keywords");
	});

	it("from a job description survive a headline change", () => {
		const data = strongResume();
		const ai = withTerms(data, ["React"], "We need React");
		data.basics.headline = "Software Engineer, Payments";

		expect(scoreResume(data, ai).keywords).toEqual({ fromJob: true, found: ["React"], missing: [] });
	});
});

describe("matching a job post", () => {
	const POST = "We are hiring.";
	const need = (term: string, required = true, aliases: string[] = []) => ({ term, required, aliases });
	const withPost = (data: ResumeData, requirements: ReturnType<typeof need>[], title: string | null = null) =>
		analysis({
			jobDescription: POST,
			keywords: {
				source: getKeywordSource(data, POST),
				fromJob: true,
				terms: requirements.map(({ term }) => term),
				requirements,
				title,
			},
		});
	const issueOf = (data: ResumeData, ai: AtsAnalysis, check: AtsCheck) =>
		scoreResume(data, ai).issues.find(({ checks }) => checks.includes(check));

	it("costs twice as much for a missing required skill as for a nice-to-have one", () => {
		const data = strongResume();
		const ai = withPost(data, [need("Kubernetes"), need("TypeScript"), need("Terraform", false), need("Kafka", false)]);

		const required = issueOf(data, ai, "required-keywords");
		const preferred = issueOf(data, ai, "preferred-keywords");
		expect(required).toMatchObject({ details: ["Kubernetes"] });
		expect(preferred).toMatchObject({ details: ["Terraform", "Kafka"] });
		// One required skill missing costs exactly what two nice-to-have ones cost.
		expect(required?.points).toBeCloseTo(preferred?.points ?? 0, 6);
		expect(checksOf(data, ai)).not.toContain("job-keywords");
	});

	it("keeps the whole post worth what the one keyword list was worth", () => {
		const data = strongResume();
		const asOneList = analysis({
			jobDescription: POST,
			keywords: { source: getKeywordSource(data, POST), fromJob: true, terms: ["Kubernetes", "Terraform"] },
		});
		const split = withPost(data, [need("Kubernetes"), need("Terraform", false)]);

		expect(scoreResume(data, split).overall).toBe(scoreResume(data, asOneList).overall);
	});

	it("counts a skill written under another name, and suggests the post's word", () => {
		const data = strongResume();
		const ai = withPost(data, [need("Node.js", true, ["Node"]), need("TypeScript")]);

		expect(scoreResume(data, ai).keywords).toEqual({ fromJob: true, found: ["Node.js", "TypeScript"], missing: [] });
		expect(issueOf(data, ai, "required-keywords")).toBeUndefined();
		expect(issueOf(data, ai, "exact-wording")).toMatchObject({
			details: ["Node → Node.js"],
			target: { section: "skills" },
		});
	});

	it("asks for the post's job title in the headline or a job title held, in any word order", () => {
		const data = strongResume();
		const ai = withPost(data, [need("TypeScript")], "Backend Engineer");

		expect(issueOf(data, ai, "job-title")).toMatchObject({
			details: ["Backend Engineer"],
			target: { section: "basics" },
		});
		editJob(data, { position: "Engineer, Backend" });
		expect(issueOf(data, ai, "job-title")).toBeUndefined();
	});

	it("checks no wording or job title without a post", () => {
		const data = strongResume();
		const ai = analysis({
			keywords: {
				source: getKeywordSource(data, ""),
				fromJob: false,
				terms: ["Node.js", "Kubernetes"],
				requirements: [need("Node.js", true, ["Node"]), need("Kubernetes")],
				title: "Backend Engineer",
			},
		});

		expect(issueOf(data, ai, "job-keywords")).toMatchObject({ details: ["Kubernetes"] });
		const checks = checksOf(data, ai);
		for (const check of ["exact-wording", "job-title", "required-keywords"] as const)
			expect(checks).not.toContain(check);
	});
});

describe("what recruiters ask of a work history", () => {
	const NOW = new Date(Date.UTC(2026, 11, 1));
	const job = (id: string, startDate: string, endDate: string, lines = STRONG_LINES) => ({
		id,
		hidden: false,
		company: `Company ${id}`,
		position: "Software Engineer",
		location: "",
		startDate,
		endDate,
		website,
		description: list(lines),
		roles: [],
	});
	const withJobs = (jobs: ReturnType<typeof job>[], change: (data: ResumeData) => void = () => {}) =>
		strongResume((draft) => {
			draft.sections.experience.items = jobs;
			change(draft);
		});
	const issuesOf = (data: ResumeData, check: string) =>
		scoreResume(data, undefined, NOW).issues.filter(({ checks }) => checks.includes(check as never));

	it("asks for the newest job first", () => {
		const older = job("old", "2018-01", "2021-12");
		const newer = job("new", "2022-01", "");

		expect(issuesOf(withJobs([older, newer]), "newest-first")).toMatchObject([{ target: { section: "experience" } }]);
		expect(issuesOf(withJobs([newer, older]), "newest-first")).toEqual([]);
	});

	it("judges each list of jobs on its own, and leaves undated jobs to the dates check", () => {
		const data = withJobs([job("a", "2022-01", ""), job("undated", "", "")], (draft) => {
			draft.customSections = [
				{
					id: "freelance",
					type: "experience",
					title: "Freelance",
					columns: 1,
					hidden: false,
					items: [job("f1", "2015-01", "2016-01"), job("f2", "2017-01", "2018-01")],
				},
			];
		});

		expect(issuesOf(data, "newest-first")).toMatchObject([
			{ target: { section: "experience", customSectionId: "freelance" } },
		]);
	});

	it.each([
		["a recent job with 2 bullets", [job("a", "2022-01", "", STRONG_LINES.slice(0, 2))], ["a"]],
		["a recent job with 3 bullets", [job("a", "2022-01", "")], []],
		[
			"the second most recent job with 5 bullets, still recent",
			[job("a", "2022-01", ""), job("b", "2019-01", "2021-12", [...STRONG_LINES, ...STRONG_LINES.slice(0, 2)])],
			[],
		],
		[
			"a recent job with 7 bullets",
			[job("a", "2022-01", "", [...STRONG_LINES, ...STRONG_LINES, ...STRONG_LINES.slice(0, 1)])],
			["a"],
		],
		[
			"an older job with 5 bullets",
			[
				job("a", "2022-01", ""),
				job("b", "2019-01", "2021-12"),
				job("c", "2015-01", "2018-12", [...STRONG_LINES, ...STRONG_LINES.slice(0, 2)]),
			],
			["c"],
		],
		[
			"an older job with 4 bullets",
			[
				job("a", "2022-01", ""),
				job("b", "2019-01", "2021-12"),
				job("c", "2015-01", "2018-12", [...STRONG_LINES, ...STRONG_LINES.slice(0, 1)]),
			],
			[],
		],
	])("counts bullets per job: %s", (_name, jobs, flagged) => {
		expect(issuesOf(withJobs(jobs), "bullet-count").map(({ target }) => target.itemId)).toEqual(flagged);
	});

	it("leaves a job with no bullets or one long paragraph to their own checks", () => {
		const paragraph = `<p>${"Built and shipped features for the billing team every sprint ".repeat(5)}</p>`;
		const data = withJobs([
			{ ...job("a", "2022-01", ""), description: paragraph },
			{ ...job("b", "2019-01", "2021-12"), description: "" },
		]);

		expect(issuesOf(data, "bullet-count")).toEqual([]);
		expect(issuesOf(data, "entry-bullets")).toHaveLength(1);
		expect(issuesOf(data, "entry-lines")).toHaveLength(1);
	});

	it("asks for projects early in a career, and only then", () => {
		const early = withJobs([job("a", "2026-01", "")]);
		const withProject = withJobs([job("a", "2026-01", "")], (draft) => {
			draft.sections.projects.items = [
				{ id: "p", hidden: false, name: "Billing app", period: "", website, description: "" },
			] as never;
		});

		expect(issuesOf(early, "projects")).toMatchObject([{ target: { section: "projects" } }]);
		expect(issuesOf(withProject, "projects")).toEqual([]);
		expect(issuesOf(withJobs([job("a", "2023-01", "")]), "projects")).toEqual([]);
		expect(issuesOf(withJobs([]), "projects")).toHaveLength(1);
		// An undated job could be long ago, so the months are not known.
		expect(issuesOf(withJobs([job("a", "", "")]), "projects")).toEqual([]);
	});

	it.each([
		["Where I worked", false],
		["Work History", true],
		["Professional Experience", true],
		["الخبرات العملية", true],
		["رحلتي", false],
	])("knows %j as an experience heading: %s", (title, standard) => {
		const data = strongResume((draft) => Object.assign(draft.sections.experience, { title }));

		expect(issuesOf(data, "headings").map(({ details }) => details)).toEqual(standard ? [] : [[title]]);
	});

	it("only looks at headings that are shown", () => {
		const data = strongResume((draft) => {
			Object.assign(draft.sections.awards, { title: "Shiny things", hidden: true });
			Object.assign(draft.summary, { title: "About me" });
		});
		expect(issuesOf(data, "headings")).toEqual([]);
	});

	it("asks for a shorter skills list past 20 skills", () => {
		const many = (count: number) =>
			strongResume((draft) =>
				Object.assign(draft.sections.skills, {
					items: Array.from({ length: count }, (_, index) => skill(`Skill ${index}`)),
				}),
			);

		expect(issuesOf(many(21), "skills-focus")).toHaveLength(1);
		expect(issuesOf(many(20), "skills-focus")).toEqual([]);
	});

	it("keeps the points adding up to what is missing from 100 with every new check failing", () => {
		const data = withJobs(
			[job("old", "2025-01", "2025-06", STRONG_LINES.slice(0, 1)), job("new", "2026-01", "", STRONG_LINES.slice(0, 2))],
			(draft) => {
				Object.assign(draft.sections.experience, { title: "Where I worked" });
				Object.assign(draft.sections.skills, {
					items: Array.from({ length: 25 }, (_, index) => skill(`Skill ${index}`)),
				});
			},
		);
		const { overall, issues } = scoreResume(data, undefined, NOW);
		const checks = issues.flatMap((issue) => issue.checks);

		for (const check of ["newest-first", "bullet-count", "headings", "projects", "skills-focus"]) {
			expect(checks).toContain(check);
		}
		expect(Math.abs(100 - issues.reduce((sum, issue) => sum + issue.points, 0) - overall)).toBeLessThanOrEqual(0.5);
	});
});
