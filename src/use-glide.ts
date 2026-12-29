import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * Lets rows glide to their new place instead of jumping, so a checked product can be followed by eye.
 * Positions are measured inside the list: when something above changes height, the whole list moves
 * together with its heading and nothing should glide.
 */
export function useGlide(container: RefObject<HTMLElement | null>) {
  const tops = useRef(new Map<Element, number>());

  useLayoutEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<Element, number>();
    const listTop = container.current?.offsetTop ?? 0;
    for (const row of container.current?.children ?? []) {
      if (!(row instanceof HTMLElement)) continue;
      const top = row.offsetTop - listTop;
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
