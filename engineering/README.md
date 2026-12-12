# HeadCV engineering docs

> **Start here.** These are the internal docs for people who build HeadCV.
> **Owner:** founder · **Last reviewed:** 2026-12-12

HeadCV is a resume builder. Users write a resume in a live editor, pick a template, download a PDF and can share a public link. The paid Pro plan adds AI editing, the ATS Score, job match and unlimited resumes.

The code is one pnpm + Turborepo monorepo:

- `apps/web` is the React app that users see.
- `apps/server` is the Hono server: the API, sign-in and file uploads.
- `packages/*` holds the shared code: database, auth, AI, PDF templates, UI kit and more.

Every merge to `main` deploys to production on Vercel.

## Your first day

Do these in order. Every developer does them, whatever your role.

1. **[Set up your machine](foundation/setup.md).** You get the app running locally and the checks passing. It takes about 30 minutes.
2. **[Make your first change](foundation/first-change.md).** A guided practice change, from editing a file to a commit. About 20 minutes.
3. **[How we work](foundation/workflow.md).** How a change goes from a branch to production, and the checks that catch people out.

## Then read your role's track

Each role has three parts: **understand** how it works, **build** common changes the right way, and **keep it healthy** (quality checks, running it, fixing it).

| Role | Main code | Docs |
| --- | --- | --- |
| Everyone | whole repo | System overview: architecture, code map, glossary (planned, Sprint 2) |
| Backend | `apps/server`, `packages/api`, `packages/db`, `packages/auth` | Planned: Sprints 3–5 |
| Frontend | `apps/web`, `packages/ui`, `packages/pdf` | Planned: Sprints 6–8 |
| AI | `packages/ai`, `packages/api/src/features/{ai,agent,ai-providers}` | Planned: Sprints 9–11 |
| Security | whole system | Planned: Sprints 12–14 |

Until your track is written, read the code map in [`AGENTS.md`](../AGENTS.md). Check what it says against the code: parts of it are out of date (see the [docs inventory](meta/docs-inventory.md)).

## How these docs are organised

Every page is one of four kinds. A page does one job and links to the others instead of mixing them in. This is the [Diátaxis](https://diataxis.fr/) framework.

| Kind | Answers | Example |
| --- | --- | --- |
| **Tutorial** | "Teach me by doing." A guided lesson with a result at every step. | [Your first change](foundation/first-change.md) |
| **How-to guide** | "How do I get this task done?" Steps for someone who already knows the basics. | [Set up your machine](foundation/setup.md) |
| **Reference** | "What exactly is X?" Facts to look up: tables, commands, settings. | Environment variables (planned) |
| **Explanation** | "Why does it work this way?" Background and decisions. | Architecture (planned) |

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
| System overview, code map, glossary, decision records | Explanation | Planned, Sprint 2 |
| Backend track | All four kinds | Planned, Sprints 3–5 |
| Frontend track | All four kinds | Planned, Sprints 6–8 |
| AI track | All four kinds | Planned, Sprints 9–11 |
| Security track | All four kinds | Planned, Sprints 12–14 (needs a private home) |

## Other docs in this repo, and how far to trust them

| Where | What it is | Trust |
| --- | --- | --- |
| `docs/` | The public user help site, docs.headcv.com (Mintlify). | For users, not developers. Many pages came from the original open-source project. |
| `AGENTS.md`, `CLAUDE.md` | Instructions for AI coding tools. | Useful rules and traps, but some facts are out of date. |
| `docs/adr/` | Architecture decision records. | Accurate. Moving into these docs in Sprint 2. |
| `Doc/pack/` | The product planning pack: requirements, user stories, early ERD. | History. It describes the plan, not today's code. |
| `DESIGN.md` | An early design-token file. | Out of date. The real theme is `packages/ui/src/styles/globals.css`. |

## Based on

- [Diátaxis](https://diataxis.fr/): the four kinds of documentation (Daniele Procida)
- [Google documentation best practices](https://google.github.io/styleguide/docguide/best_practices.html)
- [Software Engineering at Google, chapter 10: Documentation](https://abseil.io/resources/swe-book/html/ch10.html)
- [Google Open Docs: documentation audit checklist](https://github.com/google/opendocs/blob/main/audit/checklist.md)
