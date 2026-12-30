import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";
import { afterAll, beforeEach, expect, it } from "vitest";
import { DEPARTMENTS } from "../shared/departments.ts";
import { MAX_ITEMS } from "../shared/list.ts";
import { subscribeToList } from "../src/live.ts";
import { announcer } from "./announce.ts";
import { supabaseListsDb } from "./lists-db.ts";

const env = loadEnv("development", process.cwd(), "");
const url = env.SUPABASE_URL ?? "";
// These tests create and delete rows, so they refuse to touch anything but the local database.
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error("SUPABASE_URL must be the local Supabase");

const db = supabaseListsDb(url, env.SUPABASE_SECRET_KEY!);
const admin = createClient(url, env.SUPABASE_SECRET_KEY!);
const created: string[] = [];
let list: string;
async function newList() {
  const id = randomBytes(16).toString("base64url");
  await db.createList(id);
  created.push(id);
  return id;
}
const product = (name: string) => ({ id: randomUUID(), name });
const names = async (id: string) => (await db.getList(id))?.items.map((item) => item.name);

beforeEach(async () => {
  list = await newList();
});
afterAll(async () => {
  await admin.from("lists").delete().in("id", created);
  await admin.from("gemini_calls").delete().eq("model", "db-test");
});

it("keeps the typed order, also across separate adds and later changes", async () => {
  const first = ["z", "a", "crème", "m"].map(product);
  await db.addItems(list, first);
  await db.addItems(list, [product("last")]);
  await db.setDone(list, first[0]!.id, true);
  expect(await names(list)).toEqual(["z", "a", "crème", "m", "last"]);
});

it("tells an empty list from a missing one", async () => {
  expect(await db.getList(list)).toEqual({ items: [], order: DEPARTMENTS });
  expect(await db.getList("A".repeat(22))).toBeNull();
  expect(await db.addItems("A".repeat(22), [product("x")])).toBe("missing");
});

it("checks, moves and deletes only the chosen product", async () => {
  const [a, b] = [product("a"), product("b")];
  await db.addItems(list, [a, b]);
  await db.setDone(list, a.id, true);
  await db.move(list, a.id, "Frozen");
  expect((await db.getList(list))?.items).toMatchObject([
    { name: "a", done: true, placement: "Frozen", placedBy: "person" },
    { name: "b", done: false, placement: "Unsorted", placedBy: "nobody" },
  ]);
  await db.deleteItem(list, a.id);
  expect(await names(list)).toEqual(["b"]);
});

it("does not let one list change a product of another", async () => {
  const mine = product("mine");
  await db.addItems(list, [mine]);
  const other = await newList();
  await db.setDone(other, mine.id, true);
  await db.move(other, mine.id, "Baby");
  await db.deleteItem(other, mine.id);
  await db.addItems(other, [{ id: mine.id, name: "taken over" }]);
  expect((await db.getList(list))?.items).toMatchObject([{ name: "mine", done: false, placement: "Unsorted" }]);
  expect(await names(other)).toEqual([]);
});

it("adds nothing twice when a request is repeated", async () => {
  const products = [product("a"), product("b")];
  await db.addItems(list, products);
  expect(await db.addItems(list, products)).toBe("ok");
  expect(await names(list)).toEqual(["a", "b"]);
});

it("holds the limit when two phones add at the same moment", async () => {
  const batch = () => Array.from({ length: MAX_ITEMS * 0.75 }, () => product("x"));
  const results = await Promise.all([db.addItems(list, batch()), db.addItems(list, batch())]);
  expect(results.sort()).toEqual(["full", "ok"]);
  expect(await names(list)).toHaveLength(MAX_ITEMS * 0.75);
});

it("saves the order of departments for one list only (D5)", async () => {
  const order = [...DEPARTMENTS].reverse();
  await db.setOrder(list, order);
  expect((await db.getList(list))?.order).toEqual(order);
  expect((await db.getList(await newList()))?.order).toEqual(DEPARTMENTS);
});

it("tells another phone within 2 seconds, but not the page that made the change (D2)", async () => {
  const heard: string[] = [];
  const settings = { url, key: env.SUPABASE_PUBLISHABLE_KEY! };
  const listen = (id: string, page: string) =>
    new Promise<() => void>((resolve) => {
      const stop = subscribeToList(settings, id, page, {
        onChange: () => void heard.push(page),
        onLive: (live) => live && resolve(stop),
      });
    });
  const stops = await Promise.all([listen(list, "mine"), listen(list, "theirs"), listen(await newList(), "other list")]);
  const started = Date.now();
  await announcer(url, env.SUPABASE_SECRET_KEY!)(list, "mine");
  await expect.poll(() => heard, { timeout: 2000, interval: 10 }).toEqual(["theirs"]);
  console.log(`Heard after ${Date.now() - started} ms`);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(heard).toEqual(["theirs"]);
  for (const stop of stops) stop();
});

