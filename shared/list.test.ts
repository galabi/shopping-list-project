import { describe, expect, it } from "vitest";
import { DEPARTMENTS, UNSORTED } from "./departments.ts";
import { changeList, groupByDepartment, type Item, MAX_ITEMS, MAX_NAME_LENGTH, neighbourOf, whyNotAdd } from "./list.ts";

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id,
  name: id,
  placement: UNSORTED,
  placedBy: "nobody",
  done: false,
  ...over,
});

describe("changing the list (SPEC section 3)", () => {
  it("adds products as Unsorted, after the existing ones", () => {
    const after = changeList([item("rice", { placement: "Pantry & Canned Goods" })], {
      type: "add",
      products: [{ id: "a", name: "milk" }, { id: "b", name: "milk" }],
    });
    expect(after.map((i) => [i.name, i.placement, i.placedBy, i.done])).toEqual([
      ["rice", "Pantry & Canned Goods", "nobody", false],
      ["milk", UNSORTED, "nobody", false],
      ["milk", UNSORTED, "nobody", false],
    ]);
  });

  it("checks a product off and undoes it, touching no other product", () => {
    const before = [item("a"), item("b")];
    const checked = changeList(before, { type: "setDone", id: "a", done: true });
    expect(checked.map((i) => i.done)).toEqual([true, false]);
    expect(changeList(checked, { type: "setDone", id: "a", done: false })).toEqual(before);
  });

  it("records that a person moved a product, so Gemini cannot override it later", () => {
    const [moved] = changeList([item("a")], { type: "move", id: "a", department: "Frozen" });
    expect(moved).toMatchObject({ placement: "Frozen", placedBy: "person" });
  });

  it("deletes only the chosen product", () => {
    expect(changeList([item("a"), item("b")], { type: "delete", id: "a" })).toEqual([item("b")]);
  });

  it("leaves the list as it was when the product is already gone", () => {
    const before = [item("a")];
    expect(changeList(before, { type: "setDone", id: "x", done: true })).toEqual(before);
    expect(changeList(before, { type: "move", id: "x", department: "Baby" })).toEqual(before);
    expect(changeList(before, { type: "delete", id: "x" })).toEqual(before);
  });
});

describe("showing the list by department (SPEC sections 3 and 6)", () => {
  it("puts Unsorted first, then departments in the given order", () => {
    const items = [item("peas", { placement: "Frozen" }), item("milk", { placement: "Dairy & Eggs" }), item("new")];
    expect(groupByDepartment(items, DEPARTMENTS).map((g) => g.placement)).toEqual([UNSORTED, "Dairy & Eggs", "Frozen"]);
    const reversed = [...DEPARTMENTS].reverse();
    expect(groupByDepartment(items, reversed).map((g) => g.placement)).toEqual([UNSORTED, "Frozen", "Dairy & Eggs"]);
  });

  it("moves checked products to the bottom of their department and counts what is left", () => {
    const [group] = groupByDepartment([item("a", { done: true }), item("b"), item("c")], DEPARTMENTS);
    expect(group!.items.map((i) => i.id)).toEqual(["b", "c", "a"]);
    expect(group!.left).toBe(2);
  });

  it("keeps a finished department on screen", () => {
    const [group] = groupByDepartment([item("a", { done: true, placement: "Baby" })], DEPARTMENTS);
    expect(group).toMatchObject({ placement: "Baby", left: 0 });
  });

  it("never loses a product, even if the saved order misses its department", () => {
    const groups = groupByDepartment([item("a", { placement: "Baby" })], ["Frozen"]);
    expect(groups.flatMap((g) => g.items)).toHaveLength(1);
  });
});

describe("neighbourOf: where to continue when a product leaves its place", () => {
  const groups = groupByDepartment(
    [item("a"), item("b"), item("c", { placement: "Frozen" })],
    DEPARTMENTS,
  );
  it("is the next product on screen, even in the next department", () => {
    expect(neighbourOf(groups, "a")?.id).toBe("b");
    expect(neighbourOf(groups, "b")?.id).toBe("c");
  });
  it("is the previous product when the last one leaves", () => {
    expect(neighbourOf(groups, "c")?.id).toBe("b");
  });
  it("is nothing for the only product, or one that is not there", () => {
    expect(neighbourOf(groupByDepartment([item("a")], DEPARTMENTS), "a")).toBeUndefined();
    expect(neighbourOf(groups, "x")).toBeUndefined();
  });
});

describe("limits (PLAN: 200 products, 100 characters)", () => {
  it("accepts exactly the limit", () => {
    expect(whyNotAdd(MAX_ITEMS - 1, ["x".repeat(MAX_NAME_LENGTH)])).toBeNull();
  });
  it("explains a list that is too long", () => {
    expect(whyNotAdd(MAX_ITEMS - 1, ["a", "b"])).toContain("200");
  });
  it("explains a name that is too long", () => {
    expect(whyNotAdd(0, ["ok", "x".repeat(MAX_NAME_LENGTH + 1)])).toContain("100");
  });
});
