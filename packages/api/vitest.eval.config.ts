import { fileURLToPath } from "node:url";
// @boundaries-ignore root shared Vitest config
import { createVitestProjectConfig } from "../../vitest.shared";

const config = createVitestProjectConfig({
	name: "@headcv/api eval",
	dirname: fileURLToPath(new URL(".", import.meta.url)),
});

/** The AI accuracy evaluation (src/**\/*.eval.ts): real model calls that cost money, so never part of `test`. */
export default {
	...config,
	test: { ...config.test, include: ["src/**/*.eval.ts"], testTimeout: 180_000 },
};
