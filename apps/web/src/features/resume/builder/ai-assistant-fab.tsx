import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ChatCircleDotsIcon, CrownSimpleIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@headcv/ui/components/button";
import { useDirection } from "@headcv/ui/components/direction";
import { cn } from "@headcv/utils/style";
import { useAiAssistant } from "./ai-assistant";

const POSITION_KEY = "ai-assistant-fab-position";
const DRAG_THRESHOLD = 8;

type Point = { x: number; y: number };

function loadSavedPosition(storageKey: string): Point {
	if (typeof window === "undefined") return { x: 0, y: 0 };
	try {
		const raw = localStorage.getItem(storageKey);
		if (raw) return JSON.parse(raw) as Point;
	} catch {
		// Storage may be disabled or contain invalid data.
	}
	return { x: 0, y: 0 };
}

export function AiAssistantFab() {
	const { hasReviewableChanges, open, openThreads, aiLocked } = useAiAssistant();
	// The offset is measured from the corner the button starts in, which differs per direction.
	const storageKey = `${POSITION_KEY}-${useDirection()}`;
	const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
	const [isLoaded, setIsLoaded] = useState(false);
	const [isDragging, setIsDragging] = useState(false);
	const isDraggingRef = useRef(false);
	const didDrag = useRef(false);
	const start = useRef({ clientX: 0, clientY: 0, offsetX: 0, offsetY: 0 });

	useEffect(() => {
		setOffset(loadSavedPosition(storageKey));
		setIsLoaded(true);
	}, [storageKey]);

	useEffect(() => {
		if (!isLoaded) return;
		try {
			localStorage.setItem(storageKey, JSON.stringify(offset));
		} catch {
			// Storage may be disabled.
		}
	}, [offset, isLoaded, storageKey]);

	const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
		event.currentTarget.setPointerCapture(event.pointerId);
		isDraggingRef.current = true;
		setIsDragging(true);
		didDrag.current = false;
		start.current = {
			clientX: event.clientX,
			clientY: event.clientY,
			offsetX: offset.x,
			offsetY: offset.y,
		};
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
		if (!isDraggingRef.current) return;

		const dx = event.clientX - start.current.clientX;
		const dy = event.clientY - start.current.clientY;

		if (!didDrag.current && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
			didDrag.current = true;
		}

		if (didDrag.current) {
			setOffset({ x: start.current.offsetX + dx, y: start.current.offsetY + dy });
		}
	};

	const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
		event.currentTarget.releasePointerCapture(event.pointerId);
		isDraggingRef.current = false;
		setIsDragging(false);
	};

	const handleClick = () => {
		if (didDrag.current) {
			didDrag.current = false;
			return;
		}
		openThreads();
	};

	if (open) return null;

	// Single-pane layouts (below lg, see BuilderSplitView) put it over the editor itself, so there it is icon-only.
	// Below 2xl the label (longest in Arabic) can reach the preview dock, so it lifts above controls marked `data-fab-avoid`.
	return (
		<div
			className="fixed end-4 bottom-4 z-50 sm:end-6 sm:bottom-6 max-2xl:[:root:has([data-fab-avoid])_&]:bottom-22"
			style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
		>
			<Button
				size="lg"
				className={cn(
					"relative size-12 touch-none select-none gap-2 rounded-full px-0 shadow-xl lg:w-auto lg:px-5",
					hasReviewableChanges
						? "bg-gradient-to-r from-green-600 to-emerald-600 text-white hover:from-green-700 hover:to-emerald-700"
						: "bg-primary text-primary-foreground hover:bg-primary/90",
					isDragging ? "cursor-grabbing" : "cursor-grab",
				)}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerUp}
				onPointerCancel={handlePointerUp}
				onClick={handleClick}
				aria-label={aiLocked ? `${t`Open AI assistant`}, ${t`Pro feature`}` : t`Open AI assistant`}
			>
				<ChatCircleDotsIcon className="size-5" />
				<span className="hidden font-semibold lg:inline">
					<Trans>AI Chat</Trans>
				</span>
				{aiLocked ? (
					<span className="absolute -end-1 -top-1 flex size-5 items-center justify-center rounded-full bg-background shadow-sm">
						<CrownSimpleIcon weight="fill" aria-hidden="true" className="size-3 text-primary" />
					</span>
				) : null}
				{hasReviewableChanges ? (
					<span className="absolute -top-1 -right-1 size-3 rounded-full bg-red-500 shadow-sm" />
				) : null}
			</Button>
		</div>
	);
}
