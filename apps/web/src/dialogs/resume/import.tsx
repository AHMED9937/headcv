import type { ResumeData } from "@headcv/schema/resume/data";
import type { DialogProps } from "../store";
import { t } from "@lingui/core/macro";
import { Plural, Trans } from "@lingui/react/macro";
import { ORPCError } from "@orpc/client";
import { FolderOpenIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@headcv/ui/components/button";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@headcv/ui/components/dialog";
import { Spinner } from "@headcv/ui/components/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@headcv/ui/components/tabs";
import { Textarea } from "@headcv/ui/components/textarea";
import { cn } from "@headcv/utils/style";
import { useSubscription } from "@/features/billing/use-subscription";
import { getOrpcErrorMessage } from "@/libs/error-message";
import { client, orpc } from "@/libs/orpc/client";
import { useDialogStore } from "../store";
import { getImportFileKind, IMPORT_ACCEPT, IMPORT_EXTENSIONS, MAX_IMPORT_FILE_BYTES } from "./import-file";

// The server reads pasted text between these lengths; the button stays off until the text is long enough.
const MIN_TEXT_LENGTH = 50;
const MAX_TEXT_LENGTH = 30_000;

function fileToBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		// Drop the data URL prefix, e.g. "data:application/pdf;base64,".
		reader.onload = () => resolve((reader.result as string).split(",")[1]);
		reader.onerror = reject;
		reader.readAsDataURL(file);
	});
}

async function readFile(file: File): Promise<ResumeData> {
	const kind = getImportFileKind(file);
	if (!kind) throw new Error(t`Choose a PDF, Word or image file (.pdf, .docx, .png, .jpeg, .jpg).`);
	if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error(t`File is too large. Maximum size is 10MB.`);

	const input = { name: file.name, data: await fileToBase64(file) };
	if (kind.kind === "pdf") return client.ai.parsePdf({ file: input });
	if (kind.kind === "docx") return client.ai.parseDocx({ file: input, mediaType: kind.mediaType });
	return client.ai.parseImage({ file: input, mediaType: kind.mediaType });
}

const tabClassName =
	// The base line style draws an underline and clears the fill; the agreed design is a tinted, outlined pill instead.
	"h-11 flex-1 rounded-xl border-border px-4 font-medium text-foreground after:hidden sm:flex-none sm:px-8 data-active:border-primary! data-active:bg-primary/10! data-active:text-primary";

