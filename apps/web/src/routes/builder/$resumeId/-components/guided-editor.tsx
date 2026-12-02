import type { ReactNode } from "react";
import type { DesignWorkspaceSection } from "@/libs/resume/section";
import type { BuilderSearch } from "./workspace-search";
import { Trans } from "@lingui/react/macro";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@headcv/ui/components/button";
import { ScrollArea } from "@headcv/ui/components/scroll-area";
import { useDialogStore } from "@/dialogs/store";
import { BuilderStepActions } from "@/features/builder/step-actions";
import { getStepSectionId, useBuilderStep } from "@/features/builder/use-builder-step";
import { useAiAssistant } from "@/features/resume/builder/ai-assistant";
import { AiFabClearance } from "@/features/resume/builder/ai-fab-clearance";
import { BuilderSidebarLeft } from "../-sidebar/left";
import { AiReviewSectionBuilder } from "../-sidebar/left/sections/ai-review";
import { ExportSectionBuilder } from "../-sidebar/right/sections/export";
import { useSectionStore } from "../-store/section";
import { ContentWorkspacePanel } from "./content-workspace";
import { DesignWorkspacePanel } from "./design-workspace";
import { InlineSectionEditor } from "./inline-section-editor";
import { DEFAULT_CONTENT_SECTION, DEFAULT_DESIGN_SECTION } from "./workspace-search";

export function GuidedEditor() {
	const { currentStep } = useBuilderStep();
	const { section } = useSearch({ from: "/builder/$resumeId" });
	const navigate = useNavigate({ from: "/builder/$resumeId" });
	const { hasReviewableChanges } = useAiAssistant();
	const sectionId = getStepSectionId(currentStep);
	const showingInlineEditor = useDialogStore(
		(state) =>
			state.presentation === "inline" &&
			/^resume\.sections\.[^.]+\.(create|update)$/.test(state.activeDialog?.type ?? ""),
	);

	// Review edits the whole resume in place, next to the ATS score, like the Review tab.
	// Its step buttons sit below both panes (see the guided shell), so phones reach them from either pane.
	if (currentStep === "review") {
		return (
			<ContentWorkspacePanel
				section={section ?? DEFAULT_CONTENT_SECTION}
				onSectionChange={(next) => {
					void navigate({ search: (previous: BuilderSearch) => ({ ...previous, section: next }) });
				}}
			/>
		);
	}

	if (showingInlineEditor) {
		return (
			<GuidedScrollPanel>
				<InlineSectionEditor />
			</GuidedScrollPanel>
		);
	}
	// The AI banner's Review button targets `section=ai-review`; the step-based flow shows it in place of the step.
	if (section === "ai-review" && hasReviewableChanges) return <GuidedAiReview />;
	if (sectionId) return <BuilderSidebarLeft guided />;

	return (
		<div className="flex h-full min-h-0 flex-col bg-background">
			{currentStep === "design" ? (
				<GuidedDesign />
			) : (
				<ScrollArea className="min-h-0 flex-1">
					<div className="space-y-4 p-4">
						{currentStep === "export" && <ExportSectionBuilder />}
						<AiFabClearance />
					</div>
				</ScrollArea>
			)}
			<BuilderStepActions />
		</div>
	);
}

/**
 * The guided pane has a fixed height, so content taller than it must scroll here rather than be clipped.
 * base-ui's ScrollArea root doesn't clip on its own; `min-h-0` lets it shrink to the pane and scroll.
 */
function GuidedScrollPanel({ children }: { children: ReactNode }) {
	return (
		<div className="flex h-full min-h-0 flex-col bg-background">
			<ScrollArea className="min-h-0 flex-1">
				<div className="space-y-4 p-4">
					{children}
					<AiFabClearance />
				</div>
			</ScrollArea>
		</div>
	);
}

function GuidedDesign() {
	const [designSection, setDesignSection] = useState<DesignWorkspaceSection>(DEFAULT_DESIGN_SECTION);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<DesignWorkspacePanel section={designSection} onSectionChange={setDesignSection} />
		</div>
	);
}

function GuidedAiReview() {
	const navigate = useNavigate({ from: "/builder/$resumeId" });
	const expandLeftSection = useSectionStore((state) => state.expandLeftSection);

	useEffect(() => {
		expandLeftSection("ai-review");
	}, [expandLeftSection]);

	return (
		<GuidedScrollPanel>
			<Button
				variant="ghost"
				size="sm"
				onClick={() => {
					void navigate({
						search: (previous: BuilderSearch) => ({ ...previous, section: undefined, reviewSection: undefined }),
					});
				}}
			>
				<ArrowLeftIcon aria-hidden="true" />
				<Trans>Back to step</Trans>
			</Button>
			<AiReviewSectionBuilder />
		</GuidedScrollPanel>
	);
}
