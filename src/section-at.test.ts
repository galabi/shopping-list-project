import { expect, it } from "vitest";
import { sectionAt } from "./section-at.ts";

// Bread has one product, Dairy below it has eight.
const sections = [
  { id: "Bread", top: 0, bottom: 124 },
  { id: "Dairy", top: 124, bottom: 624 },
  { id: "Frozen", top: 624, bottom: 748 },
];

it("keeps a long department in place when it is picked up and let go", () => {
  expect(sectionAt(124 + 31 + 5, sections)).toBe("Dairy");
});
it.each([[60, "Bread"], [600, "Dairy"], [700, "Frozen"], [-50, "Bread"], [900, "Frozen"]])("finds the section at %i", (y, id) => {
  expect(sectionAt(y, sections)).toBe(id);
});
it("chooses the nearest section in a gap, and none in an empty list", () => {
  expect(sectionAt(110, [{ id: "a", top: 0, bottom: 100 }, { id: "b", top: 118, bottom: 200 }])).toBe("b");
  expect(sectionAt(10, [])).toBeNull();
});
