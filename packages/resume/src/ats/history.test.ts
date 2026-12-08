import type { AtsEntry } from "./lines";
import { describe, expect, it } from "vitest";
import { countMonths, getSpan, isNewestFirst, monthOf, toMonth } from "./history";

const month = (year: number, index: number) => year * 12 + index;
const NOW = monthOf(new Date(Date.UTC(2026, 11, 1)));
const job = (item: Record<string, unknown>) =>
	({
		section: "experience",
		target: { section: "experience", itemId: "job" },
		item: { id: "job", ...item },
	}) as unknown as AtsEntry;

describe("toMonth", () => {
	it.each([
		["2024-07", month(2024, 6)],
		["2024-7", month(2024, 6)],
		["2024", month(2024, 0)],
		["2024-13", month(2024, 11)],
		[" 2019-01 ", month(2019, 0)],
	])("reads %j", (value, expected) => {
		expect(toMonth(value)).toBe(expected);
	});

	it.each([undefined, "", "Present", "Jan 2020"])("has no month for %j", (value) => {
		expect(toMonth(value)).toBeNull();
	});
});

describe("getSpan", () => {
	it("runs from the start to the end", () => {
		expect(getSpan(job({ startDate: "2020-01", endDate: "2022-06" }), NOW)).toEqual({
			start: month(2020, 0),
			end: month(2022, 5),
		});
	});

	it("runs until now for a job still held", () => {
		expect(getSpan(job({ startDate: "2023-03", endDate: "" }), NOW)).toEqual({ start: month(2023, 2), end: NOW });
	});

	it("covers every role in the job", () => {
		const roles = [
			{ id: "a", startDate: "2018-01", endDate: "2019-12" },
			{ id: "b", startDate: "2020-01", endDate: "2021-06" },
		];
		expect(getSpan(job({ roles }), NOW)).toEqual({ start: month(2018, 0), end: month(2021, 5) });
	});

	it.each([{}, { period: "2019 - Present" }, { endDate: "2020-01" }])("is unknown without a start date: %j", (item) => {
		expect(getSpan(job(item), NOW)).toBeNull();
	});
});

describe("isNewestFirst", () => {
	const span = (start: number, end: number) => ({ start: month(start, 0), end: month(end, 0) });

	it("accepts the most recent job first, and equal ones in any order", () => {
		expect(isNewestFirst([span(2022, 2026), span(2019, 2022), span(2019, 2022)])).toBe(true);
		expect(isNewestFirst([])).toBe(true);
	});

	it("notices an older job above a newer one", () => {
		expect(isNewestFirst([span(2019, 2022), span(2022, 2026)])).toBe(false);
	});

	it("puts the later start first when two jobs end together", () => {
		expect(isNewestFirst([span(2020, 2026), span(2023, 2026)])).toBe(false);
	});
});

describe("countMonths", () => {
	it("counts overlapping jobs once and leaves gaps out", () => {
		const spans = [
			{ start: month(2020, 0), end: month(2021, 0) },
			{ start: month(2020, 6), end: month(2021, 6) },
			{ start: month(2023, 0), end: month(2023, 6) },
		];
		expect(countMonths(spans)).toBe(18 + 6);
	});

	it("is zero without jobs", () => {
		expect(countMonths([])).toBe(0);
	});
});
