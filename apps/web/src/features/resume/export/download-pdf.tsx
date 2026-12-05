import type { ResumeData } from "@headcv/schema/resume/data";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { CircleNotchIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { Button } from "@headcv/ui/components/button";
import { downloadWithAnchor, generateFilename } from "@headcv/utils/file";
import { cn } from "@headcv/utils/style";
import { createResumePdfBlob } from "./pdf-document";

type DownloadableResume = { name: string; data: ResumeData };

/** Generates the resume's PDF and saves it, with the same progress and error messages wherever it is offered. */
export function useResumePdfDownload() {
	const [isDownloading, setIsDownloading] = useState(false);

	const download = useCallback(async (resume: DownloadableResume | null | undefined) => {
		if (!resume) return;
		const toastId = toast.loading(t`Please wait while your PDF is being generated...`);
		setIsDownloading(true);

		try {
			const blob = await createResumePdfBlob(resume.data);
			downloadWithAnchor(blob, generateFilename(resume.name, "pdf"));
		} catch {
			toast.error(t`There was a problem while generating the PDF, please try again.`);
		} finally {
			setIsDownloading(false);
			toast.dismiss(toastId);
		}
	}, []);

	return { download, isDownloading };
}

type DownloadPdfButtonProps = { resume: DownloadableResume | null | undefined; className?: string };

/** The resume's one Download button: PDF only, a 44px touch target, and its label at every width. */
export function DownloadPdfButton({ resume, className }: DownloadPdfButtonProps) {
	const { download, isDownloading } = useResumePdfDownload();

	return (
		<Button
			disabled={!resume || isDownloading}
			onClick={() => void download(resume)}
			aria-label={t`Download PDF`}
			className={cn("h-11 shrink-0 gap-2.5 rounded-xl px-4 font-semibold shadow-sm sm:pe-2", className)}
		>
			<Trans comment="Button that saves the resume as a PDF file">Download</Trans>
			<span
				aria-hidden="true"
				// On phones the label carries the button, so the resume name beside it keeps its room.
				className="hidden size-7 items-center justify-center rounded-lg border border-primary-foreground/35 bg-primary-foreground/10 sm:flex"
			>
				{isDownloading ? (
					<CircleNotchIcon className="size-4 animate-spin" />
				) : (
					<DownloadSimpleIcon className="size-4" />
				)}
			</span>
		</Button>
	);
}
