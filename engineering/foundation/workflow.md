# How we work: from a branch to production

> **Kind:** How-to · **For:** every developer · **Owner:** founder
> **Last verified:** 2026-12-12 against `.github/workflows/`, `tooling/ci-local.mjs`, `lefthook.yml` and `commitlint.config.cjs` on `main` at `a9d168b`.

This page takes one change from the start to production, in order. Every step lists the rules for it and the traps that most often break CI.

**The short version:**

1. Branch from fresh `main`.
2. Make one small change, with its tests.
3. Commit as `type(scope): summary`.
4. Run `pnpm ci:local` until it passes.
5. Push and open a pull request using the template.
6. Get a review.
7. The owner merges. **The merge is the production deploy.**

## 1. Start from fresh `main`

```sh
git fetch origin
git switch -c feat/short-name origin/main
```

Name the branch after the kind of change:

| Prefix | Use for | Real example |
| --- | --- | --- |
| `feat/` | a new feature or a visible change | `feat/pricing-numbers` |
| `fix/` | a bug fix | `fix/trial-pass-once-only` |
| `hotfix/` | an urgent fix for production | |
| `refactor/` | changing code without changing behaviour | |
| `docs/` | documentation only | `docs/engineering-foundation` |
| `chore/` | tooling, dependencies, clean-up | |

**When several people or AI agents work at once,** give each task its own folder (a git worktree) so nobody changes files under someone else:

```sh
git worktree add ../CV_SaaS_Genration-worktrees/short-name -b feat/short-name origin/main
```

In a shared folder, always stage files by name (`git add path/to/file`). Never use `git add -A`, `git commit -a` or `git stash`: they can pick up or hide someone else's work.

## 2. Keep the change small

A small pull request is reviewed faster and more carefully, and is easier to undo.

- **One purpose per pull request.** A refactor and a feature go in two pull requests.
- **Split big work into a stack.** Open the pull requests one on top of the other, and write the merge order in each description: "Sprint 2 of 5, stacked on #48".
- **No extra scope.** If you find another problem, note it and fix it in its own pull request.

## 3. Write the tests in the same pull request

The pull request that changes the code also proves it works:

- **Unit or API tests** for the logic. Every user-scoped endpoint also gets the security cases: signed out → `401`, someone else's data → `403` or `404`, too many requests → `429`.
- **Component tests** for UI. Find elements the way a user does: by role, label or text. Avoid CSS classes and test IDs.
- **A bug fix comes with a test** that fails before the fix and passes after it.
- **No skipped tests and no retrying into green.** A flaky test is a failing test: fix the test or fix the code.

## 4. Check the things that most often break CI

| If your change… | Also do this | Otherwise |
| --- | --- | --- |
| adds or changes text users see | Run `pnpm lingui:extract`. Add the Arabic in `apps/web/locales/ar-SA.po`. If you change the text of a message that has an explicit `id`, give it a **new** `id`. | CI fails "Check Translation Catalogs" or the Arabic catalog test, or old English text ships. |
| adds an environment variable | Add it to `packages/env/src/server.ts`, to `globalEnv` in `turbo.json`, to `.env.example`, and to the Vercel project settings. | The variable is silently `undefined` at runtime: Turborepo drops variables that `turbo.json` does not list. |
| changes the database schema | Edit `packages/db/src/schema/*`, run `pnpm db:generate`, read the generated SQL, and commit the new files in `migrations/`. | The migration is missing. Migrations run automatically when the server starts, in production too, so review them carefully. |
| imports code from another package | Import through the package's public name, for example `@headcv/utils/style`, never from its `src` folder. | `turbo boundaries` or Biome fails. |
| adds a helper or a dependency | Do not export helpers that only one file uses. Remove dependencies you stop using. | knip fails ("unused export" or "unused dependency"). |
| changes how something works | Update the docs page that describes it, in the same pull request. | The docs lie to the next developer. |

## 5. Commit

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), and the commit hook enforces it:

```text
type(scope): what changed, in lowercase
```

