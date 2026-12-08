import { Trans } from "@lingui/react/macro";
import { CrownSimpleIcon } from "@phosphor-icons/react";
import { cn } from "@headcv/utils/style";

/** Marks an action as Pro-only, for screen readers too. */
export function ProCrown({ className }: { className?: string }) {
	return (
		<>
			<CrownSimpleIcon weight="fill" aria-hidden="true" className={cn("size-3.5 shrink-0 text-primary", className)} />
			<span className="sr-only">
				<Trans>Pro feature</Trans>
			</span>
		</>
	);
}
