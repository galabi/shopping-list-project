import type { ReactNode } from "react";
import type { Placement } from "../shared/departments.ts";

/** Line icons on a 24 by 24 grid. The type makes a missing department a build error. */
const SHAPES: Record<Placement, ReactNode> = {
  Unsorted: (
    <>
      <path d="M4 7h16M4 12h10M4 17h6" />
      <circle cx="18" cy="16" r="2.6" />
    </>
  ),
  "Fruit & Vegetables": (
    <path d="M12 8c-2-2-7-1.5-7 4 0 4.5 3 8.5 5 8.5 1 0 1.3-.5 2-.5s1 .5 2 .5c2 0 5-4 5-8.5 0-5.5-5-6-7-4zM12 8c0-2.5 1-4.5 3.5-5" />
  ),
  "Bread & Bakery": (
    <path d="M4 10c0-3 3.5-4.5 8-4.5s8 1.5 8 4.5c0 1.3-.7 2-1.5 2.4V18a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-5.6C4.7 12 4 11.3 4 10z" />
  ),
  "Dairy & Eggs": (
    <path d="M9 3h6v3l2.5 4.5V20a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9.5L9 6zM6.5 13h11" />
  ),
  "Meat, Poultry & Fish": (
    <>
      <path d="M20 12c-2.5-4-6-5.5-9.5-5.5-3 0-5 2-7.5 5.5 2.5 3.5 4.5 5.5 7.5 5.5 3.5 0 7-1.5 9.5-5.5zM20 12l2-3.5M20 12l2 3.5" />
      <circle cx="7.5" cy="11" r=".6" />
    </>
  ),
  "Pantry & Canned Goods": (
    <>
      <ellipse cx="12" cy="5.5" rx="6" ry="2.3" />
      <path d="M6 5.5v13c0 1.3 2.7 2.3 6 2.3s6-1 6-2.3v-13M6 12c0 1.3 2.7 2.3 6 2.3s6-1 6-2.3" />
    </>
  ),
  "Snacks & Sweets": (
    <>
      <circle cx="12" cy="12" r="4.5" />
      <path d="M8 9.8L3 7.5v9l5-2.3M16 9.8l5-2.3v9l-5-2.3" />
    </>
  ),
  Drinks: <path d="M6 8h12l-1.3 12a1 1 0 0 1-1 1H8.3a1 1 0 0 1-1-1zM12 8l1.5-5H17" />,
  "Cleaning & Household": (
    <path d="M9 10h6l1.5 3v7a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7zM10 10V7h4v3M10 7V4h6l1.5 2.5M20 4h.01M20 8h.01" />
  ),
  "Personal Care & Hygiene": (
    <path d="M12 3c3.5 4.2 6 7.3 6 11a6 6 0 0 1-12 0c0-3.7 2.5-6.8 6-11zM9 14.5a3 3 0 0 0 3 3" />
  ),
  Baby: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 5c0-1.7 2.5-1.7 2.5 0M9 12h.01M15 12h.01M9.5 16c1.5 1.3 3.5 1.3 5 0" />
    </>
  ),
  Frozen: (
    <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" />
  ),
};

export function DepartmentIcon({ placement }: { placement: Placement }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {SHAPES[placement]}
    </svg>
  );
}