- **type**: `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `chore`, `build`, `ci`, `style` or `revert`.
- **scope**: the area, for example `builder`, `billing`, `auth`, `pdf` or `dashboard`.
- **summary**: start with a lowercase verb, and keep the whole line under 100 characters.

Real examples from this repo:

```text
feat(builder): add AI edit buttons under every resume text field
fix(ui): touch and narrow-screen polish for gallery, settings and popovers
perf(deploy): reduce Vercel resource usage
```

Two hooks run on every commit (`lefthook.yml`):

- **pre-commit**: Biome checks and fixes the staged files, then re-stages the fixed files.
- **commit-msg**: commitlint refuses a message that does not follow the format above.

## 6. Run local CI before you push

```sh
pnpm ci:local
```

It runs what GitHub runs, in the same order (`tooling/ci-local.mjs`):

1. the translation catalogs;
2. typecheck;
3. workspace boundaries;
4. Biome;
5. knip;
6. all tests;
7. the production build.

It takes 5 to 10 minutes and must end with `Local CI passed.`.

- Add `--docker` when you change dependencies, `pnpm-lock.yaml` or the `Dockerfile`. GitHub builds the Docker image after every merge.
- Run nothing heavy at the same time. A busy machine makes tests time out for no real reason.
- **If GitHub fails on something local CI passed,** add that check to `tooling/ci-local.mjs` in the same pull request, so local CI catches it next time.

## 7. Push and open the pull request

```sh
git push -u origin feat/short-name
gh pr create
```

- **Title:** the same format as a commit message, for example `feat(billing): limit the free plan to one resume`.
- **Description:** the template fills itself in. It has five sections: **What**, **Why**, **How**, **Security** and **Proof**. A good description says what changed and why. "Fix bug" is not enough. The description stays in the history, so write it for the developer who reads it a year from now.
- **For UI changes,** add screenshots in English and in Arabic.

GitHub then runs:

| Check | What it does |
| --- | --- |
| `ci` | The translation catalogs, typecheck, boundaries, tests and build (`.github/workflows/ci.yml`). |
| `autofix.ci` | Runs knip and Biome and, if anything needs fixing, **pushes a fix commit to your branch**. If it does, pull before you push again. Clean local CI means autofix has nothing to do. |
| Vercel preview | Deploys your branch to its own **public** URL, with its own copy of the database (a Neon branch named `preview/<your-branch>`). The database copy is deleted when the pull request closes (`.github/workflows/neon-cleanup.yml`). |

Use the preview to test your change for real. The URL is public, so never put secrets or real personal data into it.

## 8. Review

- **Reviewers** check the design, that it works, complexity, tests, naming, comments and docs. Most of all they ask: "Is the code healthier after this change?"
- **Authors** answer every comment, either by changing the code or by explaining in the thread. If a reviewer had to ask what code does, make the code clearer instead of only answering.
- Keep working while you wait: start your next small pull request.

## 9. Merge, which is the deploy

**Only the owner merges.** A merge into `main` deploys to every user:

- Vercel builds and deploys production.
- The build runs any new database migrations as its last step. If one fails, the deploy fails and the old version stays live.
- GitHub also runs `ci` and `autofix.ci` again, syncs translations with Crowdin, and builds the Docker image.

Merge only when every check is green. The repo uses merge commits.

After the merge, open the production site and try the change. If production breaks, the fastest fix is to revert the merge in a new pull request (`git revert -m 1 <merge-commit>`). The [runbooks](../runbooks/README.md) cover rolling back and what to do next.

## Working with AI coding tools

AI tools read [`AGENTS.md`](../../AGENTS.md); `CLAUDE.md` points to it. Code written with an AI follows exactly the same rules: small pull requests, tests, local CI, the template and review. The author is responsible for every line, whoever typed it.

## Based on

- [Google engineering practices: small CLs](https://google.github.io/eng-practices/review/developer/small-cls.html) and [writing good CL descriptions](https://google.github.io/eng-practices/review/developer/cl-descriptions.html)
- [Google engineering practices: what to look for in a code review](https://google.github.io/eng-practices/review/reviewer/looking-for.html)
- [GitHub Docs: helping others review your changes](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/getting-started/helping-others-review-your-changes)
- [Conventional Commits](https://www.conventionalcommits.org/)
- [DORA](https://dora.dev/): small, frequent changes make delivery faster *and* more stable
- Team practice: the PR sections are taken from this repo's own recent pull requests (#49, #53), and the CI traps are the real failures recorded in `tooling/ci-local.mjs`
