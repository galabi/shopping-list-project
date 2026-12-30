import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEPARTMENTS, type Department, UNSORTED } from "../shared/departments.ts";
import { changeList, type Item, MAX_ITEMS } from "../shared/list.ts";
import { createApi } from "./api.ts";
import type { ListsDb } from "./lists-db.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function memoryDb() {
  const lists = new Map<string, Item[]>();
  const orders = new Map<string, readonly Department[]>();
  const apply = (id: string, change: Parameters<typeof changeList>[1]) => {
    const items = lists.get(id);
    if (items) lists.set(id, changeList(items, change));
    return Promise.resolve();
  };
  const db: ListsDb = {
    createList: async (id) => void lists.set(id, []),
    getList: async (id) => {
      const items = lists.get(id);
      return items ? { items, order: orders.get(id) ?? DEPARTMENTS } : null;
    },
    setOrder: async (id, order) => void orders.set(id, order),
    addItems: async (id, products) => {
      const items = lists.get(id);
      if (!items) return "missing";
      if (items.length + products.length > MAX_ITEMS) return "full";
      await apply(id, { type: "add", products });
      return "ok";
    },
    setDone: (list, id, done) => apply(list, { type: "setDone", id, done }),
    move: (list, id, department) => apply(list, { type: "move", id, department }),
    deleteItem: (list, id) => apply(list, { type: "delete", id }),
    claimProducts: async () => ({ status: "nothing" }),
    finishCall: async () => {},
  };
  return { db, lists };
}

let db: ListsDb;
let lists: Map<string, Item[]>;
let api: (request: Request) => Promise<Response>;
let announced: [string, string | null][];
beforeEach(() => {
  ({ db, lists } = memoryDb());
  announced = [];
  api = createApi({
    getDb: () => db,
    sort: async (_db, id) => (lists.has(id) ? "done" : "missing"),
    announce: async (id, page) => void announced.push([id, page]),
  });
});

