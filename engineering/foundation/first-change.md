# Your first change

> **Kind:** Tutorial · **For:** every new developer · **Owner:** founder
> **Last verified:** 2026-12-12 on Windows 11, `main` at `a9d168b`. Every command, page and output below came from a real run.

You will add one short line of text to the Resumes dashboard. You will see it in English, translate it into Arabic, see it in Arabic, and commit it the way the team does. Then you will throw it away. Nothing is pushed.

It takes about 20 minutes.

**Before you start:** finish [Set up your machine](setup.md). `pnpm dev` must be running, and you must be signed in to your local account at http://localhost:3000.

## Step 1: Make a practice branch

Open a second terminal in the repo folder:

```sh
git switch -c practice/first-change
```

You see `Switched to a new branch 'practice/first-change'`.

## Step 2: Look at the page you will change

Open http://localhost:3000/dashboard/resumes. At the top is a white bar with an icon and the word **Resumes**.

## Step 3: Add the line

Open `apps/web/src/routes/dashboard/resumes/index.tsx` and find this part:

```tsx
<span className="font-semibold text-lg">
	<Trans>Resumes</Trans>
</span>
```

Add three lines right after it, so it reads:

```tsx
<span className="font-semibold text-lg">
	<Trans>Resumes</Trans>
</span>
<span className="text-muted-foreground text-sm">
	<Trans>Everything you have saved</Trans>
</span>
```

Save the file and look at the browser. Without a reload, **Everything you have saved** appears in grey next to **Resumes**.

## Step 4: Switch the app to Arabic

In the app, click your name at the top right, then **Language → Arabic**.

The whole page flips to right-to-left and the menus are in Arabic. The heading reads **السير الذاتية**, but your new line is still in English: **Everything you have saved**.

That is the bug this tutorial teaches you to avoid. An Arabic user would see English text. Switch the language back to English for now.

## Step 5: Add the text to the translation catalogs

In the second terminal:

```sh
pnpm lingui:extract
```

It ends with a table like this:

```text
│ Language       │ Total count │ Missing │
│ en-US (source) │    1207     │    -    │
│ ar-SA          │    1207     │    1    │
```

`Missing 1` is your new line: it has no Arabic yet. The command added it to both catalog files, `apps/web/locales/en-US.po` and `apps/web/locales/ar-SA.po`. Your counts may differ.

## Step 6: Watch the test catch the missing Arabic

```sh
cd apps/web
pnpm exec vitest run src/libs/locale-catalog.test.ts
```

The test fails:

```text
 FAIL  |web| src/libs/locale-catalog.test.ts > Arabic catalog > translates every message the app uses
AssertionError: expected [ 'Everything you have saved' ] to deeply equal []
```

Good: this test runs on GitHub for every pull request, so missing Arabic can never reach users.

If **every** test fails with `Vitest failed to find the current suite`, your path starts with a lowercase `c:\`. See [Troubleshooting](setup.md#troubleshooting).

## Step 7: Translate it

Open `apps/web/locales/ar-SA.po` and search for `Everything you have saved`. You find:

```po
#: src/routes/dashboard/resumes/index.tsx
msgid "Everything you have saved"
msgstr ""
```

Put the Arabic between the empty quotes:

```po
msgstr "كل ما حفظته"
```

Save. Switch the app to Arabic again. Your line now reads **كل ما حفظته**, next to **السير الذاتية**.

## Step 8: Run the test again

```sh
pnpm exec vitest run src/libs/locale-catalog.test.ts
```

It passes: `Tests  1 passed (1)`.

## Step 9: Commit it

Go back to the repo root and stage exactly your three files:

```sh
cd ../..
git add apps/web/src/routes/dashboard/resumes/index.tsx apps/web/locales/en-US.po apps/web/locales/ar-SA.po
```

First, try a commit message that does not follow the team's format:

```sh
git commit -m "added subtitle"
```

The commit is refused:

```text
✖   subject may not be empty [subject-empty]
✖   type may not be empty [type-empty]
```

Now use the team's format, `type(scope): what changed`:

```sh
git commit -m "feat(dashboard): add a subtitle under the resumes heading"
```

This time two checks run and pass, and the commit is made:

```text
✔️ lint and format
✔️ commitlint
[practice/first-change 7700a84] feat(dashboard): add a subtitle under the resumes heading
```

## Step 10: Clean up

This was practice, so throw it away:

```sh
git switch main
git branch -D practice/first-change
```

The line disappears from the dashboard.

## What you just did

- You edited a page and saw it update live.
- You found a missing translation the way a user would, in the Arabic page.
- You used `pnpm lingui:extract` and the Arabic catalog test, the same pair that GitHub checks on every pull request.
- You passed the two commit hooks: Biome (lint and format) and commitlint (message format).

Next, read **[How we work](workflow.md)** to learn how a real change goes from a branch to production.

## Based on

- [Diátaxis: tutorials](https://diataxis.fr/tutorials/): a lesson with a visible result at every step, expected output shown, and minimal explanation
- [Conventional Commits](https://www.conventionalcommits.org/): the `type(scope): summary` format that commitlint enforces (`commitlint.config.cjs`)
- Team practice: missing Arabic and out-of-date catalogs are the most common reason this repo's CI fails
