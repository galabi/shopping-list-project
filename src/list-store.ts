import { DEPARTMENTS, type Department } from "../shared/departments.ts";
import { type Change, changeList, changeOrder, type Item, MAX_ITEMS, needsSorting, type Snapshot } from "../shared/list.ts";
import { ListError, type ListsApi } from "./lists-api.ts";
import { newId } from "./new-id.ts";

export interface ListState {
  status: "loading" | "ready" | "missing" | "unreachable";
  /** Null until a new list has been created. */
  listId: string | null;
  items: Item[];
  order: readonly Department[];
  /** Changes on screen that the server has not confirmed. */
  waiting: number;
  /** Why the shopper should not fully trust the screen right now. */
  trouble: "unsaved" | "outdated" | null;
  /** limit: Gemini may not be asked again today. */
  sorting: "idle" | "working" | "failed" | "limit";
  /** Unplaced products that are not being sorted, because the tries on this or another phone failed. */
  stuck: ReadonlySet<string>;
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
  let saved: Snapshot = { items: [], order: DEPARTMENTS };
  let waiting: Change[] = [];
  let wantsRefresh = false;
  let working = false;
  let returned: string[] = [];
  let typed = "";
  let state: ListState = {
    status: listId ? "loading" : "ready",
    listId,
    items: [],
    order: DEPARTMENTS,
    waiting: 0,
    trouble: null,
    sorting: "idle",
    stuck: new Set(),
    draft: "",
    problem: null,
  };
  let endPause = () => {};
  let gaveUp: ReadonlySet<string> = new Set();
  let sortRun = 0;
  const onAnswer: (() => void)[] = [];
  const listeners = new Set<() => void>();

  const onScreen = (): Snapshot => ({
    items: waiting.reduce(changeList, saved.items),
    order: waiting.reduce(changeOrder, saved.order),
  });

  function show(next: Partial<Pick<ListState, "status" | "trouble" | "sorting" | "problem">> = {}) {
    state = {
      ...state,
      ...next,
      listId,
      ...onScreen(),
      stuck: new Set(
        saved.items.filter((item) => needsSorting(item) && (item.sortFailed || gaveUp.has(item.id))).map(({ id }) => id),
      ),
      waiting: waiting.length,
      draft: [...returned, typed].join("\n"),
    };
    for (const listener of listeners) listener();
  }

  /** One step: the oldest change, or a refresh when nothing waits. */
  async function step() {
    const change = waiting[0];
    if (!change) {
      const asked = listId!;
      const loaded = await api.load(asked).catch((error: unknown) => {
        if (asked === listId) throw error;
      });
      // The shopper moved on to a new list, so an answer about the old one means nothing now.
      if (!loaded || asked !== listId) return;
      saved = loaded;
    } else {
      if (!listId) {
        listId = await api.createList();
        onCreated?.(listId);
      }
      saved = await api.send(listId, change);
      waiting = waiting.slice(1);
    }
    show({ status: "ready", ...(waiting.length === 0 && { trouble: null }) });
    for (const resolve of onAnswer.splice(0)) resolve();
    sortWhenNeeded();
  }

  const pauseFor = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

  /** Products the server is still willing to ask about. */
  const unplaced = () => saved.items.filter((item) => needsSorting(item) && !item.sortFailed).map(({ id }) => id);

  /**
   * Starts sorting for products that were not tried yet. A failure holds until something new arrives or
   * the shopper asks. Changes go first: one of them may be the department a person has just chosen.
   */
  function sortWhenNeeded() {
    if (state.sorting === "working") return;
    const ids = unplaced();
    if (ids.length === 0 && state.sorting !== "idle") show({ sorting: "idle" });
    if (waiting.length === 0 && ids.some((id) => !gaveUp.has(id))) void sort();
  }

