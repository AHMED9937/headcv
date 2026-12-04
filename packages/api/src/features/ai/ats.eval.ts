/**
 * How well the HeadCV ATS Score's AI call agrees with labelled lines and job posts, using the configured model.
 * Not part of `test`: it makes real AI calls. Run it before changing analyze-resume-system.md or the model:
 *
 *   pnpm exec dotenvx run -f .env.local -- pnpm --filter @headcv/api eval:ats
 *
 * It prints every disagreement and fails below the targets, so a worse prompt or model cannot ship unnoticed.
 */
import type { AtsLineProblem, AtsRequirement } from "@headcv/schema/resume/analysis";
import type { ResumeData } from "@headcv/schema/resume/data";
import { beforeAll, describe, expect, it } from "vitest";
import { hashText, includesTerm } from "@headcv/resume/ats";
import { defaultResumeData } from "@headcv/schema/resume/default";
import { aiProvidersService } from "../ai-providers/service";
import { analyzeWithAi, planAnalysis } from "./ats";
import { getModel } from "./service";

/** Agreement with the labels below which the prompt or model is not good enough to ship. */
const TARGET = { lines: 0.9, required: 0.9, preferred: 0.8, titles: 0.66 };

/** Printed whether the run passes or not: Vitest hides a passing test's console output. */
const report = (text: string) => process.stdout.write(`${text}\n`);

/** A line, and whether it lacks an outcome (X), a method (Z), or has a language mistake. Labels are a person's. */
const LINES: [text: string, outcome: boolean, method: boolean, language: boolean][] = [
	["Cut checkout errors 32% by rewriting validation for 4 payment flows", false, false, false],
	["Led 6 engineers to ship a billing system serving 40,000 users", false, false, false],
	["Responsible for managing the support team", true, false, false],
	["Worked on reports for the sales team", true, false, false],
	["Increased sales by 20%", false, true, false],
	["Reduced customer churn by 15% in 2023", false, true, false],
	["Built dashboards for the sales team using Power BI", true, false, false],
	["Built Power BI dashboards that cut weekly reporting from 2 days to 2 hours", false, false, false],
	["Grew Instagram following from 2k to 18k in 9 months", false, true, false],
	["Grew Instagram following from 2k to 18k in 9 months by posting daily short videos", false, false, false],
	["Maintained the company website", true, false, false],
	["Improved page load time from 4.2s to 1.1s", false, true, false],
	["Improved page load time from 4.2s to 1.1s by lazy-loading images and caching API calls", false, false, false],
	["Saved $2M a year by renegotiating vendor contracts", false, false, false],
	["Participated in daily stand-ups and sprint planning", true, false, false],
	["Mentored 5 junior developers, 3 of whom were promoted within a year", false, false, false],
	["Designed the onboarding flow for the mobile app", true, false, false],
	["Doubled weekly signups within one quarter by redesigning onboarding", false, false, false],
	["Handled customer complaints by phone and email", true, false, false],
	["Raised NPS from 32 to 51", false, true, false],
	["Automated invoice processing with Python scripts, saving 10 hours a week", false, false, false],
	["Wrote unit tests for the payments service", true, false, false],
	["Cut cloud costs 30%", false, true, false],
	["Cut cloud costs 30% by moving batch jobs to spot instances", false, false, false],
	["Organized team events", true, false, false],
	["Trained 40 new hires on the CRM, cutting ramp-up time from 6 to 3 weeks", false, false, false],
	// The job is finished, so the present tense is a mistake.
	["Manage a team of 5 engineers that ships the billing system", true, false, true],
	["Managd a budjet of $40k for the annual event", true, false, true],
	["خفضت زمن الإصدار بنسبة ٤٠٪ من خلال أتمتة خط النشر", false, false, false],
	["مسؤول عن إدارة فريق الدعم الفني", true, false, false],
	["زيادة المبيعات بنسبة 35% خلال ستة أشهر", false, true, false],
	["إعداد التقارير الشهرية للإدارة", true, false, false],
	["رفعت رضا العملاء من 70% إلى 90%", false, true, false],
	["رفعت رضا العملاء من 70% إلى 90% عبر إطلاق نظام تذاكر جديد", false, false, false],
	["المشاركة في اجتماعات الفريق اليومية", true, false, false],
];

type Post = {
	text: string;
	required: string[];
	preferred: string[];
	/** Other names a good answer gives at least one of. */
	aliases: [term: string, alias: string][];
	/** Names that are a different skill, never another name for one in this post. */
	notAliases: string[];
	title: string;
};

const POSTS: Post[] = [
	{
		text: `Senior Backend Engineer
We are hiring a Senior Backend Engineer to build our payments platform.
Requirements:
- 4+ years with Node.js and TypeScript
- PostgreSQL and Redis
- Kubernetes and Docker
Nice to have:
- Terraform
- Kafka
- GraphQL`,
		required: ["Node.js", "TypeScript", "PostgreSQL", "Redis", "Kubernetes", "Docker"],
		preferred: ["Terraform", "Kafka", "GraphQL"],
		aliases: [
			["PostgreSQL", "Postgres"],
			["Kubernetes", "K8s"],
		],
		notAliases: ["Java", "SQL", "JavaScript"],
		title: "Backend Engineer",
	},
	{
		text: `Data Analyst (m/f/d)
You will turn data into decisions for our sales team.
Must have: SQL, Excel, Power BI and Python.
Bonus: Tableau, dbt.`,
		required: ["SQL", "Excel", "Power BI", "Python"],
		preferred: ["Tableau", "dbt"],
		aliases: [],
		notAliases: ["MySQL", "PostgreSQL", "R"],
		title: "Data Analyst",
	},
	{
		text: `مطلوب مطور تطبيقات جوال
المتطلبات:
- خبرة في Flutter و Dart
- خبرة في Firebase
يفضل:
- معرفة بـ Swift`,
		required: ["Flutter", "Dart", "Firebase"],
		preferred: ["Swift"],
		aliases: [],
		notAliases: ["Kotlin", "React Native"],
		title: "مطور تطبيقات جوال",
	},
];

