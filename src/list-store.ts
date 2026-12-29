import { type Change, changeList, type Item, MAX_ITEMS } from "../shared/list.ts";
import { ListError, type ListsApi } from "./lists-api.ts";
import { newId } from "./new-id.ts";

export interface ListState {
  status: "loading" | "ready" | "missing" | "unreachable";
  items: Item[];
  /** Words for the shopper about a change that did not go through. */
  problem: string | null;
}

export type ListStore = ReturnType<typeof createListStore>;

/**
 * Shows every change at once and saves it in the background. What is on screen is always the last list
 * the server sent plus the changes it has not answered yet. Requests go one at a time, so replies cannot
 * arrive out of order.
 */
export function createListStore(api: ListsApi, listId: string | null, onCreated?: (id: string) => void) {
  let saved: Item[] = [];
  let unanswered: Change[] = [];
  let state: ListState = { status: listId ? "loading" : "ready", items: [], problem: null };
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function show(next: Partial<Omit<ListState, "items">> = {}) {
    state = { ...state, ...next, items: unanswered.reduce(changeList, saved) };
    for (const listener of listeners) listener();
  }

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work);
    queue = result.catch(() => {});
    return result;
  }

  async function reload() {
    if (!listId) return;
    try {
      saved = await api.load(listId);
      show({ status: "ready" });
    } catch (error) {
      if (error instanceof ListError && error.kind === "missing") show({ status: "missing" });
      else if (state.status !== "ready") show({ status: "unreachable" });
    }
  }

  /** Resolves to whether the change was saved. */
  function change(next: Change): Promise<boolean> {
    unanswered = [...unanswered, next];
    show({ problem: null });
    return inTurn(async () => {
      const answered = () => (unanswered = unanswered.filter((waiting) => waiting !== next));
      try {
        if (!listId) {
          listId = await api.createList();
          onCreated?.(listId);
        }
        const items = await api.send(listId, next);
        saved = items;
        answered();
        show();
        return true;
      } catch (error) {
        const kind = error instanceof ListError ? error.kind : "failed";
        answered();
        if (kind === "missing") {
          show({ status: "missing" });
          return false;
        }
        // The reply may have been lost after the change was saved, so ask before calling it a failure.
        await reload();
        if (next.type === "add" && next.products.every(({ id }) => saved.some((item) => item.id === id))) {
          return true;
        }
        show({
          problem:
            kind === "full"
              ? `A list can hold up to ${MAX_ITEMS} products. Delete some, or add fewer.`
              : "The last change wasn't saved. Try it again.",
        });
        return false;
      }
    });
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    change,
    add: (names: string[]) =>
      change({ type: "add", products: names.map((name) => ({ id: newId(), name })) }),
    refresh: () => inTurn(reload),
    retry() {
      show({ status: "loading" });
      return inTurn(reload);
    },
  };
}
