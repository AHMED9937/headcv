# Docs inventory (Sprint 0 audit)

> **Kind:** Reference · **For:** whoever maintains the docs · **Owner:** founder
> **Audited:** 2026-12-12 against `main` at `a9d168b`. It covers all 84 tracked `.md` and `.mdx` files (AI prompt files not counted), plus the `.github` templates.

This is the list of every doc in the repo, how good each one is, and what should happen to it. Nothing marked **needs your OK** has been changed yet.

## How each doc was graded

Each doc got four yes/no questions:

1. **Accurate:** does it match the code on `main` today?
2. **Right place:** is it where its readers will look?
3. **Only copy:** is it the only doc on its topic, with no competing copy?
4. **Needed:** does someone use it now?

**A** means all four are yes. **C** means two or three are yes. **F** means zero or one. **H** means history: it records a past plan, so it is not graded on accuracy. The **ROT** column marks content that is **R**edundant, **O**utdated or **T**rivial.

## Summary

**Where we are:** between Google's documentation maturity levels 1 and 2. Docs live in the repo and get reviewed like code. But no doc says who it is written for, there is no structure for developers, and docs are not part of "done".

**Five themes:**

1. **Three setup guides, all different, all partly wrong.**
   - Files: `LOCAL-SETUP.md`, `docs/contributing/development.mdx` and `AGENTS.md`.
   - They disagree on which env file to use (`.env.local` with `dotenvx`, or `.env`; the server reads only `.env`), on the pnpm version, and on a Mailpit email server that does not exist.
   - Replaced in this sprint by [Set up your machine](../foundation/setup.md), which was tested end to end.
2. **The stack descriptions are out of date.**
   - They say "TanStack Start", but the app is Vite with TanStack Router, and no route uses SSR options.
   - They say "AI and MCP were removed", but both are live.
   - They say "one Node.js process", but production runs on Vercel.
   - Fixed in Sprint 2, the system overview.
3. **Planning history is mixed in with current docs.** Old plans, slice specs and work logs sit next to real docs, so a new developer cannot tell which is true.
4. **Developer pages are on the public user site,** in `docs/contributing/*`. The internal docs now live in `engineering/`.
5. **The public user docs came from the original open-source project.**
   - One page offers a "previous version (v4)" that HeadCV never had.
   - No page covers Pro, the AI buttons, the ATS Score or job match.
   - This is outside the engineering tracks; see the optional user-docs sprint below.

**What is good:**

- ADR 0001, the workspace boundaries record, still holds.
- The "Gotchas" in `AGENTS.md` are true and valuable.
- `tooling/templates/README.md` is short and correct.
- The comments in `tooling/ci-local.mjs` explain why each check exists.

## Developer and project docs