const claim = (id = list, dailyCalls = 1_000_000, again = false) => db.claimProducts(id, "db-test", dailyCalls, again);
const done = (placements: { id: string; department: "Frozen" | null }[]) => ({ outcome: "ok" as const, duration: 5, placements });

it("sorts products once, and does not ask again when Gemini was unsure", async () => {
  const [peas, odd] = [product("peas"), product("???")];
  expect(await claim()).toEqual({ status: "nothing" });
  await db.addItems(list, [peas, odd]);
  const first = await claim();
  if (first.status !== "ok") throw new Error(first.status);
  expect(first.products).toEqual([peas, odd]);
  // A second phone must not pay for the same question.
  expect(await claim()).toEqual({ status: "busy" });
  await db.finishCall(list, first.call, [peas.id, odd.id], done([{ id: peas.id, department: "Frozen" }, { id: odd.id, department: null }]));
  expect((await db.getList(list))?.items).toMatchObject([
    { placement: "Frozen", placedBy: "gemini" },
    { placement: "Unsorted", placedBy: "gemini" },
  ]);
  expect(await claim()).toEqual({ status: "nothing" });
});

it("saves a partial answer and lets the skipped product be asked about again", async () => {
  const [peas, skipped] = [product("peas"), product("skipped")];
  await db.addItems(list, [peas, skipped]);
  const first = await claim();
  if (first.status !== "ok") throw new Error(first.status);
  await db.finishCall(list, first.call, [peas.id, skipped.id], { outcome: "bad_answer", duration: 5, placements: [{ id: peas.id, department: "Frozen" }] });
  expect(await claim()).toMatchObject({ status: "ok", products: [skipped] });
});

it("lets a person win over an answer that arrives later (PLAN)", async () => {
  const peas = product("peas");
  await db.addItems(list, [peas]);
  const first = await claim();
  if (first.status !== "ok") throw new Error(first.status);
  await db.move(list, peas.id, "Baby");
  await db.finishCall(list, first.call, [peas.id], done([{ id: peas.id, department: "Frozen" }]));
  expect((await db.getList(list))?.items).toMatchObject([{ placement: "Baby", placedBy: "person" }]);
});

it("frees products after a failure, 50 at a time, and stops at the daily limit", async () => {
  await db.addItems(list, Array.from({ length: 60 }, (_, i) => product(`p${i}`)));
  const first = await claim();
  if (first.status !== "ok") throw new Error(first.status);
  expect(first.products).toHaveLength(50);
  const ids = first.products.map(({ id }) => id);
  await db.finishCall(list, first.call, ids, { outcome: "rate_limit", duration: 1, placements: [] });
  expect(await claim(list, 0)).toEqual({ status: "limit" });
  expect(await claim()).toMatchObject({ status: "ok", products: first.products });
  expect(await claim("A".repeat(22))).toEqual({ status: "missing" });
});

it("stops after two tries, whichever phones made them, until a person asks again", async () => {
  const peas = product("peas");
  await db.addItems(list, [peas]);
  const failed = async () => (await db.getList(list))!.items[0]!.sortFailed ?? false;
  for (const expected of [false, true]) {
    const attempt = await claim();
    if (attempt.status !== "ok") throw new Error(attempt.status);
    expect(await failed()).toBe(false);
    await db.finishCall(list, attempt.call, [peas.id], { outcome: "error", duration: 1, placements: [] });
    expect(await failed()).toBe(expected);
  }
  expect(await claim()).toEqual({ status: "nothing" });
  expect(await claim(list, 1_000_000, true)).toMatchObject({ status: "ok", products: [peas] });
  expect(await failed()).toBe(false);
});

it("does not count a try against the product when Google's daily quota was used up", async () => {
  const peas = product("peas");
  await db.addItems(list, [peas]);
  for (let i = 0; i < 3; i++) {
    const attempt = await claim();
    if (attempt.status !== "ok") throw new Error(attempt.status);
    await db.finishCall(list, attempt.call, [peas.id], { outcome: "quota", duration: 1, placements: [] });
  }
  expect((await db.getList(list))!.items[0]!.sortFailed).toBeUndefined();
});

it("shows and gives nothing to the browser's public key (SPEC section 7)", async () => {
  await db.addItems(list, [product("private")]);
  const browser = createClient(url, env.SUPABASE_PUBLISHABLE_KEY!);
  for (const table of ["lists", "items", "gemini_calls"]) {
    const read = await browser.from(table).select();
    expect(read.data ?? []).toEqual([]);
    expect(read.error).not.toBeNull();
  }
  expect((await browser.from("lists").insert({ id: "B".repeat(22) })).error).not.toBeNull();
  expect((await browser.rpc("add_items", { p_list_id: list, p_items: [], p_max: 9 })).error).not.toBeNull();
});
