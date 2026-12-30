import type { Change, Snapshot, SortOutcome } from "../shared/list.ts";
import { newId } from "./new-id.ts";

/**
 * missing, full and invalid are answers from our own server and final. failed is everything else, such as a
 * weak connection, and worth trying again.
 */
export type ListErrorKind = "missing" | "full" | "invalid" | "failed";

export class ListError extends Error {
  readonly kind: ListErrorKind;
  constructor(kind: ListErrorKind) {
    super(kind);
    this.kind = kind;
  }
}

export interface ListsApi {
  createList(): Promise<string>;
  load(listId: string): Promise<Snapshot>;
  /** Sends one change and returns the list as the server has it afterwards. */
  send(listId: string, change: Change): Promise<Snapshot>;
  /**
   * Asks the server to sort the products nobody has placed. again: also those whose tries failed. Never
   * throws.
   */
  sort(listId: string, again: boolean): Promise<SortOutcome | "missing">;
}

/** Longer than the server lets the database work, so an attempt is over before the next one starts. */
const TIMEOUT = 10_000;
/** Gemini gets 10 seconds, with a database call before and after it. */
const SORT_TIMEOUT = 20_000;

async function call<T>(method: string, path: string, body?: object, timeout = TIMEOUT): Promise<T> {
  let ok: boolean;
  let answer: T & { error?: string };
  try {
    const response = await fetch(`/api/lists${path}`, {
      method,
      headers: { "x-page": PAGE },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    ok = response.ok;
    answer = await response.json();
  } catch {
    // No connection, too slow, or a page that is not ours, such as a hotel wifi sign-in.
    throw new ListError("failed");
  }
  if (ok) return answer;
  const { error } = answer;
  throw new ListError(error === "missing" || error === "full" || error === "invalid" ? error : "failed");
}

/** Names this page in its requests, so the server does not have to tell it about its own changes. */
export const PAGE = newId();

export const listsApi: ListsApi = {
  createList: async () => (await call<{ id: string }>("POST", "")).id,
  load: (listId) => call("GET", `/${encodeURIComponent(listId)}`),
  async sort(listId, again) {
    try {
      const path = `/${encodeURIComponent(listId)}/sort${again ? "?again" : ""}`;
      return (await call<{ outcome: SortOutcome }>("POST", path, undefined, SORT_TIMEOUT)).outcome;
    } catch (error) {
      return error instanceof ListError && error.kind === "missing" ? "missing" : "failed";
    }
  },
  send(listId, change) {
    const list = `/${encodeURIComponent(listId)}`;
    switch (change.type) {
      case "add":
        return call("POST", `${list}/items`, { products: change.products });
      case "setDone":
        return call("PATCH", `${list}/items/${change.id}`, { done: change.done });
      case "move":
        return call("PATCH", `${list}/items/${change.id}`, { department: change.department });
      case "delete":
        return call("DELETE", `${list}/items/${change.id}`);
      case "reorder":
        return call("PUT", `${list}/order`, { order: change.order });
    }
  },
};
