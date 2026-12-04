import type { AtsIssue } from "@headcv/resume/ats";
import type { LeftSidebarSection } from "@/libs/resume/section";
import { plural, t } from "@lingui/core/macro";
import { Plural } from "@lingui/react/macro";
import { CheckCircleIcon, WarningIcon } from "@phosphor-icons/react";
import { cn } from "@headcv/utils/style";
import { EditWithAiButton } from "@/features/resume/builder/edit-actions";
import { useAtsHighlights } from "./ats-highlights";
import { getTargetSection } from "./ats-navigation";

/** Sections the score looks at. The others get no tick, because nothing was checked there. */
const CHECKED_SECTIONS = new Set<LeftSidebarSection>([
	"basics",
	"summary",
	"experience",
	"education",
	"projects",
	"volunteer",
	"skills",
]);

/** How many issues a content card has. Renders nothing outside the Review page. */
export function AtsSectionMarker({ section }: { section: LeftSidebarSection }) {
	const highlights = useAtsHighlights();
	if (!highlights) return null;

	const count = highlights.issues.filter(({ target }) => getTargetSection(target) === section).length;
	if (count === 0) {
		if (!CHECKED_SECTIONS.has(section)) return null;
		return <CheckCircleIcon weight="fill" className="size-4.5 shrink-0 text-success-dark" aria-label={t`No issues`} />;
	}

	return (
		<span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-danger/15 px-2 py-0.5 font-medium font-sans text-danger-dark text-xs rtl:font-arabic">
			<WarningIcon weight="fill" className="size-3.5" aria-hidden="true" />
			<Plural value={count} one="# issue" other="# issues" />
		</span>
	);
}

/** The issues of one entry, and how to mark it. */
export function useAtsEntryIssues(itemId: string) {
	const highlights = useAtsHighlights();
	const issues = highlights?.issues.filter(({ target }) => target.itemId === itemId) ?? [];
	const isSelected = issues.some(({ id }) => id === highlights?.selectedIssueId);

	return {
		issues,
		className: cn(
			issues.length > 0 && "border-s-4 border-s-danger",
			isSelected && "bg-danger/10 ring-2 ring-danger ring-inset",
		),
	};
}

/**
 * Opens the first issue of an entry in the score panel. While the entry is hovered or focused, "Edit with AI"
 * shows beside it for that same issue.
 */
export function AtsEntryMarker({ issues, title }: { issues: AtsIssue[]; title: string }) {
	const highlights = useAtsHighlights();
	const [first] = issues;
	if (!highlights || !first) return null;
	const { askAI } = highlights;

	return (
		<>
			{askAI && (
				<EditWithAiButton
					// The entry row is the `group`. Hidden until then, so the row stays quiet and the title keeps its room.
					className="my-auto me-1 hidden group-focus-within:inline-flex group-hover:inline-flex"
					aria-label={t`Edit with AI: ${title}`}
					onClick={() => askAI(first)}
				/>
			)}
			<button
				type="button"
				className="my-auto me-1 inline-flex h-8 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full bg-danger/15 px-2 font-semibold text-danger-dark text-xs transition-colors hover:bg-danger/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-lg:h-11"
				aria-label={plural(issues.length, { one: `Show # issue of ${title}`, other: `Show # issues of ${title}` })}
				onClick={() => {
					highlights.selectIssue(first.id);
					highlights.setView("preview");
				}}
			>
				<WarningIcon weight="fill" className="size-3.5" aria-hidden="true" />
				{issues.length}
			</button>
		</>
	);
}