| # | File | Readers | Grade | ROT | What we found | Proposed action |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `README.md` | everyone | C | O | Mostly right. It called the web app "TanStack Start", and its developer link pointed at a user page. Its "Contributing" section invites forks and outside pull requests. | **Done in Sprint 1:** developer link and stack line fixed. Rewrite "Contributing" after the public/private decision. |
| 2 | `AGENTS.md` | AI tools | C | O | Good rules and traps. Wrong: the heading "Cursor Cloud specific instructions"; "TanStack Start"; `ssr: false` and `ssr: "data-only"` route options that the code does not have; AI and MCP "reintegrated on a dedicated branch" (they are on `main`); Linux-only `sudo dockerd`; `dotenvx run -f .env.local`. | Fix the facts in Sprint 2. Cut it down to rules plus links in Sprint 15. |
| 3 | `CLAUDE.md` | AI tools | A | – | Points to `AGENTS.md`. | Keep. |
| 4 | `LOCAL-SETUP.md` | developers | F | R O | Copies `.env.example` to `.env.local` and needs `dotenvx`, but the server reads `.env`. Lists `LLM_*` variables that do not exist; the code uses `AI_*`. Names old baseline branches. | **Done (D1):** now a short pointer to `engineering/foundation/setup.md`. |
| 5 | `docs/contributing/development.mdx` | developers, but on the public site | F | R O | Mailpit at `localhost:8025`, but `compose.dev.yml` has no Mailpit. pnpm `11.1.2`, but the pinned version is `11.3.0`. "TanStack Start". | **Done (D2):** removed from the site; the old URL redirects to the Docker guide. |
| 6 | `docs/contributing/architecture.mdx` | developers, but on the public site | F | O | Says `packages/ai` and `packages/mcp` "do not exist", but both are live. Says "one deployed Node.js process". Says "TanStack Start". Names a renamed lint file (`no-cross-workspace-src-imports.grit` is now `workspace-boundaries.grit`). | **Done (D2):** removed from the site and replaced by `engineering/foundation/architecture.md`. |
| 7 | `docs/contributing/translations.mdx` | outside translators | C | ? | Describes Crowdin. The Crowdin sync still runs on every merge, but only `en-US` and `ar-SA` are maintained in the code. | Review in the frontend track (Sprint 7). |
| 8 | `docs/adr/0001-workspace-boundaries.md` | developers | C | – | The decision still holds. One lint file name is out of date. **Done (Sprint 2):** moved to `engineering/decisions/` with a dated erratum for the file name. |
| 9 | `DESIGN.md` | design, frontend | F | O | Its tokens say monochrome, `#343434` on white. The real theme is navy `#1e3a5f` on beige `#f5efe6` (`packages/ui/src/styles/globals.css`). | Rewrite it from `globals.css`, or delete it, in the frontend track (Sprint 7). |
| 10 | `BASELINE-FAILURES.md` | nobody now | F | O | The test baseline from the September 2026 "no AI" fork step. | **Done (D3):** deleted. Git keeps it. |
| 11 | `implementation-plan.md` | founder | H | O | The v1 plan, with "No AI" as its boundary. AI is live now. | **Done (D4):** moved to `Doc/pack/history/`. |
| 12 | `prompts-playbook.md` | founder | C | R | A different copy exists at `Doc/pack/prompts-playbook.md` (573 lines vs 546). **Done (D5):** one copy kept, in `Doc/pack/prompts-playbook.md`. The root copy had everything plus one prompt (RES-03), so it replaced the other. |
| 13 | `SECURITY.md` | people reporting a security issue | C | O | Its "supported versions" table (5.0.x and 4.x) belongs to the original project. | Rewrite in the security track (Sprint 14). |
| 14 | `THIRD-PARTY-NOTICES.md` | legal | C | O | License notices for code from the original project. **Corrected in Sprint 2:** its section "AI/MCP features removed for v1" is out of date, because AI and MCP are back (ADR 0003). The license part is correct. **Done (D7):** the section now says AI and MCP came back in September 2026 and lists the licenses of those packages (Apache-2.0, MIT, ISC). |
| 15 | `Doc/pack/*` (13 files) | founder | H | O | The product planning pack: requirements, user stories, flows, brand (draft), early ERD (draft), slice backlog, the fork decision (DEC-001), research, slices 00–03. | **Done (D4):** kept as history; `Doc/pack/README.md` says so. Later sprints use DEC-001 (Sprint 2), the ERD (Sprint 3) and the brand doc (Sprint 6) as sources, after checking them against the code. |
| 16 | `docs/slices/01–03` (3 files) | founder | H | O | Specs for the billing work, which has shipped. | **Done (D4):** moved to `Doc/pack/history/slices/`. |
| 17 | `docs/superpowers/*` (11 files) | nobody now | F | O T | Plans, specs and work logs from May 2026, from the original project, before the fork. They use old file names. | **Done (D3):** deleted. Their lasting decisions are now ADRs in `engineering/decisions/`. |
| 18 | `skills/resume-builder/*` (2 files) | AI assistants | ? | – | A skill that teaches an AI how to write HeadCV resumes. | Review in the AI track (Sprint 9). |
| 19 | `tooling/templates/README.md` | frontend | A | – | How to make template previews. Short and correct. | Keep. Link it from the frontend track. |
| 20 | `tooling/hero-portrait-prompt.md` | – | – | T | An image prompt, not a doc. | Leave it. |
| 21 | `.github/PULL_REQUEST_TEMPLATE.md` | developers | new | – | Added in Sprint 1. | – |
| 22 | `.github/ISSUE_TEMPLATE/*` | the public | C | – | Bug and feature forms for outside users. | Revisit after the public/private decision. |
| 23 | `.github/FUNDING.yml`, `.github/.well-known/funding.json` | the public | C | – | Ask for donations (GitHub Sponsors, Open Collective) and describe HeadCV as "free and open-source". | Decide together with the public/private question. |
| 24 | `docs/docs.json` | public site | C | – | Its navigation still lists the developer pages (rows 5–7). | **Done (D2):** nav updated, redirects added for the two removed pages. |
| 25 | `docs/spec.json` | API users | ? | – | The OpenAPI description of the public API. | Check it against the code in the backend track (Sprint 4). |

