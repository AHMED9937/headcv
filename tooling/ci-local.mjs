// Runs what GitHub runs, in the same order, so a push brings no surprises.
//   .github/workflows/ci.yml       catalogs, typecheck, boundaries, test, build
//   .github/workflows/autofix.yml  knip and Biome: GitHub fixes and commits them, here they must already be clean
//   --docker                       also builds the image that "Build Docker Image" builds after a merge to main
// When GitHub fails on something this script passed, add that check here.
//
// Usage: pnpm ci:local [--docker]

import { execSync, spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const isWindows = process.platform === "win32";
// Vitest loads its runner twice from a lowercase drive letter (c:\) and then every suite fails.
const cwd = resolve(dirname(fileURLToPath(import.meta.url)), "..").replace(/^[a-z]:/, (drive) => drive.toUpperCase());
// On Windows, Vitest's worker threads can crash natively (0xC0000005) under load; worker processes do not.
const testArgs = isWindows ? " --concurrency=2 -- --pool=forks" : "";

const steps = [
	["Translation catalogs", "pnpm lingui:extract"],
	["Translation catalogs are committed", "git diff --exit-code -- apps/web/locales/en-US.po apps/web/locales/ar-SA.po"],
	["Typecheck", "pnpm typecheck"],
	["Boundaries", "pnpm exec turbo boundaries"],
	["Lint and format", "pnpm exec biome check ."],
	["Unused code and dependencies", "pnpm knip"],
	["Test", `pnpm exec turbo run test${testArgs}`],
	["Build", "pnpm build"],
];
if (process.argv.includes("--docker")) steps.push(["Docker image", "docker build --target runtime ."]);

// CI checks the commit, so say when the result also covers uncommitted edits.
const dirty = execSync("git status --porcelain --untracked-files=no", { cwd, encoding: "utf8" }).trim();
if (dirty) console.warn(`\n! Uncommitted changes are included in this run:\n${dirty}\n`);

const results = [];
for (const [name, command] of steps) {
	console.log(`\n=== ${name}: ${command}`);
	const started = Date.now();
	const { status } = spawnSync(command, { cwd, shell: true, stdio: "inherit" });
	const seconds = Math.round((Date.now() - started) / 1000);
	results.push(`${status === 0 ? "pass" : "FAIL"}  ${name} (${seconds}s)`);
	if (status !== 0) break;
}

console.log(`\n${results.join("\n")}`);
const failed = results.some((result) => result.startsWith("FAIL"));
console.log(failed ? "\nLocal CI failed: fix it before pushing." : "\nLocal CI passed.");
process.exit(failed ? 1 : 0);
