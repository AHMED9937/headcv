# HeadCV engineering docs

> **Start here.** These are the internal docs for people who build HeadCV.
> **Owner:** founder · **Last reviewed:** 2026-12-21

HeadCV is a resume builder. Users write a resume in a live editor, pick a template, download a PDF and can share a public link. The paid Pro plan adds AI editing, the ATS Score, job match and unlimited resumes.

The code is one pnpm + Turborepo monorepo:

- `apps/web` is the React app that users see.
- `apps/server` is the Hono server: sign-in, uploads and the routes in front of the API.
- `packages/*` holds the shared code: the API itself (`packages/api`), database, auth, AI, PDF templates, UI kit and more.

Every merge to `main` deploys to production on Vercel. The [architecture](foundation/architecture.md) page has the full picture.

## Your first day

Do these in order. Every developer does them, whatever your role.

1. **[Set up your machine](foundation/setup.md).** You get the app running locally and the checks passing. It takes about 30 minutes.
2. **[Make your first change](foundation/first-change.md).** A guided practice change, from editing a file to a commit. About 20 minutes.
3. **[How we work](foundation/workflow.md).** How a change goes from a branch to production, and the checks that catch people out.

## Then read your role's track

Each role has three parts: **understand** how it works, **build** common changes the right way, and **keep it healthy** (quality checks, running it, fixing it).

