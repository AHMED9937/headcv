import type { AtsEntry } from "./lines";
import { isCurrentEntry } from "./lines";

/** When an entry ran, in months since year 0. `end` is "now" for a job still held. */
export type Span = { start: number; end: number };

/** Months since year 0 for "YYYY-MM" or "YYYY", or null when there is no date to read. */
export function toMonth(value: string | undefined): number | null {
	const match = value?.trim().match(/^(\d{4})(?:-(\d{1,2}))?/);
	if (!match) return null;
	const month = match[2] ? Math.min(Math.max(Number(match[2]) - 1, 0), 11) : 0;
	return Number(match[1]) * 12 + month;
}

export const monthOf = (date: Date) => date.getUTCFullYear() * 12 + date.getUTCMonth();

type Dated = { startDate?: string; endDate?: string; period?: string };

/** When an entry ran, from its own dates and its roles'. Null without a start date (older free-text periods). */
export function getSpan({ item }: AtsEntry, now: number): Span | null {
	const parts = [item, ...("roles" in item ? (item.roles ?? []) : [])] as Dated[];
	const starts = parts.map(({ startDate }) => toMonth(startDate)).filter((month): month is number => month !== null);
	if (starts.length === 0) return null;
	const start = Math.min(...starts);
	if (parts.some(isCurrentEntry)) return { start, end: now };
	const ends = parts.map(({ endDate }) => toMonth(endDate)).filter((month): month is number => month !== null);
	return { start, end: Math.max(start, ...ends) };
}

/** Most recent first: the latest end, then the latest start. */
export const byRecency = (left: Span, right: Span) => right.end - left.end || right.start - left.start;

/** Whether dated entries, in the order they are shown, run from the most recent to the oldest. */
export const isNewestFirst = (spans: Span[]) =>
	spans.every((span, index) => index === 0 || byRecency(spans[index - 1] as Span, span) <= 0);

/** Months of experience, counting overlapping jobs once. */
export function countMonths(spans: Span[]): number {
	let total = 0;
	let reached = Number.NEGATIVE_INFINITY;
	for (const { start, end } of [...spans].sort((left, right) => left.start - right.start)) {
		const from = Math.max(start, reached);
		if (end > from) total += end - from;
		reached = Math.max(reached, end);
	}
	return total;
}
