import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Change, changeList, type Item, MAX_ITEMS } from "../shared/list.ts";
import { createListStore } from "./list-store.ts";
import { ListError, type ListsApi } from "./lists-api.ts";

type Mode = "ok" | "down" | "lose reply" | "missing" | "full" | "invalid" | "hang";

/** A server that saves for real, and can fail in the ways a weak connection does. */
function fakeServer(initial: Item[] = []) {
  const server = { items: initial, mode: "ok" as Mode, sent: [] as Change[], created: 0 };
  async function answer<T>(work: () => T): Promise<T> {
    const { mode } = server;
    if (mode === "hang") return new Promise(() => {});
    if (mode === "down") throw new ListError("failed");
    if (mode === "missing" || mode === "full" || mode === "invalid") throw new ListError(mode);
    const result = work();
    if (mode === "lose reply") throw new ListError("failed");
    return result;
  }
  const api: ListsApi = {
    createList: () => answer(() => `list-${(server.created += 1)}`),
    load: () => answer(() => server.items),
    send: (_id, change) =>
      answer(() => {
        server.sent.push(change);
        // Like the database: an id that is already there is not added again.
        const fresh = (id: string) => !server.items.some((item) => item.id === id);
        server.items = changeList(
          server.items,
          change.type === "add" ? { ...change, products: change.products.filter(({ id }) => fresh(id)) } : change,
        );
        return server.items;
      }),
  };
  return { server, api };
}

const item = (id: string, over: Partial<Item> = {}): Item => ({ id, name: id, placement: "Unsorted", placedBy: "nobody", done: false, ...over });
const names = (items: Item[]) => items.map(({ name }) => name);
const soon = () => vi.advanceTimersByTimeAsync(0);
const later = (seconds = 60) => vi.advanceTimersByTimeAsync(seconds * 1000);