| Role | Main code | Docs |
| --- | --- | --- |
| Everyone | whole repo | [Architecture and code map](foundation/architecture.md), [glossary](foundation/glossary.md), [decisions](decisions/README.md), [runbooks](runbooks/README.md) |
| Backend | `apps/server`, `packages/api`, `packages/db`, `packages/auth` | Understand: [overview](backend/README.md), [data model](backend/data-model.md), [life of a request](backend/life-of-a-request.md). Build: [API conventions](backend/api-conventions.md) and [how-to guides](backend/README.md#build-and-run). Run: [runbooks](runbooks/README.md) |
| Frontend | `apps/web`, `packages/ui`, `packages/pdf` | Understand: [overview](frontend/README.md), [life of a screen](frontend/life-of-a-screen.md). Build: [conventions](frontend/conventions.md) and [how-to guides](frontend/README.md#build). Keep healthy: planned, Sprint 8 |
| AI | `packages/ai`, `packages/api/src/features/{ai,agent,ai-providers}` | Planned: Sprints 9–11 |
| Security | whole system | Planned: Sprints 12–14 |

Until your track is written, start from the [code map](foundation/architecture.md#code-map) and the rules in [`AGENTS.md`](../AGENTS.md).

## How these docs are organised

Every page is one of four kinds. A page does one job and links to the others instead of mixing them in. This is the [Diátaxis](https://diataxis.fr/) framework.

| Kind | Answers | Example |
| --- | --- | --- |
| **Tutorial** | "Teach me by doing." A guided lesson with a result at every step. | [Your first change](foundation/first-change.md) |
| **How-to guide** | "How do I get this task done?" Steps for someone who already knows the basics. | [Set up your machine](foundation/setup.md) |
| **Reference** | "What exactly is X?" Facts to look up: tables, commands, settings. | [Data model](backend/data-model.md) |
| **Explanation** | "Why does it work this way?" Background and decisions. | [Architecture](foundation/architecture.md) |

The top of each page states its kind, who it is for, its owner, and the last date someone checked it against the code.

## Rules for these docs

These rules come from Google's documentation guide and *Software Engineering at Google*.

1. **Change the docs in the same pull request as the code.** A reviewer should see the doc change next to the code change.
2. **A short, correct page beats a long, stale one.** Write the minimum that is useful, and keep it true.
3. **Delete what is wrong.** If you are sure a page is wrong, fix it or delete it. Git keeps the history.
4. **One topic, one place.** Link to the page that owns a topic instead of copying it.
5. **Name files and symbols** (for example `packages/env/src/server.ts`) instead of linking to line numbers, which go stale.
6. **Write plain English.** Use short sentences and one idea per sentence. Many readers speak English as a second language.
7. **Say where advice comes from.** Pages end with a "Based on" list of the sources behind their rules.

## Docs map

| Page | Kind | Status |
| --- | --- | --- |
| [Set up your machine](foundation/setup.md) | How-to | Written, tested 2026-12-12 |
| [Your first change](foundation/first-change.md) | Tutorial | Written, tested 2026-12-12 |
| [How we work](foundation/workflow.md) | How-to | Written 2026-12-12 |
| [Docs inventory](meta/docs-inventory.md) | Reference | Written 2026-12-12 (Sprint 0) |
| [Architecture and code map](foundation/architecture.md) | Explanation | Written 2026-12-12 (Sprint 2) |
| [Glossary](foundation/glossary.md) | Reference | Written 2026-12-12 (Sprint 2) |
| [Decisions (ADRs)](decisions/README.md) | Reference | 7 records, 2026-12-12 (Sprint 2); some reasons are inferred and marked so |
| [Backend overview](backend/README.md) | Explanation | Written 2026-12-12 (Sprint 3) |
| [Data model](backend/data-model.md) | Reference | Written 2026-12-12 (Sprint 3) |
| [Life of a request](backend/life-of-a-request.md) | Explanation | Written 2026-12-12 (Sprint 3) |
| [API conventions](backend/api-conventions.md) | Reference | Written 2026-12-17 (Sprint 4) |
| Backend how-to guides: [add an API procedure](backend/how-to/add-an-api-procedure.md), [change the schema](backend/how-to/change-the-database-schema.md), [add an environment variable](backend/how-to/add-an-environment-variable.md), [make a feature Pro-only](backend/how-to/make-a-feature-pro-only.md) | How-to | Written 2026-12-17 (Sprint 4); the first two tested |
| [Runbooks](runbooks/README.md) and [production at a glance](runbooks/production.md) | How-to, reference | Written 2026-12-17 (Sprint 5); not yet used in a real incident |
| [Frontend overview](frontend/README.md) | Explanation | Written 2026-12-21 (Sprint 6) |
| [Life of a screen](frontend/life-of-a-screen.md) | Explanation | Written 2026-12-21 (Sprint 6) |
| [Frontend conventions](frontend/conventions.md) | Reference | Written 2026-12-21 (Sprint 7) |
| Frontend how-to guides: [add a page](frontend/how-to/add-a-page.md), [read and change data](frontend/how-to/use-the-api-in-a-screen.md), [add or change text](frontend/how-to/add-or-change-text.md), [add a dialog](frontend/how-to/add-a-dialog.md) | How-to | Written 2026-12-21 (Sprint 7); tested on a practice change, not in a browser |
| Frontend: keep healthy (performance, accessibility, debugging) | How-to | Planned, Sprint 8 |
| AI track | All four kinds | Planned, Sprints 9–11 |
| Security track | All four kinds | Planned, Sprints 12–14 (needs a private home) |

## Other docs in this repo, and how far to trust them

| Where | What it is | Trust |
| --- | --- | --- |
| `docs/` | The public user help site, docs.headcv.com (Mintlify). | For users, not developers. Many pages came from the original open-source project. |
| `AGENTS.md`, `CLAUDE.md` | Instructions for AI coding tools. | Checked and corrected 2026-12-12. These docs win if the two disagree. |
| `Doc/pack/` | The product planning pack: requirements, user stories, early ERD. | History. It describes the plan, not today's code (see its README). |
| `DESIGN.md` | An early design-token file. | Out of date. The real theme is `packages/ui/src/styles/globals.css`. |

## Based on

- [Diátaxis](https://diataxis.fr/): the four kinds of documentation (Daniele Procida)
- [Google documentation best practices](https://google.github.io/styleguide/docguide/best_practices.html)
- [Software Engineering at Google, chapter 10: Documentation](https://abseil.io/resources/swe-book/html/ch10.html)
- [Google Open Docs: documentation audit checklist](https://github.com/google/opendocs/blob/main/audit/checklist.md)
