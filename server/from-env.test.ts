import { expect, it } from "vitest";
import { readDailyCalls } from "./from-env.ts";

it.each([[undefined, 100], ["", 100], ["0", 0], ["20", 20]])("reads GEMINI_DAILY_CALLS %j as %i", (value, calls) => {
  expect(readDailyCalls(value)).toBe(calls);
});
it.each(["20/day", "-1", "1.5", "many"])("refuses GEMINI_DAILY_CALLS %j instead of guessing", (value) => {
  expect(() => readDailyCalls(value)).toThrow("GEMINI_DAILY_CALLS");
});
