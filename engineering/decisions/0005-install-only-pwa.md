# ADR 0005: The web app can be installed, but has no service worker and no offline mode

- **Status:** accepted
- **Date:** 2026-05-15 (original project); recorded here on 2026-12-12
- **Deciders:** original project maintainers; kept by HeadCV

> Recorded after the fact from `docs/superpowers/specs/2026-05-15-manifest-only-pwa-design.md` (deleted on 2026-12-12; see git history). Checked against the code on 2026-12-12.

## Context and problem

The app used a generated service worker for offline support and caching. A service worker can serve old JavaScript after a deploy and can cache API answers or files it should not. HeadCV needs a network connection anyway, to save resumes and to sign in.

## Decision drivers

- Users always get the newest code after a deploy
- No cached private data in the browser
- Users can still add the app to their home screen

## Options considered

1. Keep the service worker with offline caching
2. Keep a service worker that does nothing
3. Keep only the install data (manifest, icons, meta tags) and no service worker

## Decision

Chosen option: **3, install data only**, because it keeps the app installable without the risks of stale code or cached private data.

## Consequences

- Good, because a deploy reaches every user on their next page load.
- Bad, because the app does not work offline.
- Do not add a service worker, `vite-plugin-pwa` or offline caching without a new ADR.
- The manifest lives in `apps/web/public/manifest.webmanifest`; install meta tags are in `apps/web/index.html`.
