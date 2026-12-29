import { useEffect, useReducer, useRef } from "react";
import { DEPARTMENTS } from "../shared/departments.ts";
import { type Change, changeList, groupByDepartment, neighbourOf } from "../shared/list.ts";
import { AddProducts } from "./AddProducts.tsx";
import { DepartmentSection } from "./DepartmentSection.tsx";
import { ADD_FIELD_ID, optionsButtonId } from "./element-ids.ts";
import { NoConnection } from "./NoConnection.tsx";
import { ProgressRing } from "./ProgressRing.tsx";
import { useOnline } from "./use-online.ts";

/** The list lives in memory for now and is lost on refresh. The database replaces that next. */
export function App() {
  const [items, change] = useReducer(changeList, []);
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
    change(next);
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
        <AddProducts
          count={items.length}
          locked={!online}
          onAdd={(names) =>
            change({ type: "add", products: names.map((name) => ({ id: newId(), name })) })
          }
        />
        {!online && <NoConnection />}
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

let lastId = 0;
/** Only unique within this page. The server creates the real ids once there is a database. */
function newId() {
  lastId += 1;
  return `local-${lastId}`;
}