  /**
   * Runs beside saving, so checking products never waits for Gemini. Its result is read through a refresh,
   * which takes its turn among the changes and so cannot bring back an older list.
   */
  async function sort(again = false) {
    if (state.sorting === "working" || !listId) return;
    const run = ++sortRun;
    gaveUp = new Set();
    show({ sorting: "working" });
    const { sorting, asked } = await askUntilSorted(listId, again, () => run === sortRun);
    if (run !== sortRun) return;
    gaveUp = new Set(asked);
    show({ sorting });
    // Products saved during the last question were not part of it.
    sortWhenNeeded();
  }

  async function askUntilSorted(id: string, again: boolean, isCurrent: () => boolean) {
    let failures = 0;
    let busy = 0;
    let asked: string[] = [];
    while (isCurrent() && state.status === "ready" && (again || unplaced().length > 0)) {
      asked = unplaced();
      const outcome = await api.sort(id, again);
      again = false;
      if (!isCurrent()) break;
      if (outcome === "limit") return { sorting: "limit" as const, asked };
      // Also after a failure: part of the products may be sorted, or the list may have been deleted.
      const answered = new Promise<void>((resolve) => onAnswer.push(resolve));
      refresh();
      await answered;
      // The server has nothing left to sort, so asking again could only go round in circles.
      if (outcome === "nothing") break;
      if (outcome === "done") {
        // Each batch of a long list gets its own second try.
        failures = 0;
        busy = 0;
      } else if (outcome === "busy") {
        if (++busy === BUSY_CHECKS) return { sorting: "failed" as const, asked };
        await pauseFor(BUSY_PAUSE);
        refresh();
      } else {
        // When the server gave up on some products, the rest starts with a clean count.
        const left = new Set(unplaced());
        failures = asked.every((product) => left.has(product)) ? failures + 1 : 0;
        if (failures === 2) return { sorting: "failed" as const, asked };
        await pauseFor(SORT_PAUSE);
      }
    }
    return { sorting: "idle" as const, asked };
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
      // Cleared before asking: a change announced while the reply is on its way may not be in it.
      const wanted = wantsRefresh;
      wantsRefresh = false;
      try {
        await step();
        pause = FIRST_PAUSE;
      } catch (error) {
        wantsRefresh ||= wanted;
        const kind = error instanceof ListError ? error.kind : "failed";
        if (kind === "missing") {
          // Everything known stays available for moveToNewList.
          saved = onScreen();
          waiting = [];
          wantsRefresh = false;
          sortRun += 1;
          show({ status: "missing", trouble: null, sorting: "idle" });
          for (const resolve of onAnswer.splice(0)) resolve();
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
    const name =
      change.type === "add"
        ? change.products[0]?.name
        : change.type === "reorder"
          ? "the order of departments"
          : state.items.find(({ id }) => id === change.id)?.name;
    const more = ids.length > 1 ? ` and ${ids.length - 1} more` : "";
    if (change.type === "add") returned = [...returned, ...change.products.map((product) => product.name)];
    waiting = waiting.filter((other) => other !== change && (!("id" in other) || !ids.includes(other.id)));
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
    /** The shopper opened the list or came back to it. */
    refresh() {
      // By now another day may have begun, so a used-up limit is worth asking about again.
      if (state.sorting === "idle" || state.sorting === "limit") gaveUp = new Set();
      refresh();
    },
    /** Another phone changed the list. */
    changedElsewhere: refresh,
    sortAgain: () => void sort(true),
    retryNow: () => endPause(),
    /** After the list was deleted: a new list with everything that was on screen. */
    moveToNewList() {
      const items = saved.items.map((item) => ({ ...item, id: newId() }));
      const { order } = saved;
      listId = null;
      saved = { items: [], order: DEPARTMENTS };
      show({ status: "ready" });
      change(
        { type: "add", products: items.map(({ id, name }) => ({ id, name })) },
        ...items.flatMap(({ id, placement, done }): Change[] => [
          ...(placement === "Unsorted" ? [] : [{ type: "move" as const, id, department: placement }]),
          ...(done ? [{ type: "setDone" as const, id, done }] : []),
        ]),
        ...(order.every((department, i) => department === DEPARTMENTS[i]) ? [] : [{ type: "reorder" as const, order }]),
      );
    },
  };
}
