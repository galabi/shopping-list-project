import { describe, expect, it, vi } from "vitest";
import { changeList, type Item } from "../shared/list.ts";
import { ListError, type ListsApi } from "./lists-api.ts";
import { createListStore } from "./list-store.ts";

/** A server whose replies wait until the test releases or fails them. */
function slowServer(initial: Item[] = []) {
  let items = initial;
  const waiting: { release: () => void; fail: (error: Error) => void; loseReply: () => void }[] = [];
  const reply = <T,>(work: () => T) =>
    new Promise<T>((resolve, reject) => {
      waiting.push({
        release: () => resolve(work()),
        fail: reject,
        loseReply: () => {
          work();
          reject(new ListError("failed"));
        },
      });
    });
  const api: ListsApi = {
    createList: vi.fn(() => reply(() => "new-list")),
    load: vi.fn(() => reply(() => items)),
    send: vi.fn((_id, change) => reply(() => (items = changeList(items, change)))),
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return {
    api,
    setItems: (next: Item[]) => (items = next),
    async next(how: "release" | "fail" | "loseReply" | "missing" = "release") {
      await settle();
      const request = waiting.shift();
      if (!request) throw new Error("No request is waiting");
      if (how === "fail") request.fail(new ListError("failed"));
      else if (how === "missing") request.fail(new ListError("missing"));
      else request[how]();
      await settle();
    },
  };
}
const item = (id: string, over: Partial<Item> = {}): Item => ({ id, name: id, placement: "Unsorted", placedBy: "nobody", done: false, ...over });
const names = (store: { getState: () => { items: Item[] } }) => store.getState().items.map((i) => i.name);

async function openStore(initial: Item[]) {
  const server = slowServer(initial);
  const store = createListStore(server.api, "list");
  void store.refresh();
  await server.next();
  return { server, store };
}

describe("opening a list", () => {
  it("loads it", async () => {
    const server = slowServer([item("milk")]);
    const store = createListStore(server.api, "list");
    expect(store.getState().status).toBe("loading");
    void store.refresh();
    await server.next();
    expect(store.getState()).toMatchObject({ status: "ready", items: [item("milk")] });
  });

  it("tells a missing list apart from a server that cannot be reached", async () => {
    for (const [how, status] of [["missing", "missing"], ["fail", "unreachable"]] as const) {
      const server = slowServer();
      const store = createListStore(server.api, "list");
      void store.refresh();
      await server.next(how);
      expect(store.getState().status).toBe(status);
    }
  });

  it("keeps showing the list when a later refresh fails", async () => {
    const { server, store } = await openStore([item("milk")]);
    void store.refresh();
    await server.next("fail");
    expect(store.getState()).toMatchObject({ status: "ready", items: [item("milk")] });
  });
});

describe("a new list", () => {
  it("is created only when the first product is added", async () => {
    const server = slowServer();
    const onCreated = vi.fn();
    const store = createListStore(server.api, null, onCreated);
    expect(store.getState()).toMatchObject({ status: "ready", items: [] });
    expect(server.api.createList).not.toHaveBeenCalled();
    const added = store.add(["milk"]);
    expect(names(store)).toEqual(["milk"]);
    await server.next();
    expect(onCreated).toHaveBeenCalledWith("new-list");
    await server.next();
    expect(await added).toBe(true);
    expect(names(store)).toEqual(["milk"]);
  });
});

describe("changing a list", () => {
  it("shows a change at once and sends changes one at a time, in order", async () => {
    const { server, store } = await openStore([item("a"), item("b")]);
    void store.change({ type: "setDone", id: "a", done: true });
    void store.change({ type: "delete", id: "b" });
    expect(store.getState().items).toEqual([item("a", { done: true })]);
    await server.next();
    // The first reply still contains b, but it must not flash back.
    expect(store.getState().items).toEqual([item("a", { done: true })]);
    await server.next();
    expect(store.getState().items).toEqual([item("a", { done: true })]);
  });

  it("takes back a change that failed and says so", async () => {
    const { server, store } = await openStore([item("a")]);
    void store.change({ type: "delete", id: "a" });
    expect(names(store)).toEqual([]);
    await server.next("fail");
    await server.next();
    expect(names(store)).toEqual(["a"]);
    expect(store.getState().problem).toMatch(/wasn't saved/);
    void store.change({ type: "setDone", id: "a", done: true });
    expect(store.getState().problem).toBeNull();
  });

  it("reports a failed add, so the names can go back to the field", async () => {
    const { server, store } = await openStore([]);
    const added = store.add(["milk", "rice"]);
    await server.next("fail");
    await server.next();
    expect(await added).toBe(false);
    expect(names(store)).toEqual([]);
  });

  it("counts an add as saved when only the reply was lost", async () => {
    const { server, store } = await openStore([]);
    const added = store.add(["milk"]);
    await server.next("loseReply");
    await server.next();
    expect(await added).toBe(true);
    expect(names(store)).toEqual(["milk"]);
    expect(store.getState().problem).toBeNull();
  });

  it("does not count another person's change as a failure", async () => {
    const { server, store } = await openStore([item("a")]);
    server.setItems([item("a"), item("theirs")]);
    void store.change({ type: "setDone", id: "a", done: true });
    await server.next();
    expect(names(store)).toEqual(["a", "theirs"]);
  });
});
