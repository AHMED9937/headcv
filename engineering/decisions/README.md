# Decisions (ADRs)

**Type:** reference · **Owner:** founder

An architecture decision record (ADR) is a short page that says what we decided, why, and what it costs us. It answers the question every new developer asks: "Why is it built like this?" Code shows what was done; only an ADR keeps the reasons.

## Index

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-workspace-boundaries.md) | Domain-first monorepo with boundaries enforced in CI | accepted |
| [0002](0002-build-on-an-open-source-resume-builder.md) | Build on an open-source resume builder instead of from scratch | accepted |
| [0003](0003-bring-ai-features-back.md) | Bring the AI and MCP features back after the "no AI" first version | accepted (reasons inferred) |
| [0004](0004-one-server-app-two-deployment-shapes.md) | One server app, deployed on Vercel and as one Docker image | accepted (reasons inferred) |
| [0005](0005-install-only-pwa.md) | Installable web app with no service worker | accepted |
| [0006](0006-payments-behind-a-provider-interface.md) | Payments through Dodo, behind a provider interface | accepted (one reason not recorded) |
| [0007](0007-migrations-run-automatically-and-only-add.md) | Migrations run automatically on deploy and only add | accepted |

Planned: the OAuth redirect rule for MCP clients (`FLAG_ALLOW_UNSAFE_OAUTH_REDIRECT_URI`) in the security track.

## When to write one

Write an ADR in the same PR when a change:

- adds or replaces a framework, library, database, host or outside service
- changes how the system is split (a new workspace, a new deployment target)
- sets a rule everyone must follow (for example "migrations only add")
- is hard or costly to undo

Do not write one for choices that are easy to change, such as a variable name or a page layout.

## How to write one

1. Copy [template.md](template.md) to `NNNN-short-title.md`, using the next free number.
2. Fill it in. Keep it to one page. Write the cost of the decision, not only its benefits.
3. Set the status to `proposed` and open a PR. The PR is the discussion.
4. When the founder approves, set it to `accepted` and merge.
5. Add a row to the index above.

## Rules

- **Never rewrite an accepted ADR.** If the decision changes, write a new ADR and set the old one to `superseded by ADR NNNN`. A fact that was wrong can get a dated erratum at the end (see 0001).
- **Records written after the fact say so** at the top, name their sources, and mark any reason that is a guess as "inferred". If the founder later recalls the real reason, add it as a dated erratum.
- An ADR records a decision; it does not explain how the code works. Link to the architecture or backend pages for that.

## Based on

- [Michael Nygard: Documenting Architecture Decisions](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions): context, decision, consequences; immutable records
- [MADR](https://adr.github.io/madr/): decision drivers, considered options, "Chosen option: …, because …", good and bad consequences
- [Joel Parker Henderson: ADR examples and guidance](https://github.com/joelparkerhenderson/architecture-decision-record)
