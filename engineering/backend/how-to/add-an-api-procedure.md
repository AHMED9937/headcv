# How to add an API procedure

**Type:** how-to · **Owner:** founder · **Tested:** 2026-12-17, by adding a practice procedure `resume.rename` with these steps (typecheck clean, 5 tests passing), then removing it

Use this when the web app, a script or an AI assistant needs a new call. You should already know the [request pipeline](../README.md#how-a-request-is-handled) and the [API conventions](../api-conventions.md). The code below follows `resume.setLocked`, a small real procedure; replace the names with yours.

## 1. Pick the feature and the builder

- Put the procedure in the feature that owns the data: `packages/api/src/features/<feature>/`. If none fits, create a folder with `router.ts`, `service.ts` and `index.ts`, and add the router to `packages/api/src/routers/index.ts`.
- Pick the builder from the [table](../README.md#who-may-call-what). If you are about to use `publicProcedure`, stop and get a review first: it is the most dangerous choice.

## 2. Write the input and output

Add both to the feature's DTOs, for example in `packages/api/src/dto/resume.ts`:

```ts
rename: {
	input: resumeSchema.pick({ id: true }).extend({ name: z.string().trim().min(1).max(64).describe("The new name.") }),
	output: resumeSchema.pick({ id: true, name: true }),
},
```

Pick only the fields the caller needs. Never put `userId` in the input.

## 3. Write the service function

In the feature's `service.ts`. It takes `userId` and puts it in every query:

```ts
rename: async (input: { id: string; userId: string; name: string }) => {
	const [resume] = await db
		.update(schema.resume)
		.set({ name: input.name })
		.where(and(eq(schema.resume.id, input.id), eq(schema.resume.userId, input.userId), eq(schema.resume.isLocked, false)))
		.returning({ id: schema.resume.id, name: schema.resume.name });

	if (!resume) throw new ORPCError("NOT_FOUND");
	return resume;
},
```

No row means "missing or someone else's": answer `NOT_FOUND` either way. If the change should refresh open builder tabs, call `notifyResumeUpdated` as `setLocked` does.

## 4. Write the procedure

```ts
rename: protectedProcedure
	.route({
		method: "POST",
		path: "/resumes/{id}/rename",
		tags: ["Resumes"],
		operationId: "renameResume",
		summary: "Rename a resume",
		description: "Changes the name of a resume. Locked resumes cannot be renamed. Requires authentication.",
		successDescription: "The renamed resume.",
	})
	.input(resumeDto.rename.input)
	.use(resumeMutationRateLimit)
	.output(resumeDto.rename.output)
	.handler(async ({ context, input }) => {
		return resumeService.rename({ id: input.id, userId: context.user.id, name: input.name });
	}),
```

- Reads use `method: "GET"` and usually need no rate limit. Writes need one.
- If the procedure can throw its own error code, declare it in `.errors({...})` with a `status` ([conventions](../api-conventions.md#errors)).
- For a Pro-only feature, see [How to make a feature Pro-only](./make-a-feature-pro-only.md).

Then add it to the feature's router object (for resumes, `packages/api/src/features/resume/router.ts`). It is now live at `/api/rpc` and `/api/openapi`.

## 5. Write the tests

Create `<name>.test.ts` next to the code. Call the procedure with `call` from `@orpc/server`; the real auth middleware runs, and only the session lookup, the rate limiter and the service are replaced:

```ts
vi.mock("@headcv/env/server", () => ({ vercelPreviewOrigins: [], env: { APP_URL: "https://app.test" } }));
const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string } | null }));
vi.mock("@headcv/auth/config", () => ({
	auth: { api: { getSession: async () => (session.user ? { user: session.user } : null) } },
	verifyOAuthToken: async () => null,
}));
vi.mock("@headcv/db/client", () => ({ db: {} }));
const mocks = vi.hoisted(() => ({ limited: false, rename: vi.fn() }));
vi.mock("../../middleware/rate-limit", () => ({
	resumeMutationRateLimit: ({ next }: { next: () => unknown }) => {
		if (mocks.limited) throw new ORPCError("TOO_MANY_REQUESTS");
		return next();
	},
}));
vi.mock("./service", () => ({ resumeService: { rename: mocks.rename } }));

const { crudRouter } = await import("./crud");
const context = { locale: "en-US" as const, reqHeaders: new Headers() };
const rename = (input: Record<string, unknown>) => call(crudRouter.rename, input as never, { context });
```

Every new procedure needs at least these cases:

| Case | Expect |
|---|---|
| The happy path, and that `userId` comes from the session | the result; the service called with the session's user |
| Signed out (`session.user = null`) | `UNAUTHORIZED`, and the service never called |
| Another user's thing | `NOT_FOUND` |
| Rate limited (`mocks.limited = true`) | `TOO_MANY_REQUESTS`, and the service never called |
| Bad input | `BAD_REQUEST` |
| Free user, if Pro-only | `UPGRADE_REQUIRED` with the right `data.reason` |

Also test the service's own rules, such as "a locked resume is not changed", by stubbing `db` as `delete.test.ts` does.

## 6. Use it

- **Web app:** `useMutation(orpc.resume.rename.mutationOptions())`, or `useQuery(orpc.<feature>.<name>.queryOptions({ input }))` for reads. The types come from the router; there is nothing to generate.
- **AI assistants (optional):** add the tool name to `packages/mcp/src/mcp-tool-names.ts`, its annotations to `tool-annotations.ts`, and register it in `tools.ts` with `client.<feature>.<name>(...)`.

## 7. Check and open the PR

```bash
cd packages/api
pnpm exec vitest run src/features/resume/rename.test.ts
pnpm typecheck
cd ../..
pnpm ci:local
```

In the PR's Security section, state the builder you chose and why, the rate limit, and the tests for 401, 404 and 429.

## Based on

- [Diátaxis: how-to guides](https://diataxis.fr/how-to-guides/): one goal, steps for a competent reader, links instead of explanations
- [oRPC: procedures](https://orpc.dev/docs/procedure), [middleware](https://orpc.dev/docs/middleware) and [testing with `call`](https://orpc.dev/docs/advanced/testing-mocking)
- [OWASP API1 and API4 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/): object-level authorization, resource limits
- `packages/api/src/features/ai/router.rewrite.test.ts` and `packages/api/src/features/resume/delete.test.ts`: the test patterns used here
