import { type RefObject, useLayoutEffect, useRef } from "react";

/** Lets rows glide to their new place instead of jumping, so a checked product can be followed by eye. */
export function useGlide(container: RefObject<HTMLElement | null>) {
  const tops = useRef(new Map<Element, number>());

  useLayoutEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<Element, number>();
    for (const row of container.current?.children ?? []) {
      if (!(row instanceof HTMLElement)) continue;
      const top = row.offsetTop;
      const before = tops.current.get(row);
      next.set(row, top);
      if (!still && before !== undefined && before !== top) {
        row.animate([{ transform: `translateY(${before - top}px)` }, { transform: "none" }], {
          duration: 380,
          easing: "cubic-bezier(.3, 1, .3, 1)",
        });
      }
    }
    tops.current = next;
  });
}