async function open(initial: Item[] = []) {
  const { server, api } = fakeServer(initial);
  const store = createListStore(api, "list");
  store.refresh();
  await soon();
  return { server, store };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("opening a list", () => {
  it("loads it", async () => {
    const { store } = await open([item("milk")]);
    expect(store.getState()).toMatchObject({ status: "ready", items: [item("milk")], trouble: null });
  });

  it("tells a missing list from a server that cannot be reached, and opens it once it can", async () => {
    const { server, api } = fakeServer([item("milk")]);
    server.mode = "down";
    const store = createListStore(api, "list");
    store.refresh();
    await soon();
    expect(store.getState().status).toBe("unreachable");
    server.mode = "ok";
    await later();
    expect(store.getState().status).toBe("ready");

    server.mode = "missing";
    store.refresh();
    await soon();
    expect(store.getState().status).toBe("missing");
  });

  it("keeps a list on screen when an update fails, but says it may be old, and keeps trying", async () => {
    const { server, store } = await open([item("milk")]);
    server.items = [...server.items, item("rice")];
    server.mode = "down";
    store.refresh();
    await soon();
    expect(store.getState()).toMatchObject({ status: "ready", items: [item("milk")], trouble: "outdated" });
    server.mode = "ok";
    await later();
    expect(names(store.getState().items)).toEqual(["milk", "rice"]);
    expect(store.getState().trouble).toBeNull();
  });
});

describe("a new list", () => {
  it("is created only when the first product is added", async () => {
    const { server, api } = fakeServer();
    const onCreated = vi.fn();
    const store = createListStore(api, null, onCreated);
    store.refresh();
    await soon();
    expect(server.created).toBe(0);
    store.add(["milk"]);
    await soon();
    expect(onCreated).toHaveBeenCalledExactlyOnceWith("list-1");
    expect(names(server.items)).toEqual(["milk"]);
  });

  it("is not created by checking a product whose add has not been saved", async () => {
    const { server, api } = fakeServer();
    server.mode = "down";
    const store = createListStore(api, null);
    store.add(["milk"]);
    store.change({ type: "setDone", id: store.getState().items[0]!.id, done: true });
    await later();
    expect(server.created).toBe(0);
    server.mode = "ok";
    await later();
    expect(server.created).toBe(1);
    expect(server.items).toMatchObject([{ name: "milk", done: true }]);
  });
});

describe("saving on a weak connection", () => {
  it("shows a change at once and never flashes back while others wait", async () => {
    const { store } = await open([item("a"), item("b")]);
    const seen: string[] = [];
    store.subscribe(() => seen.push(store.getState().items.map((i) => i.id + (i.done ? "x" : "")).join()));
    store.change({ type: "setDone", id: "a", done: true });
    store.change({ type: "delete", id: "b" });
    await soon();
    expect(new Set(seen)).toEqual(new Set(["ax,b", "ax"]));
  });

  it("keeps a failed change on screen, counts it, and saves it when the server is back", async () => {
    const { server, store } = await open([item("a")]);
    server.mode = "down";
    store.change({ type: "setDone", id: "a", done: true });
    store.add(["milk"]);
    await soon();
    expect(store.getState()).toMatchObject({ trouble: "unsaved", waiting: 2 });
    expect(store.getState().items).toMatchObject([{ id: "a", done: true }, { name: "milk" }]);
    server.mode = "ok";
    await later();
    expect(store.getState()).toMatchObject({ trouble: null, waiting: 0 });
    expect(server.items).toEqual(store.getState().items);
  });

  it("adds a product once when it was saved but the reply was lost", async () => {
    const { server, store } = await open();
    server.mode = "lose reply";
    store.add(["milk"]);
    await later();
    server.mode = "ok";
    await later();
    expect(server.sent.length).toBeGreaterThan(1);
    expect(names(server.items)).toEqual(["milk"]);
    expect(names(store.getState().items)).toEqual(["milk"]);
  });

  it("does not ask to repeat a check that was saved", async () => {
    const { server, store } = await open([item("a")]);
    server.mode = "lose reply";
    store.change({ type: "setDone", id: "a", done: true });
    await soon();
    server.mode = "ok";
    await later();
    expect(store.getState()).toMatchObject({ trouble: null, problem: null, items: [{ done: true }] });
  });

  it("saves changes in the order they were made, the last one last", async () => {
    const { server, store } = await open([item("a")]);
    server.mode = "down";
    store.change({ type: "move", id: "a", department: "Frozen" });
    store.change({ type: "move", id: "a", department: "Baby" });
    await later();
    server.mode = "ok";
    await later();
    expect(server.sent.map((c) => c.type === "move" && c.department)).toEqual(["Frozen", "Baby"]);
    expect(server.items[0]!.placement).toBe("Baby");
  });

  it("says so when saving takes long, before it has failed", async () => {
    const { server, store } = await open([item("a")]);
    server.mode = "hang";
    store.change({ type: "delete", id: "a" });
    await later(1);
    expect(store.getState()).toMatchObject({ trouble: null, waiting: 1 });
    await later(3);
    expect(store.getState().trouble).toBe("unsaved");
  });

  it("tries at once when asked to", async () => {
    const { server, store } = await open([item("a")]);
    server.mode = "down";
    store.change({ type: "delete", id: "a" });
    await later(120);
    server.mode = "ok";
    store.retryNow();
    await soon();
    expect(server.items).toEqual([]);
    expect(store.getState().trouble).toBeNull();
  });

  it("shows what another person changed in the meantime", async () => {
    const { server, store } = await open([item("a")]);
    server.items = [...server.items, item("theirs")];
    store.change({ type: "setDone", id: "a", done: true });
    await soon();
    expect(names(store.getState().items)).toEqual(["a", "theirs"]);
  });
});

describe("changes the server refuses for good", () => {
  it("returns the names to the field in order, before anything typed since", async () => {
    const { server, store } = await open();
    server.mode = "full";
    store.add(["milk", "bread"]);
    store.add(["rice"]);
    store.setDraft("te ");
    await soon();
    expect(store.getState().draft).toBe("milk\nbread\nrice\nte ");
    expect(store.getState().problem).toContain(String(MAX_ITEMS));
    expect(store.getState()).toMatchObject({ items: [], waiting: 0, trouble: null });
  });

  it("names the product, drops changes that depended on it, and goes on", async () => {
    const { server, store } = await open([item("a")]);
    server.mode = "invalid";
    store.add(["milk"]);
    store.change({ type: "setDone", id: store.getState().items[1]!.id, done: true });
    await soon();
    server.mode = "ok";
    store.change({ type: "setDone", id: "a", done: true });
    expect(store.getState().problem).toContain("milk");
    await soon();
    expect(server.sent).toEqual([{ type: "setDone", id: "a", done: true }]);
    store.setDraft("");
    expect(store.getState().problem).toBeNull();
  });
});

describe("a list that was deleted while open", () => {
  it("keeps every product, also unsaved ones, and can move them to a new list", async () => {
    const { server, api } = fakeServer([item("a", { placement: "Frozen", placedBy: "person" }), item("b", { done: true })]);
    const onCreated = vi.fn();
    const store = createListStore(api, "list", onCreated);
    store.refresh();
    await soon();
    server.mode = "missing";
    store.add(["milk"]);
    await soon();
    expect(store.getState().status).toBe("missing");
    expect(names(store.getState().items)).toEqual(["a", "b", "milk"]);

    server.mode = "ok";
    const old = server.items.map(({ id }) => id);
    server.items = [];
    store.moveToNewList();
    await soon();
    expect(onCreated).toHaveBeenCalledWith("list-1");
    expect(server.items).toMatchObject([
      { name: "a", placement: "Frozen", done: false },
      { name: "b", placement: "Unsorted", done: true },
      { name: "milk" },
    ]);
    expect(server.items.some(({ id }) => old.includes(id))).toBe(false);
  });
});
