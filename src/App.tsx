import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { UNSORTED } from "../shared/departments.ts";
import { type Change, groupByDepartment, type Item, moveDepartment, needsSorting, neighbourOf } from "../shared/list.ts";
import { AddProducts } from "./AddProducts.tsx";
import { DepartmentSection } from "./DepartmentSection.tsx";
import { ADD_FIELD_ID, optionsButtonId } from "./element-ids.ts";
import { readPath } from "./list-path.ts";
import { createListStore, type ListStore } from "./list-store.ts";
import { listsApi } from "./lists-api.ts";
import { NoConnection } from "./NoConnection.tsx";
import { ProductMenu } from "./ProductMenu.tsx";
import { ProgressRing } from "./ProgressRing.tsx";
import { ShareButton } from "./ShareButton.tsx";
import { SortableDepartments } from "./SortableDepartments.tsx";
import { useLiveUpdates } from "./use-live-updates.ts";
import { useOnline } from "./use-online.ts";

export function App() {
  const [store] = useState(() => {
    const path = readPath(window.location.pathname);
    if (path.page === "missing") return null;
    // A new list gets its address with its first product, so visits alone leave no empty lists behind.
    return createListStore(listsApi, path.page === "list" ? path.id : null, (created) =>
      window.history.replaceState(null, "", `/l/${created}`),
    );
  });
  return store ? <OpenList store={store} /> : <ListNotFound />;
}

function OpenList({ store }: { store: ListStore }) {
  const { status, items, listId, waiting } = useSyncExternalStore(store.subscribe, store.getState);

  useEffect(() => {
    // Phones sleep and lose signal in a store, so the list is fetched again whenever it may be stale.
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      store.refresh();
      store.retryNow();
    };
    refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [store]);

  useLiveUpdates(store, status === "missing" ? null : listId);

  const unsaved = waiting > 0;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  if (status === "ready") return <List store={store} />;
  if (status === "missing") return <ListNotFound items={items} onMove={store.moveToNewList} />;
  if (status === "loading") {
    return (
      <Message title="Shopping list">
        <p role="status">Opening the list</p>
      </Message>
    );
  }
  return (
    <Message title="Couldn't open the list">
      <p>Check your connection. The page keeps trying by itself.</p>
      <button className="action" onClick={store.retryNow}>
        Try now
      </button>
    </Message>
  );
}

function ListNotFound({ items = [], onMove }: { items?: Item[]; onMove?: () => void }) {
  if (items.length > 0) {
    return (
      <Message title="This list was deleted">
        <p>Its products are still here. Move them to a new list, then share the new link.</p>
        <button className="action" onClick={onMove}>
          Create a new list with {items.length === 1 ? "1 product" : `${items.length} products`}
        </button>
      </Message>
    );
  }
  return (
    <Message title="List not found">
      <p>Check that you copied the whole link, or start a new list.</p>
      <a className="action" href="/">
        Create a new list
      </a>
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
  const { items, order, listId, draft, problem, sorting, stuck, trouble, waiting } = useSyncExternalStore(store.subscribe, store.getState);
  const online = useOnline();
  const left = items.filter((item) => !item.done).length;
  const unsorted = items.filter((item) => needsSorting(item) && stuck.has(item.id)).length;
  const [menuItemId, setMenuItemId] = useState<string | null>(null);
  const menuItem = items.find((item) => item.id === menuItemId);
  const groups = groupByDepartment(items, order);
  const focusNext = useRef<string | null>(null);

  useEffect(() => {
    if (focusNext.current === null) return;
    document.getElementById(focusNext.current)?.focus({ preventScroll: true });
    focusNext.current = null;
  }, [items]);

  function closeMenu() {
    // The browser returns focus to the button that opened the menu, unless sorting has replaced that row.
    // At this moment the lost focus is on the page itself or still inside the closed menu.
    const lost = document.activeElement === document.body || document.activeElement?.closest("dialog");
    if (menuItemId && lost) {
      document.getElementById(optionsButtonId(menuItemId))?.focus({ preventScroll: true });
    }
    setMenuItemId(null);
  }

  /** A moved or deleted row takes the focused button with it, so focus continues at its neighbour. */
  function changeFromRow(next: Change) {
    if (next.type === "move" || next.type === "delete") {
      const neighbour = neighbourOf(groups, next.id);
      focusNext.current = neighbour ? optionsButtonId(neighbour.id) : ADD_FIELD_ID;
    }
    store.change(next);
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
        {listId && <ShareButton />}
        {items.length > 0 && <ProgressRing left={left} total={items.length} />}
      </header>

      <div className="bar">
        <AddProducts
          count={items.length}
          locked={!online}
          text={draft}
          refusal={problem}
          onType={store.setDraft}
          onAdd={store.add}
        />
        {!online && <NoConnection />}
        {trouble && (
          <div className="notice soft" role="status">
            <p>
              {trouble === "outdated"
                ? "Couldn't check for changes. This list may be out of date."
                : `${waiting === 1 ? "1 change is" : `${waiting} changes are`} not saved yet. Keep this page open.`}
            </p>
            {online && <button onClick={store.retryNow}>Try now</button>}
          </div>
        )}
        {!trouble && unsorted > 0 && sorting !== "working" && (
          <div className="notice soft" role="status">
            <p>
              {sorting !== "limit"
                ? `Couldn't sort ${unsorted === 1 ? "1 product. It's" : `${unsorted} products. They're`} under Unsorted.`
                : "Automatic sorting is used up for today. Choose departments from each product's menu."}
            </p>
            {online && sorting !== "limit" && <button onClick={store.sortAgain}>Try again</button>}
          </div>
        )}
      </div>

      <main className="list">
        {items.length === 0 ? (
          <div className="blank">
            <h2>What do you need?</h2>
            <p>
              Add a product above, or paste a whole list with one product per line. It is sorted by
              department for you.
            </p>
          </div>
        ) : (
          <SortableDepartments
            departments={groups.map(({ placement }) => placement).filter((placement) => placement !== UNSORTED)}
            onMove={(moved, target) =>
              store.change({ type: "reorder", order: moveDepartment(order, moved, target) })
            }
          >
            {groups.map((group) => (
            <DepartmentSection
              key={group.placement}
              group={group}
              stuck={stuck}
              locked={!online}
              onChange={changeFromRow}
              onOpenMenu={setMenuItemId}
            />
            ))}
          </SortableDepartments>
        )}
      </main>

      {/* Outside the departments, so it stays open when sorting moves its product to another one. */}
      {menuItem && (
        <ProductMenu
          key={menuItem.id}
          item={menuItem}
          locked={!online}
          onChange={changeFromRow}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}
