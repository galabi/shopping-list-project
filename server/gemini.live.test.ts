import { readFileSync } from "node:fs";
import { loadEnv } from "vite";
import { expect, it } from "vitest";
import { UNSORTED } from "../shared/departments.ts";
import { DEFAULT_MODEL } from "./from-env.ts";
import { geminiClassifier } from "./gemini.ts";

// Criteria D1 and D3 in docs/SPEC.md, against the real Gemini. Each run is three calls from the daily quota.
const env = loadEnv("development", process.cwd(), "");
const key = env.GEMINI_API_KEY;
if (!key) throw new Error("GEMINI_API_KEY is not set in .env");
const model = env.GEMINI_MODEL || DEFAULT_MODEL;
const list = readFileSync(new URL("../docs/TEST-PRODUCTS.md", import.meta.url), "utf8");
const expected = [...list.matchAll(/^\| \d+ \| (.+?) \| (.+?) \|/gm)].map(([, name, department]) => ({ name: name!, department }));

it.each([1, 2, 3])("sorts at least 18 of 20 products within 5 seconds, run %i", { timeout: 15_000 }, async (run) => {
  expect(expected).toHaveLength(20);
  const started = Date.now();
  const { departments, tokens } = await geminiClassifier({ key, model })(expected.map(({ name }) => name));
  const seconds = (Date.now() - started) / 1000;
  const wrong = expected.flatMap(({ name, department }, i) =>
    departments[i] === department ? [] : [`${name}: ${departments[i] ?? UNSORTED}, expected ${department}`],
  );
  console.log(`Run ${run}, ${model}: ${20 - wrong.length} of 20 in ${seconds} s, ${tokens.input} + ${tokens.output} tokens`, wrong);
  expect(20 - wrong.length).toBeGreaterThanOrEqual(18);
  expect(seconds).toBeLessThan(5);
});
