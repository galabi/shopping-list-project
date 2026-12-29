import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DEPARTMENTS } from "../shared/departments.ts";
import { type Change, groupByDepartment, neighbourOf } from "../shared/list.ts";
import { AddProducts } from "./AddProducts.tsx";
import { DepartmentSection } from "./DepartmentSection.tsx";
import { ADD_FIELD_ID, optionsButtonId } from "./element-ids.ts";
import { createListStore, type ListStore } from "./list-store.ts";
import { listsApi } from "./lists-api.ts";
import { NoConnection } from "./NoConnection.tsx";
import { ProgressRing } from "./ProgressRing.tsx";
import { useOnline } from "./use-online.ts";

const LIST_PATH = /^\/l\/([^/]+)\/?$/;

export function App() {
  const [store] = useState(() => {
    const id = LIST_PATH.exec(window.location.pathname)?.[1] ?? null;
    // A new list gets its address with its first product, so visits alone leave no empty lists behind.
    return createListStore(listsApi, id, (created) =>
      window.history.replaceState(null, "", `/l/${created}`),
    );
  });
  const { status } = useSyncExternalStore(store.subscribe, store.getState);

  useEffect(() => {
    // Phones sleep and lose signal in a store, so the list is fetched again whenever it may be stale.
    const refresh = () => {
      if (document.visibilityState === "visible") void store.refresh();
    };
    refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [store]);

  if (status === "ready") return <List store={store} />;
  if (status === "loading") {
    return (
      <Message title="Shopping list">
        <p role="status">Opening the list</p>
      </Message>
    );
  }
  if (status === "missing") {
    return (
      <Message title="List not found">
        <p>Check that you copied the whole link, or start a new list.</p>
        <a className="action" href="/">
          Create a new list
        </a>
      </Message>
    );
  }
  return (
    <Message title="Couldn't open the list">
      <p>The list is safe. Check your connection and try again.</p>
      <button className="action" onClick={() => void store.retry()}>
        Try again
      </button>
    </Message>
  );
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="screen">
      <div className="blank">
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}

function List({ store }: { store: ListStore }) {
  const { items, problem } = useSyncExternalStore(store.subscribe, store.getState);
  const online = useOnline();
  const left = items.filter((item) => !item.done).length;
  const groups = groupByDepartment(items, DEPARTMENTS);
  const focusNext = useRef<string | null>(null);

  useEffect(() => {
    if (focusNext.current === null) return;
    document.getElementById(focusNext.current)?.focus({ preventScroll: true });
    focusNext.current = null;
  }, [items]);

  /** A moved or deleted row takes the focused button with it, so focus continues at its neighbour. */
  function changeFromRow(next: Change) {
    if (next.type === "move" || next.type === "delete") {
      const neighbour = neighbourOf(groups, next.id);
      focusNext.current = neighbour ? optionsButtonId(neighbour.id) : ADD_FIELD_ID;
    }
    void store.change(next);
  }

  return (
    <div className="screen">
      <header className="top">
        <div>
          <h1>Shopping list</h1>
          {items.length > 0 && (
            <p role="status">
              {left > 0 ? (
                <>
                  <span className="for-screen-readers">{left} </span>left to pick up
                </>
              ) : (
                "Everything is picked up"
              )}
            </p>
          )}
        </div>
        {items.length > 0 && <ProgressRing left={left} total={items.length} />}
      </header>

      <div className="bar">
        <AddProducts count={items.length} locked={!online} onAdd={store.add} />
        {!online && <NoConnection />}
        {online && problem && (
          <p className="notice" role="alert">
            {problem}
          </p>
        )}
      </div>

      <main className="list">
        {items.length === 0 ? (
          <div className="blank">
            <h2>What do you need?</h2>
            <p>
              Add a product above, or paste a whole list with one product per line. Then use a
              product's menu to choose its department.
            </p>
          </div>
        ) : (
          groups.map((group) => (
            <DepartmentSection key={group.placement} group={group} locked={!online} onChange={changeFromRow} />
          ))
        )}
      </main>
    </div>
  );
}