async function call(method: string, path: string, body?: unknown, page?: string) {
  const response = await api(
    new Request(`http://site/api${path}`, {
      method,
      headers: page ? { "x-page": page } : {},
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: response.status, headers: response.headers, body: await response.json() };
}
async function newList() {
  return (await call("POST", "/lists")).body.id as string;
}

describe("lists", () => {
  it("creates lists with long, random, different ids (SPEC section 7)", async () => {
    const ids = await Promise.all([newList(), newList()]);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(new Set(ids).size).toBe(2);
  });

  it("returns a list by its id, and tells caches not to keep it", async () => {
    const result = await call("GET", `/lists/${await newList()}`);
    expect(result).toMatchObject({ status: 200, body: { items: [], order: DEPARTMENTS } });
    expect(result.headers.get("cache-control")).toBe("no-store");
  });

  it.each(["AAAAAAAAAAAAAAAAAAAAAA", "short", "../../etc", "%00"])("answers 404 for the unknown id %s", async (id) => {
    expect(await call("GET", `/lists/${id}`)).toMatchObject({ status: 404, body: { error: "missing" } });
  });
});

describe("products", () => {
  it("adds products and returns the whole list", async () => {
    const id = await newList();
    const { status, body } = await call("POST", `/lists/${id}/items`, {
      products: [{ id: A, name: "  milk 3% " }, { id: B, name: "crème" }],
    });
    expect(status).toBe(200);
    expect(body.items).toEqual([
      { id: A, name: "milk 3%", placement: UNSORTED, placedBy: "nobody", done: false },
      { id: B, name: "crème", placement: UNSORTED, placedBy: "nobody", done: false },
    ]);
  });

  it("checks, moves and deletes a product", async () => {
    const id = await newList();
    await call("POST", `/lists/${id}/items`, { products: [{ id: A, name: "peas" }] });
    expect((await call("PATCH", `/lists/${id}/items/${A}`, { done: true })).body.items[0].done).toBe(true);
    expect((await call("PATCH", `/lists/${id}/items/${A}`, { department: "Frozen" })).body.items[0]).toMatchObject({
      placement: "Frozen",
      placedBy: "person",
      done: true,
    });
    expect((await call("DELETE", `/lists/${id}/items/${A}`)).body.items).toEqual([]);
  });

  it("returns the current list when someone else already deleted the product", async () => {
    const id = await newList();
    expect(await call("PATCH", `/lists/${id}/items/${A}`, { done: true })).toMatchObject({
      status: 200,
      body: { items: [] },
    });
  });

  it("answers 404 for a change to a list that does not exist", async () => {
    const path = `/lists/${"A".repeat(22)}/items`;
    expect((await call("POST", path, { products: [{ id: A, name: "x" }] })).status).toBe(404);
    expect((await call("DELETE", `${path}/${A}`)).status).toBe(404);
  });

  it("refuses to go over the limit and adds nothing", async () => {
    const id = await newList();
    lists.set(id, Array.from({ length: MAX_ITEMS }, (_, i) => ({ id: `${i}`, name: "x", placement: UNSORTED, placedBy: "nobody", done: false })));
    expect(await call("POST", `/lists/${id}/items`, { products: [{ id: A, name: "x" }] })).toMatchObject({
      status: 409,
      body: { error: "full" },
    });
    expect(lists.get(id)).toHaveLength(MAX_ITEMS);
  });
});

it("sorts a list on request and passes the outcome on", async () => {
  expect(await call("POST", `/lists/${await newList()}/sort`)).toMatchObject({ status: 200, body: { outcome: "done" } });
  expect((await call("POST", `/lists/${"A".repeat(22)}/sort`)).status).toBe(404);
});

describe("the order of departments", () => {
  it("is saved for the list", async () => {
    const order = [...DEPARTMENTS].reverse();
    const id = await newList();
    expect((await call("PUT", `/lists/${id}/order`, { order })).body.order).toEqual(order);
    expect((await call("GET", `/lists/${id}`)).body.order).toEqual(order);
    expect((await call("GET", `/lists/${await newList()}`)).body.order).toEqual(DEPARTMENTS);
  });
  it.each([[[]], [DEPARTMENTS.slice(1)], [[...DEPARTMENTS, "Aisle 7"]], ["Frozen"]])("refuses the order %j", async (order) => {
    expect((await call("PUT", `/lists/${await newList()}/order`, { order })).status).toBe(400);
  });
});

describe("telling other phones", () => {
  it("announces every kind of change, with the page that made it", async () => {
    const id = await newList();
    await call("POST", `/lists/${id}/items`, { products: [{ id: A, name: "peas" }] }, "page-1");
    await call("PATCH", `/lists/${id}/items/${A}`, { done: true }, "page-1");
    await call("PUT", `/lists/${id}/order`, { order: DEPARTMENTS }, "page-1");
    await call("DELETE", `/lists/${id}/items/${A}`, undefined, "page-1");
    await call("POST", `/lists/${id}/sort`, undefined, "page-1");
    expect(announced).toEqual(Array(5).fill([id, "page-1"]));
  });
  it("stays silent about reading and about refused changes, and ignores a strange page name", async () => {
    const id = await newList();
    await call("GET", `/lists/${id}`);
    await call("PATCH", `/lists/${id}/items/${A}`, { done: "yes" });
    expect(announced).toEqual([]);
    await call("PATCH", `/lists/${id}/items/${A}`, { done: true }, "<script>");
    expect(announced).toEqual([[id, null]]);
  });
  it.each([["done", 1], ["failed", 1], ["busy", 0], ["nothing", 0], ["limit", 0]] as const)(
    "after sorting ended as %s, announces %i times",
    async (outcome, times) => {
      const announce = vi.fn(async () => {});
      const id = await newList();
      const sorter = createApi({ getDb: () => db, sort: async () => outcome, announce });
      await sorter(new Request(`http://site/api/lists/${id}/sort`, { method: "POST" }));
      expect(announce).toHaveBeenCalledTimes(times);
    },
  );

  it("does not let the person who made the change wait for it, where the host allows", async () => {
    const id = await newList();
    const slow = createApi({ getDb: () => db, sort: async () => "done", announce: () => new Promise(() => {}) });
    const later: Promise<unknown>[] = [];
    const request = new Request(`http://site/api/lists/${id}/order`, { method: "PUT", body: JSON.stringify({ order: DEPARTMENTS }) });
    expect((await slow(request, { waitUntil: (work) => void later.push(work) })).status).toBe(200);
    expect(later).toHaveLength(1);
  });

  it("asks for one more try only when the shopper pressed for it", async () => {
    const sort = vi.fn(async () => "done" as const);
    const id = await newList();
    const sorter = createApi({ getDb: () => db, sort, announce: async () => {} });
    await sorter(new Request(`http://site/api/lists/${id}/sort`, { method: "POST" }));
    await sorter(new Request(`http://site/api/lists/${id}/sort?again`, { method: "POST" }));
    expect(sort.mock.calls).toEqual([[db, id, false], [db, id, true]]);
  });

  it("still saves when the announcement fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await newList();
    const quiet = createApi({ getDb: () => db, sort: async () => "done", announce: async () => Promise.reject(new Error("down")) });
    const body = JSON.stringify({ products: [{ id: A, name: "peas" }] });
    expect((await quiet(new Request(`http://site/api/lists/${id}/items`, { method: "POST", body }))).status).toBe(200);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("input that does not fit", () => {
  it.each([
    ["not JSON", "{"],
    ["no products", { products: [] }],
    ["an empty name", { products: [{ id: A, name: "  " }] }],
    ["a name over 100 characters", { products: [{ id: A, name: "x".repeat(101) }] }],
    ["a name the database cannot store", { products: [{ id: A, name: "a\u0000b" }] }],
    ["an id that is not a UUID", { products: [{ id: "1", name: "x" }] }],
    ["the same id twice", { products: [{ id: A, name: "x" }, { id: A, name: "y" }] }],
    ["too many products", { products: Array(MAX_ITEMS + 1).fill({ id: A, name: "x" }) }],
  ])("refuses to add %s", async (_, body) => {
    expect(await call("POST", `/lists/${await newList()}/items`, body)).toMatchObject({ status: 400, body: { error: "invalid" } });
  });

  it.each([{ department: "Aisle 7" }, { department: UNSORTED }, { done: "yes" }, { done: true, department: "Frozen" }, {}])(
    "refuses the change %j",
    async (body) => {
      expect((await call("PATCH", `/lists/${await newList()}/items/${A}`, body)).status).toBe(400);
    },
  );

  it("refuses an oversized request, an unknown path and a wrong method", async () => {
    const id = await newList();
    expect((await call("POST", `/lists/${id}/items`, "x".repeat(300_000))).status).toBe(413);
    expect((await call("GET", "/nothing")).status).toBe(404);
    expect((await call("DELETE", `/lists/${id}`)).status).toBe(404);
  });
});

it("reports a database failure without leaking its details", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = createApi({
    getDb: () => {
      throw new Error("password=hunter2");
    },
    sort: async () => "done",
    announce: async () => {},
  });
  const response = await broken(new Request("http://site/api/lists", { method: "POST" }));
  expect(response.status).toBe(500);
  expect(await response.text()).toBe('{"error":"failed"}');
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});
