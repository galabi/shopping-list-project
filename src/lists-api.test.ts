import { afterEach, expect, it, vi } from "vitest";
import { listsApi } from "./lists-api.ts";

afterEach(() => vi.unstubAllGlobals());
const answer = (status: number, body: string) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

it.each([
  [404, '{"error":"missing"}', "missing"],
  [409, '{"error":"full"}', "full"],
  [400, '{"error":"invalid"}', "invalid"],
  [413, '{"error":"invalid"}', "invalid"],
  [500, '{"error":"failed"}', "failed"],
  // An error page of the hosting service says nothing about the list, so it must not count as missing.
  [404, "<h1>Not found</h1>", "failed"],
  [200, "<h1>Welcome to the hotel wifi</h1>", "failed"],
])("reads status %i with %s as %s", async (status, body, kind) => {
  answer(status, body);
  await expect(listsApi.load("x")).rejects.toMatchObject({ kind });
});

it("reads a broken connection as failed", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("network"))));
  await expect(listsApi.load("x")).rejects.toMatchObject({ kind: "failed" });
});

it("reads how sorting went, and any trouble on the way as failed", async () => {
  answer(200, '{"outcome":"limit"}');
  expect(await listsApi.sort("L", false)).toBe("limit");
  answer(502, "<h1>Bad gateway</h1>");
  expect(await listsApi.sort("L", false)).toBe("failed");
  answer(200, '{"outcome":"done"}');
  await listsApi.sort("L", true);
  expect(vi.mocked(fetch).mock.calls[0]![0]).toBe("/api/lists/L/sort?again");
  answer(404, '{"error":"missing"}');
  expect(await listsApi.sort("L", false)).toBe("missing");
});

it("sends each change to its own address", async () => {
  answer(200, '{"items":[]}');
  await listsApi.send("L", { type: "add", products: [{ id: "1", name: "milk" }] });
  await listsApi.send("L", { type: "setDone", id: "1", done: true });
  await listsApi.send("L", { type: "move", id: "1", department: "Frozen" });
  await listsApi.send("L", { type: "delete", id: "1" });
  await listsApi.send("L", { type: "reorder", order: ["Frozen"] });
  expect(vi.mocked(fetch).mock.calls.map(([url, init]) => [init!.method, url, init!.body])).toEqual([
    ["POST", "/api/lists/L/items", '{"products":[{"id":"1","name":"milk"}]}'],
    ["PATCH", "/api/lists/L/items/1", '{"done":true}'],
    ["PATCH", "/api/lists/L/items/1", '{"department":"Frozen"}'],
    ["DELETE", "/api/lists/L/items/1", undefined],
    ["PUT", "/api/lists/L/order", '{"order":["Frozen"]}'],
  ]);
});
