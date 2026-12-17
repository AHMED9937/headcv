# ADR 0004: One server app, deployed two ways: Vercel for HeadCV, a single Docker image for self-hosting

- **Status:** accepted
- **Date:** 2026-09-15 (Vercel added); recorded here on 2026-12-12
- **Deciders:** founder

> Recorded after the fact. The Docker shape comes from a May 2026 plan of the original project (`docs/superpowers/plans/2026-05-14-monolith-and-split-deployment-architecture.md`, deleted on 2026-12-12; see git history). The Vercel shape was added in commit `8dca2ee80`. **The reasons for Vercel are inferred.** On 2026-12-17 the founder confirmed there is no written record of the reasons, so they stay inferred.

## Context and problem

The fork shipped as one Docker image: one Node process that serves the API and the web build on port 3000. HeadCV itself needed hosting with little operations work, a CDN for the web app, and a preview for every pull request. Running two codebases or two route tables for two hosts would let them drift apart.

## Decision drivers

- One set of routes and handlers, whatever the host
- Little operations work for a small team (inferred)
- A preview deployment per pull request (inferred)
- Self-hosters keep a single image with no extra proxy

## Options considered

1. Docker only, on a rented server
2. Vercel only, and drop the Docker image
3. Keep one Hono app (`createApp`) and wrap it two ways: a Vercel function behind the CDN, and a Node server in Docker

## Decision

Chosen option: **3**, because one route table serves both hosts, so HeadCV gets managed hosting while the self-host image keeps working unchanged.

## Consequences

- Good, because `createApp` in `apps/server/src/http/app.ts` is the only route table. `vercel.json` and `tooling/vercel-build.mjs` only decide which paths reach it.
- Good, because each pull request gets a preview with its own Neon database branch.
- Bad, because the two hosts differ in ways that bite: on Vercel, migrations run in the build, not at server start; a function has no lasting disk, so it needs S3; page requests never reach the server, so the crawler prerender (`PRERENDER_SERVICE_URL`) only works in Docker; in-memory rate limits count per instance.
- Bad, because Vercel bills for function time, so long-open requests cost money. The MCP endpoint answers `GET` with 405 for this reason, and the function's settings were tuned to stop legacy billing (commit `2248bbbc8`).
- New server paths must be added to `createApp` **and**, if they are outside `/api`, `/uploads`, `/.well-known` and `/mcp`, to the routes in both `vercel.json` and `tooling/vercel-build.mjs`.

## More information

- [Architecture: containers](../foundation/architecture.md#containers-the-three-ways-headcv-runs)
- `apps/server/src/vercel.ts` and `apps/server/src/index.ts`: the two entry points
- `Dockerfile`, `compose.yml`, `.github/workflows/docker-build.yml`
