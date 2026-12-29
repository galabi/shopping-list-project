/** The closed list from SPEC section 3, in the default walking order. */
export const DEPARTMENTS = [
  "Fruit & Vegetables",
  "Bread & Bakery",
  "Dairy & Eggs",
  "Meat, Poultry & Fish",
  "Pantry & Canned Goods",
  "Snacks & Sweets",
  "Drinks",
  "Cleaning & Household",
  "Personal Care & Hygiene",
  "Babies",
  "Frozen",
] as const;

/** Where a product waits until Gemini or a person places it. Not a department. */
export const UNSORTED = "Unsorted";

export type Department = (typeof DEPARTMENTS)[number];
export type Placement = Department | typeof UNSORTED;

/** Accepts only an exact department name. Anything else, including model output, is Unsorted. */
export function toPlacement(value: unknown): Placement {
  return DEPARTMENTS.find((department) => department === value) ?? UNSORTED;
}
