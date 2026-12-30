import { DEPARTMENTS, type Department, type Placement, UNSORTED } from "./departments.ts";

export const MAX_ITEMS = 200;
export const MAX_NAME_LENGTH = 100;

export interface Item {
  id: string;
  name: string;
  placement: Placement;
  /** A person's choice must win over a late answer from Gemini. */
  placedBy: "nobody" | "gemini" | "person";
  done: boolean;
  /** Both automatic tries to sort it failed, on whichever phone. */
  sortFailed?: boolean;
}

/** Not looked at yet. After Gemini was unsure a product is Unsorted too, but is not asked about again. */
export const needsSorting = (item: Item) => item.placement === UNSORTED && item.placedBy === "nobody";

/** busy: another phone's request is already asking about the same products. limit: no more calls today. */
export type SortOutcome = "done" | "nothing" | "busy" | "failed" | "limit";

export type Change =
  | { type: "add"; products: { id: string; name: string }[] }
  | { type: "setDone"; id: string; done: boolean }
  | { type: "move"; id: string; department: Department }
  | { type: "delete"; id: string }
  | { type: "reorder"; order: readonly Department[] };

/** Everything a phone shows of one list. */
export interface Snapshot {
  items: Item[];
  order: readonly Department[];
}

export function changeList(items: Item[], change: Change): Item[] {
  switch (change.type) {
    case "add":
      return [
        ...items,
        ...change.products.map(
          ({ id, name }): Item => ({ id, name, placement: UNSORTED, placedBy: "nobody", done: false }),
        ),
      ];
    case "setDone":
      return items.map((item) => (item.id === change.id ? { ...item, done: change.done } : item));
    case "move":
      return items.map((item) =>
        item.id === change.id ? { ...item, placement: change.department, placedBy: "person" } : item,
      );
    case "delete":
      return items.filter((item) => item.id !== change.id);
    case "reorder":
      return items;
  }
}

export function changeOrder(order: readonly Department[], change: Change): readonly Department[] {
  return change.type === "reorder" ? change.order : order;
}

/** Every department exactly once, so no product can end up in a department that is not shown. */
export function isFullOrder(order: unknown): order is Department[] {
  return (
    Array.isArray(order) &&
    order.length === DEPARTMENTS.length &&
    DEPARTMENTS.every((department) => order.includes(department))
  );
}

/** Puts a department where another one stands. Departments without products are not on screen but keep their place. */
export function moveDepartment(order: readonly Department[], moved: Department, target: Department): Department[] {
  const index = order.indexOf(target);
  return order.filter((department) => department !== moved).toSpliced(index, 0, moved);
}

export interface Group {
  placement: Placement;
  items: Item[];
  left: number;
}

/** Unsorted first, then the given order. Departments missing from the order go last, so nothing is hidden. */
export function groupByDepartment(items: Item[], order: readonly Department[]): Group[] {
  const placements = new Set<Placement>([UNSORTED, ...order, ...DEPARTMENTS]);
  return [...placements]
    .map((placement) => {
      const own = items.filter((item) => item.placement === placement);
      const open = own.filter((item) => !item.done);
      return { placement, items: [...open, ...own.filter((item) => item.done)], left: open.length };
    })
    .filter((group) => group.items.length > 0);
}

/** The product shown after this one, or before it when it is the last. */
export function neighbourOf(groups: Group[], id: string): Item | undefined {
  const shown = groups.flatMap((group) => group.items);
  const index = shown.findIndex((item) => item.id === id);
  return index === -1 ? undefined : (shown[index + 1] ?? shown[index - 1]);
}

/** The reason these products cannot be added, in words for the shopper, or null when they can. */
export function whyNotAdd(currentCount: number, names: string[]): string | null {
  if (names.some((name) => name.length > MAX_NAME_LENGTH)) {
    return `A product name can have up to ${MAX_NAME_LENGTH} characters. Put each product on its own line.`;
  }
  if (currentCount + names.length > MAX_ITEMS) {
    return `A list can hold up to ${MAX_ITEMS} products. Delete some, or add fewer.`;
  }
  return null;
}
