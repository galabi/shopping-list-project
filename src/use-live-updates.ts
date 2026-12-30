import { useEffect } from "react";
import type { ListStore } from "./list-store.ts";
import { PAGE } from "./lists-api.ts";

const POLL = 15_000;

/**
 * Fetches the list whenever another phone changes it. While the live connection is down the page looks for
 * itself every 15 seconds, so changes come later but still come.
 */
export function useLiveUpdates(store: ListStore, listId: string | null) {
  useEffect(() => {
    if (!listId) return;
    let live = false;
    let stopped = false;
    let stop = () => {};
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    // Loaded apart, so the list itself is on screen sooner.
    void import("./live.ts").then(
      ({ subscribeToList }) => {
        if (stopped || !url || !key) return;
        stop = subscribeToList({ url, key }, listId, PAGE, {
          onChange: store.changedElsewhere,
          onLive(now) {
            // Something may have changed before the connection was up.
            if (now && !live) store.changedElsewhere();
            live = now;
          },
        });
      },
      (error: unknown) => console.error("Live updates did not load", error),
    );
    const poll = setInterval(() => {
      if (!live && document.visibilityState === "visible") store.changedElsewhere();
    }, POLL);
    return () => {
      stopped = true;
      clearInterval(poll);
      stop();
    };
  }, [store, listId]);
}
