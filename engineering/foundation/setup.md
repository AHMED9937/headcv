# Set up your development machine

> **Kind:** How-to · **For:** every developer · **Owner:** founder
> **Last verified:** 2026-12-12 on Windows 11, `main` at `a9d168b`. Every step was run on a fresh copy of the repo.

At the end of this guide you will have:

- HeadCV running at http://localhost:3000;
- your own local account, signed in;
- the full check suite passing, the same checks GitHub runs.

It takes about 30 minutes once the tools below are installed. The commands work in **Git Bash** and in **PowerShell** unless a step says otherwise.

## Before you start

| Tool | Version | Check with |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | 24 (CI and the Docker image use 24) | `node -v` |
| [pnpm](https://pnpm.io/) | 11.3.0 (pinned in `package.json` → `packageManager`) | `pnpm -v` |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | any recent version, running | `docker info` |
| [Git](https://git-scm.com/) (on Windows, Git for Windows includes Git Bash) | any recent version | `git --version` |

You also need access to the GitHub repository `AHMED9937/headcv`.

**Editor:** VS Code offers the recommended extensions when you open the repo: Biome, Tailwind CSS and TypeScript Native Preview. Accept them. Biome formats the code the same way the pre-commit hook does.

## 1. Get the code

```sh
git clone https://github.com/AHMED9937/headcv.git
cd headcv
```

## 2. Install pnpm and the dependencies

```sh
corepack enable
pnpm -v
pnpm install
```

`pnpm -v` must print `11.3.0`. `pnpm install` takes about one to two minutes and ends with `Done in …`.

If `corepack enable` fails with `EPERM: operation not permitted`, see [Troubleshooting](#troubleshooting).

## 3. Start the database

```sh
docker compose -f compose.dev.yml up -d postgres
docker compose -f compose.dev.yml ps
```

Wait until the `postgres` service shows `healthy`. It listens on `localhost:5432`, with user, password and database all `postgres`.

If you see `port is already allocated`, another Postgres is already using port 5432. See [Troubleshooting](#troubleshooting).

## 4. Create your `.env` file

The server reads settings from **one** file: `.env` in the repo root (see `packages/env/src/server.ts`). Create that file with exactly these four lines:

```sh
APP_URL="http://localhost:3000"
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/postgres"
AUTH_SECRET="paste-a-random-secret-here"
SIGNUP_ALLOWED_EMAIL_DOMAINS="*"
```

Make a random secret for `AUTH_SECRET` and paste it in:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

- `SIGNUP_ALLOWED_EMAIL_DOMAINS="*"` lets you sign up locally with any address, such as `you@example.test`. Without it, only Gmail, Outlook and iCloud addresses are accepted.
- `.env` is in `.gitignore`. Never commit it.
- `.env.example` lists every setting, but **do not copy it as it is**. It points at Docker-only hostnames (`postgres`, `seaweedfs`) and turns on S3 storage, so the app would fail to store files. Copy only the lines you need from it.

## 5. Start the app

```sh
pnpm dev
```

This starts three processes:

| Port | What | Notes |
| --- | --- | --- |
| 3000 | The web app (Vite) | Open this one. It forwards `/api` calls to port 3001. |
| 3001 | The API server (Hono) | It runs the database migrations each time it starts. |
| 3002 | The email preview (React Email) | Shows what the app's emails look like. |

You are ready when the terminal shows these lines (other lines appear between them):

```text
web:dev:   ➜  Local:   http://localhost:3000/
server:dev: Running database migrations...
server:dev: Database migrations completed
server:dev: 🚀 Up and running on http://localhost:3001
```

Now check both of these:

- Open http://localhost:3000. The home page loads. The very first load can take a minute or two while Vite prepares its files.
- Open http://localhost:3000/api/health. It shows `"status":"healthy"` for the database and for storage, and the storage type `"local"`. Uploads are saved in the `data/` folder.

**Harmless warnings.** You will see these. Ignore them:

- `serveStatic: root path '…apps\web\dist' is not found`: in production the server also serves the built web app; in development Vite does that.
- `Route file "…/routes/checkout/success.test.tsx" does not export a Route`: a test file sits inside the routes folder. It does not affect the app.

## 6. Create your local account

1. In the app, click sign up and use any email address, for example `you@example.test`, with any password.
2. No email is sent locally. The app prints the email in the `pnpm dev` terminal instead. Find the line that starts with `Verify Email http://localhost:3000/api/auth/verify-email?token=…`.
3. Copy that whole link into your browser. You are now signed in and see the **Resumes** dashboard.

## 7. Run the checks

Stop `pnpm dev` first (Ctrl+C), then run the same checks GitHub runs:

```sh
pnpm ci:local
```

This takes 5 to 10 minutes (about 5 on a quiet machine) and ends with `Local CI passed.`. It runs, in order:

1. translation catalogs;
2. typecheck;
3. workspace boundaries;
4. Biome lint and format;
5. unused code (knip);
6. all tests;
7. the production build.

Run nothing heavy at the same time, such as another install or build. A busy machine makes tests hit their 5-second timeout and fail for no real reason.

You are set up. Next: **[make your first change](first-change.md)**.

## Optional: turn on more features

Most work needs none of these. Add the settings to `.env` only when you work on that area, then restart `pnpm dev`. Each setting is described in `.env.example` and checked in `packages/env/src/server.ts`.

| To work on | Add to `.env` | Notes |
| --- | --- | --- |
| AI features (field buttons, ATS Score, job match, import) | `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, optional `AI_FALLBACK_MODEL` | Ask the team for a development key. Never use the production key. |
| The AI chat agent | the AI settings above, plus `REDIS_URL="redis://localhost:6379"` | Redis must be running (`compose.dev.yml` has none; for example `docker run -d -p 6379:6379 redis`). `ENCRYPTION_SECRET` is not needed: it only protects saved provider keys, which the app no longer uses. |
| S3-style file storage | start it with `docker compose -f compose.dev.yml up -d seaweedfs seaweedfs_create_bucket`, then set the `S3_*` lines with `S3_ENDPOINT="http://localhost:8333"` | Without the `S3_*` lines the app stores files in `data/`. |
| Payments | `DODO_PAYMENTS_*` and `DODO_PRODUCT_*` test-mode keys | Use test mode only. |
| Real emails | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | If any of these is missing, emails go to the terminal. |
| Google, GitHub, Apple or LinkedIn sign-in | that provider's `*_CLIENT_ID` and `*_CLIENT_SECRET` | The callback URL is `http://localhost:3000/api/auth/callback/<provider>`. |
| Prices in another currency | `GEO_COUNTRY="EG"` (or another country code) | On Vercel, the visitor's country decides. |

**Make your local account Pro.** Pro-only features (AI, unlimited resumes) need a paid plan. Sign-up already gave your account a free plan row, so turn it into an active monthly plan. Run this in **Git Bash**, because the quoting differs in PowerShell:

```sh
docker compose -f compose.dev.yml exec postgres psql -U postgres -c "update user_subscription set plan = 'monthly', status = 'active', current_period_end = now() + interval '30 days' where user_id = (select id from \"user\" where email = 'you@example.test');"
```

It prints `UPDATE 1`. Reload the app. If your Postgres is a different container (see Troubleshooting), use `docker exec <container-name> psql …` instead.

## Everyday commands

| Task | Command |
| --- | --- |
| Start everything | `pnpm dev` |
| Start only the web app (talks to an API already running on 3001) | `pnpm dev:web` |
| Run one package's tests | `pnpm --filter @headcv/api test` (or `web`, `server`, `@headcv/pdf`, …) |
| Run one test file | `cd apps/web` then `pnpm exec vitest run src/libs/locale-catalog.test.ts` |
| Typecheck everything | `pnpm typecheck` |
| Lint without changing files | `pnpm exec biome check .` |
| Lint and **fix** files | `pnpm check` (it rewrites files) |
| Update translation catalogs | `pnpm lingui:extract` |
| Create a migration after a schema change | `pnpm db:generate` |
| Browse the database | `npx @dotenvx/dotenvx run -f .env -- pnpm db:studio` |
| Everything GitHub checks | `pnpm ci:local` (add `--docker` when dependencies or the Dockerfile change) |

Migrations run automatically when the server starts, here and in production. You rarely need `pnpm db:migrate`. If you do, run it like `db:studio` above. Drizzle Kit does not read `.env` by itself, so `dotenvx` loads it for that one command.

## Troubleshooting

| What you see | Why | Fix |
| --- | --- | --- |
| `corepack enable` fails with `EPERM: operation not permitted` | Corepack needs to write into `C:\Program Files\nodejs`. | Run the terminal **as administrator** once for `corepack enable`. Or install pnpm directly with `npm install -g pnpm@11.3.0`. Either way, `pnpm -v` must print `11.3.0`. |
| `docker compose … up` says `port is already allocated` for 5432 | Another Postgres container already uses the port. | Run `docker ps` to find it. If it is a Postgres with user and password `postgres`, just use it: your `.env` works unchanged. Otherwise stop it with `docker stop <name>`. A failed `up` leaves a container in the `Created` state; remove it with `docker compose -f compose.dev.yml rm postgres`. |
| Sign-in fails, and the server log shows `Failed to decrypt private key` (Better Auth) | The database was first used with a **different** `AUTH_SECRET`. Better Auth stores signing keys encrypted with that secret. | Use the same `AUTH_SECRET` that database was created with. Or use a fresh database. On **your own local** database only, you can delete the old keys: `delete from jwks;`. They are recreated with your secret. |
| Sign-up says `Please use an email from a trusted provider` | `SIGNUP_ALLOWED_EMAIL_DOMAINS` is not set. | Add `SIGNUP_ALLOWED_EMAIL_DOMAINS="*"` to `.env` and restart. |
| `/api/health` shows storage errors mentioning `seaweedfs` | You copied the `S3_*` lines from `.env.example`. | Delete the `S3_*` lines to use local storage, or start SeaweedFS and point `S3_ENDPOINT` at `http://localhost:8333`. |
| `Database migrations failed` when the server starts | Postgres is not running, or `DATABASE_URL` is wrong. | Check `docker compose -f compose.dev.yml ps`, and check that `DATABASE_URL` uses `localhost`, not `postgres`. |
| Port 3000 or 3001 is already in use | Another dev server is running, maybe from another copy of the repo. | Stop it. To run on other ports, set them in the terminal, not in `.env`: Vite reads ports only from the terminal. In Git Bash: `PORT=3100 SERVER_PORT=3101 APP_URL=http://localhost:3100 pnpm dev`. |
| A port stays busy after you stop `pnpm dev` | A child process kept running. | Windows: run `netstat -ano \| findstr :3002` (use the busy port) to get the process ID, then `taskkill /PID <id> /F`. |
| **Every** test file fails with `Vitest failed to find the current suite` | The terminal's path starts with a lowercase drive letter (`c:\…`). Vitest then loads twice. | `cd` into the repo with an uppercase `C:\` and run again. `pnpm ci:local` fixes this by itself. |
| Tests crash with exit code `-1073741819` (`0xC0000005`) on Windows | Vitest's thread workers can crash on Windows when the machine is busy. | Run with `--pool=forks`, for example `pnpm exec vitest run --pool=forks`. `pnpm ci:local` already does. |
| Tests time out after 5 seconds, but pass when run alone | The machine is busy: another install, build, dev server or CI run. | Stop the other work and run again. |

## Based on

- [GitHub: "Scripts to Rule Them All"](https://github.blog/engineering/engineering-principles/scripts-to-rule-them-all/): one known way to set up any repo, right after cloning
- [Diátaxis: how-to guides](https://diataxis.fr/how-to-guides/): goal first, action only, link out for background
- [Google documentation best practices](https://google.github.io/styleguide/docguide/best_practices.html): one source of truth; delete duplicates
- [Twelve-Factor App: Config](https://12factor.net/config): settings live in the environment, never in the code
- Team practice: the setup was re-run end to end on 2026-12-12, and every trap in Troubleshooting was hit for real or is recorded from earlier work on this repo.