export function ImportResumeDialog(_: DialogProps<"resume.import">) {
	const navigate = useNavigate();
	const { openDialog, closeDialog } = useDialogStore();
	const { sub } = useSubscription();
	const inputRef = useRef<HTMLInputElement>(null);
	const [text, setText] = useState("");
	const [isDragging, setIsDragging] = useState(false);
	const [isImporting, setIsImporting] = useState(false);

	const { mutateAsync: importResume } = useMutation(orpc.resume.import.mutationOptions());
	const { data: aiProviders, isLoading: isLoadingAiProviders } = useQuery(orpc.aiProviders.list.queryOptions());
	const hasAIProvider = aiProviders?.some((provider) => provider.enabled && provider.testStatus === "success") ?? false;

	// -1 is unlimited (Pro); the free plan shows what is left of its one import.
	const importsLeft = sub?.usage.importsLeft;
	const isLimited = importsLeft !== undefined && importsLeft !== -1;
	const isBlocked = importsLeft === 0;
	const isDisabled = isBlocked || isImporting;

	const runImport = async (read: () => Promise<ResumeData>) => {
		if (isDisabled) return;
		setIsImporting(true);
		const toastId = toast.loading(t`Importing your resume...`);

		try {
			if (isLoadingAiProviders) throw new Error(t`Loading AI providers. Please try again in a moment.`);
			if (!hasAIProvider)
				throw new Error(t`This feature requires a tested AI provider. Please add one in the settings.`);

			const id = await importResume({ data: await read() });
			toast.success(t`Your resume has been imported successfully.`, { id: toastId });
			closeDialog();
			void navigate({ to: "/builder/$resumeId", params: { resumeId: id } });
		} catch (error: unknown) {
			// The upgrade prompt opens on its own for plan limits, so there is nothing more to say here.
			if (error instanceof ORPCError && error.code === "UPGRADE_REQUIRED") {
				toast.dismiss(toastId);
				return;
			}
			toast.error(
				getOrpcErrorMessage(error, {
					byCode: {
						BAD_REQUEST: t({
							comment: "Error shown when AI parsing returns invalid resume structure during import",
							message: "The imported file could not be parsed into a valid resume.",
						}),
						BAD_GATEWAY: t({
							comment: "Error shown when AI provider is unreachable during PDF/DOCX resume import",
							message: "Could not reach the AI provider. Please try again.",
						}),
						SERVICE_UNAVAILABLE: t({
							comment: "Error shown when every AI model is too busy to answer (resume import, ATS Score check)",
							message: "The AI is very busy right now. Please try again in a minute.",
						}),
					},
					fallback: t({
						comment: "Fallback toast when importing a resume fails for an unknown reason",
						message: "An unknown error occurred while importing your resume.",
					}),
				}),
				{ id: toastId },
			);
		} finally {
			setIsImporting(false);
		}
	};

	const importFile = (file: File | undefined) => {
		if (file) void runImport(() => readFile(file));
	};

	const textLength = text.trim().length;

	return (
		<DialogContent className="sm:max-w-xl">
			<DialogHeader>
				<DialogTitle className="font-display text-2xl">
					<Trans>Import an existing resume</Trans>
				</DialogTitle>
				<DialogDescription className="sr-only">
					<Trans>Import a PDF, Word or image file of your resume, or paste its text.</Trans>
				</DialogDescription>
			</DialogHeader>

			<Tabs defaultValue="file" className="gap-4">
				<TabsList variant="line" className="h-auto w-full gap-3 p-0 sm:w-fit">
					<TabsTrigger value="file" className={tabClassName}>
						<Trans>Resume File</Trans>
					</TabsTrigger>
					<TabsTrigger value="text" className={tabClassName}>
						<Trans>Paste Text</Trans>
					</TabsTrigger>
				</TabsList>

				{isLimited && (
					<p
						className={cn(
							"rounded-xl border px-4 py-3 text-sm",
							isBlocked
								? "border-destructive/20 bg-destructive/5 text-destructive"
								: "border-primary/15 bg-primary/5 text-foreground",
						)}
					>
						<span className="font-semibold">
							<Plural
								value={importsLeft}
								one="# import left on the free plan."
								other="# imports left on the free plan."
							/>
						</span>{" "}
						<button
							type="button"
							className="font-semibold underline underline-offset-4"
							onClick={() => openDialog("billing.upgrade", { reason: "import-limit" })}
						>
							<Trans>Upgrade for unlimited imports</Trans>
						</button>
					</p>
				)}

				<TabsContent value="file">
					{/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target only; the button inside is the accessible way in */}
					<div
						data-dragging={isDragging || undefined}
						aria-disabled={isDisabled || undefined}
						className="flex min-h-56 flex-col items-center justify-center gap-4 rounded-2xl border-2 border-border border-dashed px-6 py-8 text-center transition-colors aria-disabled:opacity-60 data-dragging:border-primary data-dragging:bg-primary/5"
						onDragOver={(event) => {
							event.preventDefault();
							if (!isDisabled) setIsDragging(true);
						}}
						onDragLeave={() => setIsDragging(false)}
						onDrop={(event) => {
							event.preventDefault();
							setIsDragging(false);
							importFile(event.dataTransfer.files[0]);
						}}
					>
						{isImporting ? (
							<p className="flex items-center gap-2 text-muted-foreground" aria-live="polite">
								<Spinner />
								<Trans>Reading your resume…</Trans>
							</p>
						) : (
							<>
								<p className="text-muted-foreground">
									<Trans>Choose a file or drag and drop it here</Trans>
								</p>
								<Button
									size="lg"
									className="h-12 gap-2 px-8"
									disabled={isDisabled}
									onClick={() => inputRef.current?.click()}
								>
									<FolderOpenIcon weight="fill" className="size-5" />
									<Trans>Select Resume</Trans>
								</Button>
								<p className="text-muted-foreground text-sm" dir="ltr">
									{IMPORT_EXTENSIONS.join(", ")}
								</p>
							</>
						)}
						<input
							ref={inputRef}
							type="file"
							className="hidden"
							accept={IMPORT_ACCEPT}
							aria-label={t`Select Resume`}
							onChange={(event) => {
								importFile(event.target.files?.[0]);
								event.target.value = "";
							}}
						/>
					</div>
				</TabsContent>

				<TabsContent value="text" className="space-y-3">
					<Textarea
						value={text}
						onChange={(event) => setText(event.target.value)}
						maxLength={MAX_TEXT_LENGTH}
						disabled={isDisabled}
						aria-label={t`Resume text`}
						placeholder={t`Paste the full text of your resume here`}
						className="min-h-56 resize-y"
					/>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<p className="text-muted-foreground text-xs">
							{textLength < MIN_TEXT_LENGTH ? (
								<Trans>Paste at least {MIN_TEXT_LENGTH} characters.</Trans>
							) : (
								<span dir="ltr">
									{textLength} / {MAX_TEXT_LENGTH}
								</span>
							)}
						</p>
						<Button
							size="lg"
							className="h-12 px-8"
							disabled={isDisabled || textLength < MIN_TEXT_LENGTH}
							onClick={() => void runImport(() => client.ai.parseText({ text }))}
						>
							{isImporting ? <Spinner /> : null}
							{isImporting ? t`Importing…` : t`Import`}
						</Button>
					</div>
				</TabsContent>
			</Tabs>
		</DialogContent>
	);
}
