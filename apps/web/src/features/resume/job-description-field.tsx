import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useEffect, useId, useState } from "react";
import { Button } from "@headcv/ui/components/button";
import { Label } from "@headcv/ui/components/label";
import { Textarea } from "@headcv/ui/components/textarea";

type JobDescriptionFieldProps = {
	/** The saved job description; editing starts from it. */
	value: string;
	maxLength: number;
	isSaving?: boolean;
	onSave: (value: string) => void;
	/** The action's name, so each feature can say what saving does. */
	saveLabel: React.ReactNode;
};

/** A job post pasted by the user, saved once and reused by every feature that tailors a resume to it. */
export function JobDescriptionField({
	value,
	maxLength,
	isSaving = false,
	onSave,
	saveLabel,
}: JobDescriptionFieldProps) {
	const id = useId();
	const [draft, setDraft] = useState(value);

	useEffect(() => setDraft(value), [value]);

	const trimmed = draft.trim();
	const isChanged = trimmed !== value.trim();

	return (
		<div className="space-y-2">
			<Label htmlFor={id}>
				<Trans>Job description</Trans>
			</Label>
			<Textarea
				id={id}
				value={draft}
				maxLength={maxLength}
				onChange={(event) => setDraft(event.target.value)}
				placeholder={t`Paste the job post you are applying for`}
				className="max-h-64 min-h-28"
				dir="auto"
			/>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<span className="text-muted-foreground text-xs tabular-nums" aria-live="polite">
					{draft.length.toLocaleString()} / {maxLength.toLocaleString()}
				</span>
				<div className="flex flex-wrap gap-2">
					{value && (
						<Button variant="ghost" size="sm" disabled={isSaving} onClick={() => onSave("")}>
							<Trans>Remove</Trans>
						</Button>
					)}
					<Button size="sm" disabled={isSaving || !trimmed || !isChanged} onClick={() => onSave(trimmed)}>
						{saveLabel}
					</Button>
				</div>
			</div>
		</div>
	);
}