## Public user docs (docs.headcv.com)

These are for users, not developers. They are graded as groups.

| # | Files | Grade | ROT | What we found |
| --- | --- | --- | --- | --- |
| 26 | `docs/getting-started/*` (2) | C | O | From the original project. Check every claim against today's product. |
| 27 | `docs/guides/*` (24) | C | O | "Accessing the previous version" offers a v4 that HeadCV never had. No guide covers Pro, the AI buttons, the ATS Score or job match. |
| 28 | `docs/use-cases/*` (5) | C | – | Marketing pages for search engines. |
| 29 | `docs/self-hosting/*` (4) | ? | – | Needed only if self-hosting stays something HeadCV offers. |
| 30 | `docs/legal/*` (3) | ⚠ | – | **The privacy policy and terms must describe what the product really does with data**: resumes go to an AI provider, payments go through Dodo. An owner must check these. They are not engineering docs, but they carry legal risk. |
| 31 | `docs/changelog/index.mdx` | C | O | Lists the original project's releases up to v5.1.6. Nothing since the fork. |
| 32 | `docs/community/spotlight.mdx` | – | T | An empty placeholder for community posts. |

**Optional extra sprint (user docs):** go through rows 26–32 with the product owner. Rewrite what users need, delete what HeadCV does not offer, and add pages for the Pro features.

## Other things found during the audit

These are not docs, but each needs a small clean-up pull request of its own:

- **Leftover files in the repo root:** `bronzor.jpg`, `chikorita.jpg`, `chikorita-navy.jpg`, `ditto.jpg`, `lapras.jpg`, `pikachu.jpg` and `rhyhorn.jpg` are tracked in the root. Only the old prototype `headcv-landing-prototype.html` uses them, and Biome is set to ignore it. The app and the README use the copies in `apps/web/public/templates/`. Ask whether the prototype is still needed.
- **A dev-server warning on every start:** `apps/web/src/routes/checkout/success.test.tsx` sits in the routes folder without the `-` prefix that tells the router to ignore it. Renaming it to `-success.test.tsx` removes the warning.
- **Node version not declared in `package.json`:** Node 24 appears only in CI and the `Dockerfile`. An `engines` field or an `.nvmrc` file would let tools warn about the wrong version.
- **One setup command (suggestion):** a `pnpm setup` script could do setup steps 2–4 automatically, as GitHub's "Scripts to Rule Them All" recommends.

## Decisions

| ID | Decision | Rows | Status |
| --- | --- | --- | --- |
| D1 | Replace `LOCAL-SETUP.md` with a pointer to the new setup guide. | 4 | Done 2026-12-12 |
| D2 | Remove the developer pages from the public site. | 5, 6, 24 | Done 2026-12-12 |
| D3 | Delete `BASELINE-FAILURES.md` and `docs/superpowers/`. | 10, 17 | Done 2026-12-12 |
| D4 | Move the planning history into `Doc/pack/history/` and add a README there that says it is history. | 11, 15, 16 | Done 2026-12-12 |
| D5 | Choose which `prompts-playbook.md` to keep. | 12 | Done 2026-12-17: kept the fuller copy in `Doc/pack/` (default; the founder had no preference) |
| D6 | Repo public or private. This decides the README's "Contributing" section, the issue templates, the funding files and where the security docs live. | 1, 22, 23 | Default 2026-12-17, until the founder decides: no change on GitHub. The docs are written as if anyone can read them: no secrets, no personal names, nothing that would help an attacker. Revisit before the security track (Sprints 12–14). |
| D7 | Update the out-of-date AI/MCP section of `THIRD-PARTY-NOTICES.md`. It is a legal file, so it needs your OK. | 14 | Done 2026-12-17 |

## Based on

- [Google Open Docs: documentation inventory](https://github.com/google/opendocs/blob/main/audit/inventory.md) and [maturity checklist](https://github.com/google/opendocs/blob/main/audit/checklist.md)
- [Google documentation best practices](https://google.github.io/styleguide/docguide/best_practices.html): delete dead docs; duplication is evil
- [Smashing Magazine: dealing with ROT content](https://www.smashingmagazine.com/2015/06/dealing-with-redundant-out-of-date-trivial-rot-content/)
- [Mintlify: how to audit your documentation](https://www.mintlify.com/blog/how-to-audit-and-overhaul-your-software-documentation)
