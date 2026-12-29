import { useReducer } from "react";
import { DEPARTMENTS } from "../shared/departments.ts";
import { changeList, groupByDepartment } from "../shared/list.ts";
import { AddProducts } from "./AddProducts.tsx";
import { DepartmentSection } from "./DepartmentSection.tsx";
import { ProgressRing } from "./ProgressRing.tsx";
import { useOnline } from "./use-online.ts";

/** The list lives in memory for now and is lost on refresh. The database replaces that next. */
export function App() {
  const [items, change] = useReducer(changeList, []);
  const online = useOnline();
  const left = items.filter((item) => !item.done).length;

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

      <AddProducts
        count={items.length}
        locked={!online}
        onAdd={(names) =>
          change({ type: "add", products: names.map((name) => ({ id: newId(), name })) })
        }
      />

      {!online && (
        <p className="notice" role="alert">
          No connection. You can read the list, but changes won't save.
        </p>
      )}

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
          groupByDepartment(items, DEPARTMENTS).map((group) => (
            <DepartmentSection key={group.placement} group={group} locked={!online} onChange={change} />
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
