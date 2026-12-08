import type router from "@headcv/api/routers";
import type { InferRouterInputs, InferRouterOutputs, RouterClient } from "@orpc/server";
import { createORPCClient, ORPCError, onError } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { BatchLinkPlugin } from "@orpc/client/plugins";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { upgradeReasonSchema } from "@/dialogs/billing/schema";
import { useDialogStore } from "@/dialogs/store";

/**
 * Requests made from inside an open entry editor. Only one dialog shows at a time, so the upgrade dialog would replace
 * the editor and lose its unsaved text: their callers offer the upgrade in place instead.
 */
const UPGRADE_OFFERED_IN_PLACE = new Set(["ai.rewriteField"]);

/** Quota errors open the upgrade dialog at the moment of need instead of a dead-end error. */
export const openUpgradeOnLimit = (error: unknown, path: readonly string[] = []) => {
	if (typeof window === "undefined" || !(error instanceof ORPCError) || error.code !== "UPGRADE_REQUIRED") return;
	if (UPGRADE_OFFERED_IN_PLACE.has(path.join("."))) return;
	// Prefer the structured reason the server sends; fall back to the message for older throwers.
	const dataReason = upgradeReasonSchema.safeParse((error.data as { reason?: unknown } | undefined)?.reason);
	const reason = dataReason.success ? dataReason.data : /resume limit/i.test(error.message) ? "resume-limit" : "ai-pro";
	useDialogStore.getState().openDialog("billing.upgrade", { reason });
};

const getRpcUrl = () => {
	if (typeof window === "undefined") return "http://localhost:3000/api/rpc";
	return `${window.location.origin}/api/rpc`;
};

const createRpcClient = (): RouterClient<typeof router> => {
	const link = new RPCLink({
		url: getRpcUrl(),
		fetch: (request, init) => fetch(request, { ...init, credentials: "include" }),
		plugins: [
			new BatchLinkPlugin({
				mode: "streaming",
				groups: [{ condition: () => true, context: {} }],
			}),
		],
		interceptors: [
			onError((error, { path }) => {
				if (error instanceof DOMException && error.name === "AbortError") return;
				openUpgradeOnLimit(error, path);
				console.warn("[oRPC client]", error);
			}),
		],
	});

	return createORPCClient(link);
};

export const client = createRpcClient();

const createStreamClient = (): RouterClient<typeof router> => {
	const link = new RPCLink({
		url: getRpcUrl(),
		fetch: (request, init) => fetch(request, { ...init, credentials: "include" }),
		interceptors: [
			onError((error) => {
				if (error instanceof DOMException && error.name === "AbortError") return;
				openUpgradeOnLimit(error);
				console.warn("[oRPC stream client]", error);
			}),
		],
	});

	return createORPCClient(link);
};

export const streamClient = createStreamClient();

export const orpc = createTanstackQueryUtils(client);

export type RouterInput = InferRouterInputs<typeof router>;

export type RouterOutput = InferRouterOutputs<typeof router>;
