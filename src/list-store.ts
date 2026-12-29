import { type Change, changeList, type Item, MAX_ITEMS, needsSorting } from "../shared/list.ts";
import { ListError, type ListsApi } from "./lists-api.ts";
import { newId } from "./new-id.ts";

export interface ListState {
  status: "loading" | "ready" | "missing" | "unreachable";
  items: Item[];
  /** Changes on screen that the server has not confirmed. */
  waiting: number;
  /** Why the shopper should not fully trust the screen right now. */
  trouble: "unsaved" | "outdated" | null;
  /** limit: Gemini may not be asked again today. */
  sorting: "idle" | "working" | "failed" | "limit";
  /** The text in the add field. It lives here so refused products can return to it. */
  draft: string;
  /** Words about a change the server refused for good. */
  problem: string | null;
}

export type ListStore = ReturnType<typeof createListStore>;

const FIRST_PAUSE = 2_000;
const LONGEST_PAUSE = 15_000;
/** How long a save may take before the shopper is told about it. */
const SLOW = 3_000;
const SORT_PAUSE = 2_000;
const BUSY_PAUSE = 5_000;
/** Longer than the 30 seconds after which the server takes products back from a request that died. */
const BUSY_CHECKS = 8;

/**
 * Shows every change at once and keeps sending it until the server confirms it. The screen is always the
 * last list the server sent plus the unconfirmed changes. Changes go one at a time and in order, and each
 * can safely be sent twice, so a lost reply does no harm.
 */
export function createListStore(api: ListsApi, listId: string | null, onCreated?: (id: string) => void) {
  let saved: Item[] = [];
  let waiting: Change[] = [];
  let wantsRefresh = false;
  let working = false;
  let returned: string[] = [];
  let typed = "";
  let state: ListState = {
    status: listId ? "loading" : "ready",
    items: [],
    waiting: 0,
    trouble: null,
    sorting: "idle",
    draft: "",
    problem: null,
  };
  let endPause = () => {};
  const onAnswer: (() => void)[] = [];
  const listeners = new Set<() => void>();

  function show(next: Partial<Pick<ListState, "status" | "trouble" | "sorting" | "problem">> = {}) {
    state = {
      ...state,
      ...next,
      items: waiting.reduce(changeList, saved),
      waiting: waiting.length,
      draft: [...returned, typed].join("\n"),
    };
    for (const listener of listeners) listener();
  }

  /** One step: the oldest change, or a refresh when nothing waits. */
  async function step() {
    const change = waiting[0];
    if (!change) {
      saved = await api.load(listId!);
    } else {
      if (!listId) {
        listId = await api.createList();
        onCreated?.(listId);
      }
      saved = await api.send(listId, change);
      waiting = waiting.slice(1);
    }
    // Every reply is the whole current list, so a saved change is a refresh too.
    wantsRefresh = false;
    show({ status: "ready", ...(waiting.length === 0 && { trouble: null }) });
    for (const resolve of onAnswer.splice(0)) resolve();
    // A failure holds until the shopper asks again or adds something new.
    if (state.sorting === "idle" || change?.type === "add") void sort();
  }

  const pauseFor = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

  /**
   * Runs beside saving, so checking products never waits for Gemini. Its result is read through a refresh,
   * which takes its turn among the changes and so cannot bring back an older list.
   */
  async function sort() {
    if (state.sorting === "working" || !listId || !saved.some(needsSorting)) return;
    show({ sorting: "working" });
    show({ sorting: await askUntilSorted(listId) });
  }

  async function askUntilSorted(id: string): Promise<ListState["sorting"]> {
    let failures = 0;
    let busy = 0;
    while (state.status === "ready" && saved.some(needsSorting)) {
      const outcome = await api.sort(id);
      if (outcome === "limit") return "limit";
      if (outcome === "failed") {
        if (++failures === 2) return "failed";
        await pauseFor(SORT_PAUSE);
        continue;
      }
      if (outcome === "busy") {
        if (++busy === BUSY_CHECKS) return "failed";
        await pauseFor(BUSY_PAUSE);
      }
      const answered = new Promise<void>((resolve) => onAnswer.push(resolve));
      refresh();
      await answered;
      // The server has nothing left to sort, so asking again could only go round in circles.
      if (outcome === "nothing") break;
    }
    return "idle";
  }

  function refresh() {
    wantsRefresh = true;
    void work();
  }

  async function work() {
    if (working) return;
    working = true;
    let pause = FIRST_PAUSE;
    while (waiting.length > 0 || (wantsRefresh && listId)) {
      const slow = setTimeout(() => waiting.length > 0 && show({ trouble: "unsaved" }), SLOW);
      try {
        await step();
        pause = FIRST_PAUSE;
      } catch (error) {
        const kind = error instanceof ListError ? error.kind : "failed";
        if (kind === "missing") {
          // Everything known stays available for moveToNewList.
          saved = waiting.reduce(changeList, saved);
          waiting = [];
          wantsRefresh = false;
          show({ status: "missing", trouble: null });
        } else if (kind !== "failed" && waiting.length > 0) {
          refuse(waiting[0]!, kind);
        } else {
          show(
            state.status === "ready"
              ? { trouble: waiting.length > 0 ? "unsaved" : "outdated" }
              : { status: "unreachable" },
          );
          const woken = await rest(pause);
          pause = woken ? FIRST_PAUSE : Math.min(pause * 2, LONGEST_PAUSE);
        }
      } finally {
        clearTimeout(slow);
      }
    }
    working = false;
  }

  /** Waits, unless retryNow ends the pause early. */
  function rest(time: number): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), time);
      endPause = () => {
        clearTimeout(timer);
        resolve(true);
      };
    });
  }

  function refuse(change: Change, kind: "full" | "invalid") {
    const ids = change.type === "add" ? change.products.map(({ id }) => id) : [];
    const name = change.type === "add" ? change.products[0]?.name : state.items.find(({ id }) => id === change.id)?.name;
    const more = ids.length > 1 ? ` and ${ids.length - 1} more` : "";
    if (change.type === "add") returned = [...returned, ...change.products.map((product) => product.name)];
    waiting = waiting.filter((other) => other !== change && (other.type === "add" || !ids.includes(other.id)));
    show({
      ...(waiting.length === 0 && { trouble: null }),
      problem:
        kind === "full"
          ? `No room for ${name}${more}. A list can hold up to ${MAX_ITEMS} products.`
          : `The change to ${name}${more} couldn't be saved.`,
    });
  }

  function change(...next: Change[]) {
    waiting = [...waiting, ...next];
    show();
    void work();
  }
  const add = (names: string[]) =>
    change({ type: "add", products: names.map((name) => ({ id: newId(), name })) });

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    change: (next: Change) => change(next),
    add,
    setDraft(text: string) {
      returned = [];
      typed = text;
      show({ problem: null });
    },
    refresh,
    sortAgain: () => void sort(),
    retryNow: () => endPause(),
    /** After the list was deleted: a new list with everything that was on screen. */
    moveToNewList() {
      const items = saved.map((item) => ({ ...item, id: newId() }));
      listId = null;
      saved = [];
      show({ status: "ready" });
      change(
        { type: "add", products: items.map(({ id, name }) => ({ id, name })) },
        ...items.flatMap(({ id, placement, done }): Change[] => [
          ...(placement === "Unsorted" ? [] : [{ type: "move" as const, id, department: placement }]),
          ...(done ? [{ type: "setDone" as const, id, done }] : []),
        ]),
      );
    },
  };
}
