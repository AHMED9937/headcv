import { Trans } from "@lingui/react/macro";
import { CheckCircleIcon, CrownSimpleIcon, SparkleIcon, WarningIcon } from "@phosphor-icons/react";
import { Badge } from "@headcv/ui/components/badge";
import { Button } from "@headcv/ui/components/button";
import { useDialogStore } from "@/dialogs/store";
import { getCategoryLabel } from "./ats-labels";
import { AtsMeter, AtsRing, AtsScrollArea } from "./ats-score";

/** Made-up numbers for the picture behind the offer. They are never presented as the user's own score. */
const EXAMPLE = { overall: 64, structure: 78, measurable: 52, keywords: 60 } as const;

export function AtsUpsell() {
	const openDialog = useDialogStore((state) => state.openDialog);

	return (
		<AtsScrollArea>
			<section
				className="overflow-hidden rounded-2xl border border-primary/15 bg-background shadow-sm"
				aria-labelledby="ats-upsell-title"
			>
				<div className="relative border-b bg-primary/5 p-5 sm:p-6">
					<Badge variant="secondary" className="absolute end-4 top-4">
						<Trans>Example</Trans>
					</Badge>
					{/* Decoration only: the offer below says everything in words. */}
					<div aria-hidden="true" className="select-none space-y-4 opacity-80">
						<div className="flex @md:flex-row flex-col items-center @md:gap-6 gap-4">
							<AtsRing score={EXAMPLE.overall} />
							<div className="w-full flex-1 space-y-3 @md:pe-16">
								{(["structure", "measurable", "keywords"] as const).map((category) => (
									<div key={category} className="space-y-1">
										<p className="font-medium text-xs">{getCategoryLabel(category)}</p>
										<AtsMeter score={EXAMPLE[category]} />
									</div>
								))}
							</div>
						</div>
						<div className="@md:block hidden space-y-2 blur-[3px]">
							{["w-3/4", "w-2/3", "w-4/5"].map((width) => (
								<div key={width} className="flex items-center gap-3 rounded-xl border bg-background p-3">
									<WarningIcon weight="fill" className="size-4 shrink-0 text-warning" />
									<div className={`h-2.5 rounded-full bg-muted-foreground/30 ${width}`} />
								</div>
							))}
						</div>
					</div>
				</div>

				<div className="space-y-5 p-5 sm:p-8">
					<div className="space-y-2">
						<p className="inline-flex items-center gap-1.5 font-semibold text-primary text-xs">
							<CrownSimpleIcon weight="fill" className="size-4 text-accent-strong" aria-hidden="true" />
							HeadCV Pro
						</p>
						<h2
							id="ats-upsell-title"
							className="font-display font-semibold @md:text-3xl text-2xl text-foreground rtl:font-arabic"
						>
							<Trans>Unlock your HeadCV ATS Score</Trans>
						</h2>
						<p className="text-muted-foreground">
							<Trans>See what is holding your resume back, and fix it without leaving the page.</Trans>
						</p>
					</div>

					<ul className="grid @lg:grid-cols-2 gap-3 text-sm">
						<Benefit>
							<Trans>One overall score, with resume structure, measurable results and keyword usage</Trans>
						</Benefit>
						<Benefit>
							<Trans>Every issue highlighted in your content, with the points it costs you</Trans>
						</Benefit>
						<Benefit>
							<Trans>AI rewrites that keep your facts and never invent numbers</Trans>
						</Benefit>
						<Benefit>
							<Trans>Keyword matching against the job description you are applying for</Trans>
						</Benefit>
					</ul>

					<Button
						size="lg"
						className="min-h-11 @md:w-auto w-full gap-2 whitespace-normal font-semibold"
						onClick={() => openDialog("billing.upgrade", { reason: "ats-score" })}
					>
						<SparkleIcon weight="fill" className="size-4 text-accent" aria-hidden="true" />
						<Trans>Unlock my ATS Score</Trans>
					</Button>
				</div>
			</section>
		</AtsScrollArea>
	);
}

function Benefit({ children }: { children: React.ReactNode }) {
	return (
		<li className="flex items-start gap-2.5">
			<CheckCircleIcon weight="fill" className="mt-0.5 size-4.5 shrink-0 text-success-dark" aria-hidden="true" />
			<span>{children}</span>
		</li>
	);
}
