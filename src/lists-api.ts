import type { Change, Item } from "../shared/list.ts";

export class ListError extends Error {
  readonly kind: "missing" | "full" | "failed";
  constructor(kind: "missing" | "full" | "failed") {
    super(kind);
    this.kind = kind;
  }
}

export interface ListsApi {
  createList(): Promise<string>;
  load(listId: string): Promise<Item[]>;
  /** Sends one change and returns the list as the server has it afterwards. */
  send(listId: string, change: Change): Promise<Item[]>;
}

const TIMEOUT = 10_000;

async function call<T>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/lists${path}`, {
      method,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.ok) return (await response.json()) as T;
  } catch {
    throw new ListError("failed");
  }
  throw new ListError(response.status === 404 ? "missing" : response.status === 409 ? "full" : "failed");
}

export const listsApi: ListsApi = {
  createList: async () => (await call<{ id: string }>("POST", "")).id,
  load: async (listId) => (await call<{ items: Item[] }>("GET", `/${encodeURIComponent(listId)}`)).items,
  async send(listId, change) {
    const items = `/${encodeURIComponent(listId)}/items`;
    const request = () => {
      switch (change.type) {
        case "add":
          return call<{ items: Item[] }>("POST", items, { products: change.products });
        case "setDone":
          return call<{ items: Item[] }>("PATCH", `${items}/${change.id}`, { done: change.done });
        case "move":
          return call<{ items: Item[] }>("PATCH", `${items}/${change.id}`, { department: change.department });
        case "delete":
          return call<{ items: Item[] }>("DELETE", `${items}/${change.id}`);
      }
    };
    return (await request()).items;
  },
};