const resumeWith = (lines: string[], headline: string): ResumeData => {
	const data = structuredClone(defaultResumeData);
	data.basics.headline = headline;
	data.sections.experience.items = [
		{
			id: "job",
			hidden: false,
			company: "Acme",
			position: "Engineer",
			location: "",
			startDate: "2019-01",
			endDate: "2023-06",
			website: { url: "", label: "", inlineLink: false },
			roles: [],
			description: `<ul>${lines.map((line) => `<li><p>${line}</p></li>`).join("")}</ul>`,
		},
	];
	return data;
};

let model: ReturnType<typeof getModel>;

beforeAll(async () => {
	const provider = await aiProvidersService.getDefaultRunnable({ userId: "eval" });
	model = getModel({ ...provider, baseURL: provider.baseURL ?? "" });
	report(`Model: ${provider.provider} ${provider.model}`);
});

describe("line verdicts", () => {
	it(`agree with the labels at least ${TARGET.lines * 100}% of the time, for each question`, async () => {
		const data = resumeWith(
			LINES.map(([text]) => text),
			"Software Engineer",
		);
		const ats = await analyzeWithAi(model, data, planAnalysis(data, undefined, ""));

		const questions: AtsLineProblem[] = ["outcome", "method", "language"];
		const misses: string[] = [];
		const agreement = questions.map((question, column) => {
			let agreed = 0;
			for (const line of LINES) {
				const expected = line[column + 1] as boolean;
				const said = ats.lines[hashText(line[0])]?.problems.includes(question) ?? false;
				if (said === expected) agreed++;
				else misses.push(`${question}: expected ${expected}, AI said ${said}: ${line[0]}`);
			}
			return { question, agreement: agreed / LINES.length };
		});

		report(
			`line verdicts: ${agreement.map(({ question, agreement: share }) => `${question} ${Math.round(share * 100)}%`).join(", ")}`,
		);
		if (misses.length > 0) report(misses.join("\n"));
		for (const { agreement: share } of agreement) expect(share).toBeGreaterThanOrEqual(TARGET.lines);
	});
});

describe("job posts", () => {
	// Totals over every post: one post's answer varies from run to run, the totals much less.
	it("find required and nice-to-have skills, real other names and the job title", async () => {
		const tally = { required: 0, preferred: 0, aliases: 0, titles: 0 };
		const wrongAliases: string[] = [];

		for (const post of POSTS) {
			const data = resumeWith(["Shipped 3 features in the booking app"], "Engineer");
			const ats = await analyzeWithAi(model, data, planAnalysis(data, undefined, post.text));
			const requirements: AtsRequirement[] = ats.keywords?.requirements ?? [];
			const lookUp = (skill: string) => requirements.find(({ term }) => includesTerm(term, skill));
			const hasAlias = ([term, alias]: [string, string]) =>
				lookUp(term)?.aliases.some((name) => name.toLowerCase() === alias.toLowerCase()) ?? false;

			tally.required += post.required.filter((skill) => lookUp(skill)?.required === true).length;
			tally.preferred += post.preferred.filter((skill) => lookUp(skill)?.required === false).length;
			tally.aliases += post.aliases.filter(hasAlias).length;
			tally.titles += Number(ats.keywords?.title?.toLowerCase() === post.title.toLowerCase());
			for (const { term, aliases } of requirements) {
				for (const alias of aliases) if (post.notAliases.includes(alias)) wrongAliases.push(`${alias} → ${term}`);
			}
			report(
				`${post.title}: title "${ats.keywords?.title ?? "none"}"\n${requirements
					.map(({ term, required, aliases }) => `  ${required ? "required" : "nice    "} ${term} ${aliases.join(", ")}`)
					.join("\n")}`,
			);
		}

		const total = (key: "required" | "preferred" | "aliases") => POSTS.reduce((sum, post) => sum + post[key].length, 0);
		const shares = {
			required: tally.required / total("required"),
			preferred: tally.preferred / total("preferred"),
			aliases: tally.aliases / total("aliases"),
			titles: tally.titles / POSTS.length,
		};
		report(`job posts: ${JSON.stringify(shares)}; wrong other names: ${JSON.stringify(wrongAliases)}`);

		expect(shares.required).toBeGreaterThanOrEqual(TARGET.required);
		expect(shares.preferred).toBeGreaterThanOrEqual(TARGET.preferred);
		// A wrong other name would count a skill the candidate does not have: never acceptable.
		expect(wrongAliases).toEqual([]);
		expect(shares.titles).toBeGreaterThanOrEqual(TARGET.titles);
	});
});
