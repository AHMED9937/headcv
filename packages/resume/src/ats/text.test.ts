import { describe, expect, it } from "vitest";
import {
	countWords,
	findFiller,
	findPlaceholder,
	hashText,
	hasMeasurableResult,
	hasWeakOpener,
	includesTerm,
	isLabelLine,
	matchTerm,
} from "./text";

describe("hasMeasurableResult", () => {
	it.each([
		"Cut checkout errors 32% by rewriting validation for 4 payment flows",
		"Led 6 engineers to ship a billing system serving 40,000 users",
		"Reduced manual release steps to zero by implementing a pipeline",
		"Shipped 5 integrated subsystems across a 6-module codebase",
		"Doubled weekly signups within one quarter",
		"Saved $2M a year by renegotiating contracts",
		"Grew the community to 2000 members",
		"Cut page load by 300ms in 2022",
		"Improved throughput 10x",
		"خفض التكاليف بنسبة ٢٠٪ وإدارة فريق من ٨ مهندسين",
		"زيادة المبيعات بنسبة 35%",
	])("counts a real result: %s", (text) => {
		expect(hasMeasurableResult(text)).toBe(true);
	});

	it.each([
		"Responsible for managing the team",
		"Helped with customer support in 2021",
		"Joined in March 2022 as a contractor",
		"Maintained the platform (2019 – 2021)",
		"Won the faculty award, 2020.",
		"Translated zero-spec ambiguity into concrete design blueprints",
		"Built a site with HTML5, ES6 and S3 for a B2B client",
		"Programmed gameplay in Unreal Engine 5 for PC",
		"Wrote services in Python 3.11 and Node 20.",
		"Prepared the company for ISO 27001, SOC 2 and audits",
		"Provided 24/7 support for 3D assets",
		"قيادة تطوير المنصة",
	])("does not mistake a year, version or product for a result: %s", (text) => {
		expect(hasMeasurableResult(text)).toBe(false);
	});
});

describe("hasWeakOpener", () => {
	it.each([
		"Responsible for a team",
		"• worked on reports",
		"Helped build the app",
		"I led a team",
		"Was promoted",
	])("flags %s", (text) => {
		expect(hasWeakOpener(text)).toBe(true);
	});

	it.each([
		"Led a team",
		"Wasted no time",
		"Improved the app",
		"Worked-out schedules",
		"Iñaki's team lead",
		"مسؤول عن الفريق",
	])("accepts %s", (text) => {
		expect(hasWeakOpener(text)).toBe(false);
	});
});

describe("findPlaceholder", () => {
	it.each([
		["{Company Name}", "{Company Name}"],
		["Grew revenue by [number] percent", "[number]"],
		["Ad nostrud adipisicing ea", "adipisicing"],
		["Cut costs by XX%", "XX%"],
	])("finds leftover template text in %s", (text, expected) => {
		expect(findPlaceholder(text)).toBe(expected);
	});

	it.each(["Cited in three papers [1]", "Returned {} from the API", "Grew revenue 12%"])("ignores %s", (text) => {
		expect(findPlaceholder(text)).toBeNull();
	});
});

describe("includesTerm", () => {
	it.each([
		["Built services in C++ and Go", "C++"],
		["Wrote C# tooling", "C#"],
		["Moved to .NET", ".NET"],
		["Designed REST APIs", "REST API"],
		["Ran  project   management", "Project Management"],
		["أدرت إدارة المشاريع بنجاح", "إدارة المشاريع"],
	])("finds %s / %s", (text, term) => {
		expect(includesTerm(text, term)).toBe(true);
	});

	it.each([
		["Used JavaScript daily", "Java"],
		["Wrote C++ code", "C"],
		["Wrote C# code", "C"],
		["Ergonomics", "Go"],
		["anything", ""],
	])("does not find %s / %s", (text, term) => {
		expect(includesTerm(text, term)).toBe(false);
	});

	it("treats special characters in a term as plain text", () => {
		expect(() => includesTerm("a(b", "(b[")).not.toThrow();
	});
});

describe("matchTerm", () => {
	it("gives the term as the text writes it, without a plural ending", () => {
		expect(matchTerm("Experience with PostgreSQL and REST APIs", "postgresql")).toBe("PostgreSQL");
		expect(matchTerm("Experience with PostgreSQL and REST APIs", "rest   api")).toBe("REST API");
		expect(matchTerm("خبرة في إدارة المشاريع", "إدارة المشاريع")).toBe("إدارة المشاريع");
	});

	it("gives nothing for a term the text does not contain", () => {
		expect(matchTerm("Used JavaScript daily", "Java")).toBeNull();
		expect(matchTerm("anything", "  ")).toBeNull();
	});
});

describe("small helpers", () => {
	it("finds filler phrases in English only", () => {
		expect(findFiller("A hard-working team player")).toBe("hard-working");
		expect(findFiller("عضو فريق مجتهد")).toBeNull();
	});

	it("counts words, except in scripts without spaces", () => {
		expect(countWords("  one  two ")).toBe(2);
		expect(countWords("إدارة فريق كبير")).toBe(3);
		expect(countWords("プロジェクトを管理しました")).toBeNull();
		expect(countWords(" ")).toBe(0);
	});

	it("recognizes lines that only list tools or links", () => {
		expect(isLabelLine("Technologies: React, Node")).toBe(true);
		expect(isLabelLine("https://example.com/app")).toBe(true);
		expect(isLabelLine("Toolsmith for the platform team")).toBe(false);
	});

	it("fingerprints words, not spacing", () => {
		expect(hashText("Led  a\nteam ")).toBe(hashText("Led a team"));
		expect(hashText("Led a team")).not.toBe(hashText("Led a teams"));
	});
});
