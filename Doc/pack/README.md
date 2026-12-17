# Doc/pack: planning history

This folder is a **historical record**. It holds the product plan written before and during the first build: requirements, user stories, user flows, the first ERD, the slice backlog and the first slice specs.

Do not use it to learn how the code works today. Many details have changed since; for example, the v1 plan said "no AI", and AI is live now. For the current system, read [engineering/README.md](../../engineering/README.md).

## What is here

| Path | What it is |
|---|---|
| `requirements.md`, `user-stories.md`, `user-flows.md` | What v1 had to do, and for whom |
| `erd-mvp.md`, `technical-research.md` | The first data model and technical research |
| `slice-backlog.md`, `slices/` | The first slice plan and specs (slices 00 to 02) |
| `decisions.md` | Early product and technical decisions (DEC-001 onward) |
| `brand-and-style.md` | The first style guide. The live theme is in `packages/ui/src/styles/globals.css` |
| `prompts-playbook.md` | Prompts used to plan the work. A second copy at the repo root was merged into this one on 2026-12-17; older pages may point to `../../prompts-playbook.md` |
| `history/implementation-plan.md` | The v1 implementation plan. It used to sit at the repo root, so older pages here link to `../../implementation-plan.md` |
| `history/slices/` | Specs for the billing slices (01 to 03), which shipped. They used to sit in `docs/slices/` |

## Rules

- Do not edit these files to match today's code. They record what was planned at the time.
- When a decision here still matters, write it up as an ADR in `engineering/decisions/` and link back to the original.
