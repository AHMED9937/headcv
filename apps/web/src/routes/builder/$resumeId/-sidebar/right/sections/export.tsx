import { Trans } from "@lingui/react/macro";
import { useResume } from "@/features/resume/builder/draft";
import { DownloadPdfButton } from "@/features/resume/export/download-pdf";
import { SectionBase } from "../shared/section-base";

export function ExportSectionBuilder() {
	const resume = useResume();

	if (!resume) return null;

	return (
		<SectionBase type="export" className="space-y-4">
			<p className="text-muted-foreground text-sm leading-relaxed">
				<Trans>
					Download a copy of your resume in PDF format. Use this file for printing or to easily share your resume with
					recruiters.
				</Trans>
			</p>
			<DownloadPdfButton resume={resume} className="h-14 w-full text-base" />
		</SectionBase>
	);
}
