import { expect, it, vi } from "vitest";
import { announcer } from "./announce.ts";

const answers = (...statuses: number[]) => vi.fn<typeof fetch>(async () => new Response("", { status: statuses.shift() ?? 202 }));

it("tries once more when an announcement fails, so other phones do not keep an old list", async () => {
  const fetch = answers(503, 202);
  await announcer("http://db", "key", { fetch, pause: 1 })("list", "page");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("gives up after the second failure", async () => {
  const fetch = answers(503, 503);
  await expect(announcer("http://db", "key", { fetch, pause: 1 })("list", null)).rejects.toThrow("503");
  expect(fetch).toHaveBeenCalledTimes(2);
});
