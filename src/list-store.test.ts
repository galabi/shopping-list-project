import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEPARTMENTS, type Department } from "../shared/departments.ts";
import { type Change, changeList, changeOrder, type Item, MAX_ITEMS, needsSorting, type SortOutcome } from "../shared/list.ts";
import { createListStore } from "./list-store.ts";
import { ListError, type ListsApi } from "./lists-api.ts";

type Mode = "ok" | "down" | "lose reply" | "missing" | "full" | "invalid" | "hang";

/** A server that saves for real, and can fail in the ways a weak connection does. */
function fakeServer(initial: Item[] = []) {
  const server = { items: initial, order: DEPARTMENTS as readonly Department[], mode: "ok" as Mode, sent: [] as Change[], created: 0, sorts: 0, again: [] as boolean[], sorting: "nothing" as SortOutcome | "hang" | "missing", plan: [] as (SortOutcome | "missing")[], during: () => {} };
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
    load: () => answer(() => ({ items: server.items, order: server.order })),
    sort: async (_id, again) => {
      server.sorts += 1;
      server.again.push(again);
      const outcome = server.plan.shift() ?? server.sorting;
      server.during();
      if (outcome === "hang") return new Promise(() => {});
      if (outcome === "done") {
        let batch = 50;
        server.items = server.items.map((i) =>
          needsSorting(i) && !i.sortFailed && (batch -= 1) >= 0 ? { ...i, placedBy: "gemini", placement: i.name === "???" ? "Unsorted" : "Frozen" } : i,
        );
      }
      return outcome;
    },
    send: (_id, change) =>
      answer(() => {
        server.sent.push(change);
        // Like the database: an id that is already there is not added again.
        const fresh = (id: string) => !server.items.some((item) => item.id === id);
        server.items = changeList(
          server.items,
          change.type === "add" ? { ...change, products: change.products.filter(({ id }) => fresh(id)) } : change,
        );
        server.order = changeOrder(server.order, change);
        return { items: server.items, order: server.order };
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
  return { server, store, api };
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

describe("other phones", () => {
  it("shows a change made elsewhere as soon as it is announced", async () => {
    const { server, store } = await open([item("a")]);
    server.items = [item("a", { done: true }), item("theirs")];
    store.changedElsewhere();
    await soon();
    expect(store.getState().items).toEqual(server.items);
  });

  it("does not miss a change announced while an older list is still on its way", async () => {
    const { server, api } = fakeServer([item("a", { placedBy: "gemini" })]);
    let release = () => {};
    const load = vi.spyOn(api, "load").mockImplementationOnce(() => {
      const old = { items: server.items, order: server.order };
      return new Promise((resolve) => (release = () => resolve(old)));
    });
    const store = createListStore(api, "list");
    store.refresh();
    server.items = [...server.items, item("theirs", { placedBy: "gemini" })];
    store.changedElsewhere();
    release();
    await soon();
    expect(names(store.getState().items)).toEqual(["a", "theirs"]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("knows its address once the list exists, so it can be shared", async () => {
    const { api } = fakeServer();
    const store = createListStore(api, null);
    expect(store.getState().listId).toBeNull();
    store.add(["milk"]);
    await soon();
    expect(store.getState().listId).toBe("list-1");
  });
});

describe("the order of departments", () => {
  const order = [...DEPARTMENTS].reverse();
  it("changes at once, is saved, and arrives with the list", async () => {
    const { server, store } = await open([item("a")]);
    expect(store.getState().order).toEqual(DEPARTMENTS);
    store.change({ type: "reorder", order });
    expect(store.getState().order).toEqual(order);
    await soon();
    expect(server.order).toEqual(order);
    server.order = DEPARTMENTS;
    store.changedElsewhere();
    await soon();
    expect(store.getState().order).toEqual(DEPARTMENTS);
  });

  it("is not brought back to the deleted list by a reply that was still on its way", async () => {
    const { server, store, api } = await open([item("a", { placedBy: "gemini" })]);
    server.mode = "missing";
    store.refresh();
    await soon();
    let refuse = () => {};
    vi.spyOn(api, "load").mockImplementationOnce(() => new Promise((_, reject) => (refuse = () => reject(new ListError("missing")))));
    store.changedElsewhere();
    Object.assign(server, { mode: "ok", items: [] });
    store.moveToNewList();
    refuse();
    await later();
    expect(store.getState()).toMatchObject({ status: "ready", listId: "list-1", items: [{ name: "a" }] });
  });

  it("goes along to a new list when the old one was deleted", async () => {
    const { server, store } = await open([item("a")]);
    server.order = order;
    store.refresh();
    await soon();
    server.mode = "missing";
    store.refresh();
    await soon();
    Object.assign(server, { mode: "ok", items: [], order: DEPARTMENTS });
    store.moveToNewList();
    await later();
    expect(server.order).toEqual(order);
  });
});

describe("sorting", () => {
  it("shows new products at once and sorts them after they are saved", async () => {
    const { server, store } = await open();
    server.sorting = "done";
    store.add(["peas", "???"]);
    expect(store.getState().items).toMatchObject([{ name: "peas", placement: "Unsorted" }, { name: "???" }]);
    await later();
    expect(store.getState().items).toMatchObject([
      { name: "peas", placement: "Frozen" },
      { name: "???", placement: "Unsorted", placedBy: "gemini" },
    ]);
    expect(store.getState().sorting).toBe("idle");
    expect(server.sorts).toBe(1);
  });

  it("lets the shopper go on while Gemini is thinking", async () => {
    const { server, store } = await open();
    server.sorting = "hang";
    store.add(["peas"]);
    await later(1);
    store.change({ type: "setDone", id: store.getState().items[0]!.id, done: true });
    await soon();
    expect(server.items).toMatchObject([{ done: true }]);
    expect(store.getState().sorting).toBe("working");
  });

  it("tries twice, then says it failed and leaves the list intact (D4)", async () => {
    const { server, store } = await open();
    server.sorting = "failed";
    store.add(["peas"]);
    await later();
    expect(server.sorts).toBe(2);
    expect(store.getState()).toMatchObject({ sorting: "failed", items: [{ name: "peas", placement: "Unsorted" }] });
    server.sorting = "done";
    store.sortAgain();
    await later();
    expect(store.getState()).toMatchObject({ sorting: "idle", items: [{ placement: "Frozen" }] });
  });

  it("tries again by itself when another product is added after a failure", async () => {
    const { server, store } = await open();
    server.sorting = "failed";
    store.add(["peas"]);
    await later();
    server.sorting = "done";
    store.add(["corn"]);
    await later();
    expect(store.getState().items).toMatchObject([{ placement: "Frozen" }, { placement: "Frozen" }]);
  });

  it("does not ask more after the daily limit", async () => {
    const { server, store } = await open();
    server.sorting = "limit";
    store.add(["peas"]);
    await later();
    expect(store.getState().sorting).toBe("limit");
    expect(server.sorts).toBe(1);
  });

  it("waits for another phone that is already asking, but not forever", async () => {
    const { server, store } = await open([]);
    server.sorting = "busy";
    store.add(["peas"]);
    await later(8);
    expect(store.getState().sorting).toBe("working");
    await later(120);
    expect(store.getState().sorting).toBe("failed");
  });

  const batchOf = (count: number) => Array.from({ length: count }, (_, i) => `p${i}`);

  it("gives every batch of a long list its own second try", async () => {
    const { server, store } = await open();
    server.sorting = "done";
    server.plan = ["failed", "done", "failed", "done", "failed"];
    store.add(batchOf(200));
    await later();
    expect(store.getState().items.every((i) => i.placement === "Frozen")).toBe(true);
    expect(store.getState().sorting).toBe("idle");
  });

  it("shows what was sorted before a failure", async () => {
    const { server, store } = await open();
    server.during = () => (server.items = server.items.map((i) => (i.name === "peas" ? { ...i, placement: "Frozen", placedBy: "gemini" } : i)));
    server.sorting = "failed";
    store.add(["peas", "skipped"]);
    await later();
    expect(store.getState().items).toMatchObject([{ placement: "Frozen" }, { placement: "Unsorted" }]);
    expect(store.getState().stuck.size).toBe(1);
  });

  it("counts only products that were tried in a failure", async () => {
    const { server, store } = await open();
    server.sorting = "failed";
    store.add(["peas"]);
    await later();
    server.mode = "hang";
    store.add(["corn"]);
    const [peas, corn] = store.getState().items;
    expect([...store.getState().stuck]).toEqual([peas!.id]);
    expect(store.getState().stuck.has(corn!.id)).toBe(false);
  });

  it("forgets a failure once the products were placed by hand, and sorts what another phone adds", async () => {
    const { server, store } = await open();
    server.sorting = "failed";
    store.add(["peas"]);
    await later();
    store.change({ type: "move", id: store.getState().items[0]!.id, department: "Frozen" });
    await soon();
    expect(store.getState().sorting).toBe("idle");
    server.items = [...server.items, item("theirs")];
    server.sorting = "done";
    store.refresh();
    await later();
    expect(store.getState().items[1]).toMatchObject({ name: "theirs", placement: "Frozen" });
  });

  it("tries again after the daily limit when the shopper returns, but not on every change", async () => {
    const { server, store } = await open([item("a", { placedBy: "gemini" })]);
    server.sorting = "limit";
    store.add(["peas"]);
    await later();
    store.change({ type: "setDone", id: "a", done: true });
    await later();
    expect(server.sorts).toBe(1);
    server.sorting = "done";
    store.refresh();
    await later();
    expect(store.getState()).toMatchObject({ sorting: "idle", items: [{ id: "a" }, { placement: "Frozen" }] });
  });

  it("sorts a product that was saved just as the server answered that nothing is left", async () => {
    const { server, store } = await open();
    server.sorting = "done";
    server.plan = ["nothing"];
    let once = true;
    server.during = () => {
      if (once) store.add(["milk"]);
      once = false;
    };
    store.add(["peas"]);
    await later();
    expect(store.getState().items.find((i) => i.name === "milk")).toMatchObject({ placement: "Frozen" });
  });

  it("does not go round in circles when the server sees nothing to sort", async () => {
    const { server, store } = await open();
    server.sorting = "nothing";
    store.add(["peas"]);
    await later(600);
    expect(server.sorts).toBeLessThan(3);
    expect(store.getState().sorting).toBe("idle");
  });

  it("notices while sorting that the list was deleted, and sorts the new list", async () => {
    const { server, store } = await open();
    server.sorting = "missing";
    server.during = () => (server.mode = "missing");
    store.add(["peas"]);
    await later();
    expect(store.getState().status).toBe("missing");
    Object.assign(server, { mode: "ok", sorting: "done", during: () => {}, items: [] });
    store.moveToNewList();
    await later();
    expect(store.getState()).toMatchObject({ status: "ready", sorting: "idle", items: [{ placement: "Frozen" }] });
  });

  it("does not ask about products whose department is still on its way to a new list", async () => {
    const { server, store } = await open([item("a", { placement: "Baby", placedBy: "person" }), item("b", { placement: "Drinks", placedBy: "gemini" })]);
    server.mode = "missing";
    store.refresh();
    await soon();
    Object.assign(server, { mode: "ok", sorting: "done", items: [] });
    store.moveToNewList();
    await later();
    expect(server.sorts).toBe(0);
    expect(store.getState().items).toMatchObject([{ placement: "Baby" }, { placement: "Drinks" }]);
  });

  it("does not try again what other phones have already tried twice", async () => {
    const { server, store } = await open();
    server.sorting = "failed";
    const failed = item("theirs", { sortFailed: true });
    server.items = [failed];
    store.changedElsewhere();
    await later();
    expect(server.sorts).toBe(0);
    expect(store.getState().stuck.has("theirs")).toBe(true);
    server.during = () => (server.items = server.items.map((i) => ({ ...i, sortFailed: false, placement: "Frozen", placedBy: "gemini" })));
    server.sorting = "done";
    store.sortAgain();
    await later();
    expect(server.again).toEqual([true]);
    expect(store.getState().stuck.size).toBe(0);
  });

  it("goes on with the next products when the server has given up on some", async () => {
    const { server, store } = await open();
    server.sorting = "done";
    server.plan = ["failed", "failed", "failed"];
    server.during = () => {
      if (server.sorts === 2) server.items = server.items.map((i) => (i.name === "bad" ? { ...i, sortFailed: true } : i));
    };
    store.add(["bad", "peas"]);
    await later();
    expect(store.getState().items).toMatchObject([{ name: "bad", placement: "Unsorted" }, { name: "peas", placement: "Frozen" }]);
  });

  it("asks nothing for products a person or Gemini has already looked at", async () => {
    const { server } = await open([item("a", { placedBy: "gemini" }), item("b", { placement: "Baby", placedBy: "person" })]);
    await later();
    expect(server.sorts).toBe(0);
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
