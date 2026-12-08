import { t } from "@lingui/core/macro";
import { CircleNotchIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { BrandIcon } from "@headcv/ui/components/brand-icon";
import { Button } from "@headcv/ui/components/button";
import { LoadingScreen } from "@/components/layout/loading-screen";
import { useResumePdfDownload } from "@/features/resume/export/download-pdf";
import { orpc } from "@/libs/orpc/client";
import { PdfViewer } from "./pdf-viewer";

const publicResumeRoute = getRouteApi("/$username/$slug");

export function PublicResumeRoute() {
	const { username, slug } = publicResumeRoute.useParams();

	const { data: resume } = useQuery(orpc.resume.getBySlug.queryOptions({ input: { username, slug } }));
	const { download, isDownloading: isPrinting } = useResumePdfDownload();
	const onDownloadPDF = () => {
		if (resume) void download({ name: resume.name || resume.data.basics.name || resume.slug, data: resume.data });
	};

	if (!resume) return <LoadingScreen />;

	return (
		<>
			<div className="mx-auto flex w-full flex-col items-center gap-6 px-4 py-6 print:m-0 print:block print:max-w-full print:p-0">
				<div className="w-full max-w-5xl bg-white print:max-w-full">
					<PdfViewer data={resume.data} className="block w-full" />
				</div>

				<footer className="flex justify-center print:hidden">
					<BrandIcon className="size-10 opacity-60" />
				</footer>
			</div>

			<Button
				size="icon-lg"
				variant="outline"
				disabled={isPrinting}
				onClick={onDownloadPDF}
				aria-label={t`Download PDF`}
				title={t`Download PDF`}
				className="fixed right-6 bottom-6 z-50 rounded-full bg-background/95 opacity-70 shadow-lg backdrop-blur transition-opacity hover:opacity-100 print:hidden"
			>
				{isPrinting ? <CircleNotchIcon className="size-5 animate-spin" /> : <DownloadSimpleIcon className="size-5" />}
			</Button>
		</>
	);
}
