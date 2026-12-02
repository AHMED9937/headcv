import { Trans } from "@lingui/react/macro";
import { ArrowClockwiseIcon, GaugeIcon } from "@phosphor-icons/react";
import { lazy, Suspense } from "react";
import { Button } from "@headcv/ui/components/button";
import { Skeleton } from "@headcv/ui/components/skeleton";
import { useAts } from "./ats-context";
import { AtsScrollArea } from "./ats-score";
import { AtsUpsell } from "./ats-upsell";

/** The phone pane switch's name for the score. */
export const atsScoreTab = { label: <Trans>ATS Score</Trans>, icon: GaugeIcon };

const AtsReportView = lazy(() => import("./ats-report").then((module) => ({ default: module.AtsReportView })));

/** The right side of the Review page: the score for Pro, the reason to upgrade for everyone else. */
export function AtsPanel() {
	const { access, report, retry } = useAts();

	if (access === "locked") return <AtsUpsell />;
	if (access === "error") return <AtsError onRetry={retry} />;
	if (!report) return <AtsSkeleton />;

	return (
		<Suspense fallback={<AtsSkeleton />}>
			<AtsReportView report={report} />
		</Suspense>
	);
}

function AtsSkeleton() {
	return (
		<AtsScrollArea>
			<div role="status" className="space-y-4">
				<span className="sr-only">
					<Trans>Calculating your HeadCV ATS Score…</Trans>
				</span>
				<Skeleton className="h-64 w-full rounded-2xl" />
				<Skeleton className="h-16 w-full rounded-2xl" />
				<Skeleton className="h-16 w-full rounded-2xl" />
			</div>
		</AtsScrollArea>
	);
}

function AtsError({ onRetry }: { onRetry: () => void }) {
	return (
		<AtsScrollArea>
			<div role="alert" className="space-y-3 rounded-2xl border bg-background p-6 text-center">
				<p className="text-sm">
					<Trans>Your HeadCV ATS Score could not be loaded.</Trans>
				</p>
				<Button variant="outline" onClick={onRetry}>
					<ArrowClockwiseIcon aria-hidden="true" />
					<Trans>Try again</Trans>
				</Button>
			</div>
		</AtsScrollArea>
	);
}
