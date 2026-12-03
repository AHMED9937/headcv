import { beforeEach, describe, expect, it, vi } from "vitest";
import { APICallError, generateText, RetryError, simulateReadableStream, streamText } from "ai";
import { MockLanguageModelV3 } from "ai/test";

vi.mock("@headcv/env/server", () => ({ env: {} }));

// The real provider factory is swapped for one that hands out fake models by name.
const models = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@ai-sdk/google", () => ({
	createGoogleGenerativeAI: () => ({ languageModel: (id: string) => models.get(id) }),
}));

const { getModel, isProviderBusyError } = await import("./service");

const usage = {
	inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
	outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const providerError = (statusCode: number) =>
	new APICallError({ message: `HTTP ${statusCode}`, url: "https://ai.test", requestBodyValues: {}, statusCode });

/** A fake model that answers with `text`, or fails every call with `error`. */
const fakeModel = (text: string, error?: Error) =>
	new MockLanguageModelV3({
		doGenerate: async () => {
			if (error) throw error;
			return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: "stop" }, usage, warnings: [] };
		},
		doStream: async () => {
			if (error) throw error;
			return {
				stream: simulateReadableStream({
					chunks: [
						{ type: "stream-start", warnings: [] },
						{ type: "text-start", id: "1" },
						{ type: "text-delta", id: "1", delta: text },
						{ type: "text-end", id: "1" },
						{ type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
					],
				}),
			};
		},
	});

const input = { provider: "gemini" as const, model: "main", apiKey: "k", baseURL: "", fallbackModel: "backup" };
const ask = (model: ReturnType<typeof getModel>) => generateText({ model, prompt: "Hi", maxRetries: 0 });

let backup: MockLanguageModelV3;

beforeEach(() => {
	models.clear();
	backup = fakeModel("from backup");
	models.set("backup", backup);
});

describe("getModel with a fallback model", () => {
	it.each([503, 429])("asks the fallback once when the main model answers %i (busy)", async (status) => {
		const main = fakeModel("from main", providerError(status));
		models.set("main", main);

		await expect(ask(getModel(input))).resolves.toMatchObject({ text: "from backup" });
		expect(main.doGenerateCalls).toHaveLength(1);
		expect(backup.doGenerateCalls).toHaveLength(1);
	});

	it("streams from the fallback when the main model is busy", async () => {
		models.set("main", fakeModel("from main", providerError(503)));

		const result = streamText({ model: getModel(input), prompt: "Hi", maxRetries: 0 });

		await expect(result.text).resolves.toBe("from backup");
	});

	it("never asks the fallback about a request the provider refused", async () => {
		models.set("main", fakeModel("from main", providerError(400)));

		await expect(ask(getModel(input))).rejects.toMatchObject({ statusCode: 400 });
		expect(backup.doGenerateCalls).toHaveLength(0);
	});

	it("leaves the main model alone when it answers", async () => {
		models.set("main", fakeModel("from main"));

		await expect(ask(getModel(input))).resolves.toMatchObject({ text: "from main" });
		expect(backup.doGenerateCalls).toHaveLength(0);
	});

	it.each([undefined, "", "main"])("has no fallback when the fallback model is %j", async (fallbackModel) => {
		models.set("main", fakeModel("from main", providerError(503)));

		await expect(ask(getModel({ ...input, fallbackModel }))).rejects.toMatchObject({ statusCode: 503 });
		expect(backup.doGenerateCalls).toHaveLength(0);
	});
});

describe("isProviderBusyError", () => {
	const afterRetries = (error: Error) =>
		new RetryError({ message: "Failed after 2 attempts", reason: "maxRetriesExceeded", errors: [error, error] });

	it.each([
		["503", providerError(503), true],
		["429", providerError(429), true],
		["529", providerError(529), true],
		["503 after the SDK's retries", afterRetries(providerError(503)), true],
		["500", providerError(500), false],
		["500 after the SDK's retries", afterRetries(providerError(500)), false],
		["a network error", new Error("fetch failed"), false],
	])("%s → %s", (_name, error, busy) => {
		expect(isProviderBusyError(error)).toBe(busy);
	});
});
