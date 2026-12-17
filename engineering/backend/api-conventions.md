# API conventions

**Type:** reference · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-17 · **For:** anyone adding or changing an API procedure

The rules every procedure in `packages/api` follows. Most of them describe what the code already does; where the code is not yet consistent, the rule says "new procedures". For the steps, see [How to add an API procedure](./how-to/add-an-api-procedure.md).

## Who calls the API

Three kinds of client call the same procedures, so a change to one is a change to all:

| Client | Calls through | Breaks if you… |
|---|---|---|
| The web app | `/api/rpc`, typed by `@headcv/api/routers` | change a procedure while old tabs still run the previous web build |
| Scripts and integrations | REST at `/api/openapi`, with an API key | change a path, method, field or error code |
| AI assistants | MCP tools in `packages/mcp/src/tools.ts` | rename or remove a procedure a tool calls |

## Names

| Thing | Rule | Examples |
|---|---|---|
| Feature router key | camelCase noun for the area | `resume`, `billing`, `aiProviders` |
| Sub-resource | a nested router | `resume.tags.list`, `resume.analysis.getById` |
| Standard calls | `list`, `getById`, `create`, `update`, `patch`, `delete` | `resume.list`, `resume.getById` |
| Other actions | a verb phrase | `resume.setLocked`, `resume.duplicate`, `billing.verifyAndActivate` |
| `update` vs `patch` | `update` replaces the fields it is given; `patch` applies JSON Patch operations | `resume.update`, `resume.patch` |

## REST description (`.route`)

Every procedure that outside clients may use declares `.route({...})`. It feeds `/api/openapi/spec.json`.

| Field | Rule | Example |
|---|---|---|
| `method` | `GET` for reads. `POST`, `PUT`, `PATCH` or `DELETE` for anything that changes data. | `GET` |
| `path` | plural nouns, kebab-case, parameters in braces | `/resumes/{id}/password` |
| `tags` | the group in the API docs, Title Case | `["Resumes"]` |
| `operationId` | verb + noun, camelCase, unique in the whole API | `setResumePassword` |
| `summary`, `description` | what it does, and its access rule ("Requires authentication.") | |

Only procedures with `method: "GET"` accept HTTP GET. `StrictGetMethodPlugin` in both handlers refuses GET for the rest, which blocks a class of cross-site request forgery.

## Input

- Every input is a Zod schema in `.input(...)`. Shared shapes live in `packages/api/src/dto`.
- Give fields limits (`.trim().max(...)`) and describe them (`.describe(...)`). The descriptions appear in the REST docs and help MCP clients.
- **Never accept a user ID, plan or role from input.** Use `context.user.id`.

## Output

- **New procedures declare `.output(...)`.** Today 31 of 54 do.
- Build outputs from the schema minus private fields, as `resumeDto.list` does: `resumeSchema.omit({ data: true, password: true, userId: true })`.
- Never return a password hash, an API key, a token or provider metadata.

## Errors

Throw `ORPCError` with a standard code. The message and `data` are sent to the client, so write them for a user and never put internals in them.

| Code | Status | When |
|---|---|---|
| `BAD_REQUEST` | 400 | Input is valid in shape but not allowed, for example an empty field |
| `UNAUTHORIZED` | 401 | No signed-in user (thrown by `protectedProcedure`) |
| `UPGRADE_REQUIRED` | 403 | A plan limit. Always create it with `upgradeRequired(reason, message)` |
| `NOT_FOUND` | 404 | The thing does not exist, **or belongs to someone else** |
| `TOO_MANY_REQUESTS` | 429 | A rate limit (thrown by the rate-limit middleware) |
| `BAD_GATEWAY`, `SERVICE_UNAVAILABLE` | 502, 503 | The AI provider failed, or is busy |

- **Another user's data is `NOT_FOUND`, never `FORBIDDEN`.** The caller learns nothing about what exists.
- **Any code outside this list needs an explicit `status`.** Without one, oRPC sends it as a 500, which looks like a server fault in logs.
- Declare the errors a procedure can throw in `.errors({...})`, as `resume.patch` does with `RESUME_VERSION_CONFLICT`. Clients then get them typed.
- Put machine-readable detail in `data`, not in the message. `UPGRADE_REQUIRED` carries `data.reason`, which the web app uses to pick the upgrade dialog. Clients must never parse the message.

## Checks, in this order

Middleware runs first, in the order it is attached; then the handler runs.

1. **Who is calling, and the plan if the builder checks it**: `protectedProcedure`, `aiProcedure`, `importProcedure` (see [who may call what](./README.md#who-may-call-what)).
2. **Rate limit**: the `.use(...RateLimit)` middleware.
3. In the handler, **ownership**: load the thing with `userId` in the query.
4. In the handler, **any plan check the builder could not do**, then **credits** (for example `reserveImport`).
5. **The work**: AI calls, storage, writes.

Ownership comes before a plan check in the handler, so a user is never told about a plan limit on a resume they cannot see; `ai.analyzeResume` does this. Everything that costs money comes last, so a refused call costs nothing.

## Rate limits

- Every procedure that writes gets a rate limit: `resumeMutationRateLimit`, `storageUploadRateLimit`, and so on.
- Every AI procedure gets `aiRequestRateLimit`.
- A public procedure that could be abused gets its own tighter limit, keyed by IP address and target: `resumePasswordRateLimit` allows 5 attempts in 10 minutes.
- New limits go in `rateLimitConfig` in `packages/utils/src/rate-limit.ts`, with a paid-tier value in `orpcPaid` if paid users need more.

## Lists

`resume.list` and the other lists return everything, which is fine for a user's own resumes. **A new list that can grow without limit must be paginated from the first version.** Adding pagination later breaks every client.

## Changing a procedure safely

Treat procedures like database columns ([ADR 0007](../decisions/0007-migrations-run-automatically-and-only-add.md)): add, then remove later.

- **Safe:** a new procedure, a new optional input field, a new output field, a new error that clients can ignore.
- **Breaking:** renaming or removing a procedure, path or field; making an optional field required; changing what an error code means.
- To make a breaking change: add the new version next to the old one, move the web app and MCP tools to it, and remove the old one in a later release. Old browser tabs and outside scripts keep calling the old one until then.

## Based on

- [Google AIP-121 resource-oriented design](https://google.aip.dev/121), [AIP-131 standard methods](https://google.aip.dev/131), [AIP-158 pagination](https://google.aip.dev/158) and [AIP-193 errors](https://google.aip.dev/193): standard verbs, paginate from day one, short actionable messages, machine-readable detail kept apart from the message
- [Microsoft Azure REST API guidelines](https://github.com/microsoft/api-guidelines/blob/vNext/azure/Guidelines.md): error codes are part of the contract; no breaking changes without a new version
- [oRPC: error handling](https://orpc.dev/docs/error-handling) and [GET method CSRF protection](https://orpc.dev/docs/plugins/get-method-csrf-protection) (the current page for what our oRPC 1.14 calls `StrictGetMethodPlugin`): typed errors, message and data reach the client
- [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/): object-level authorization, property-level shaping, resource limits
