import { useId, useRef, useState } from "react";
import { UNSORTED } from "../shared/departments.ts";
import { type Change, type Group, type Item, needsSorting } from "../shared/list.ts";
import { DepartmentIcon } from "./DepartmentIcon.tsx";
import { optionsButtonId } from "./element-ids.ts";
import { ProductMenu } from "./ProductMenu.tsx";
import { useGlide } from "./use-glide.ts";

interface Props {
  group: Group;
  /** Whether products nobody has placed are being sorted right now. */
  sorting: boolean;
  locked: boolean;
  onChange: (change: Change) => void;
}

export function DepartmentSection({ group, sorting, locked, onChange }: Props) {
  const titleId = useId();
  const rows = useRef<HTMLUListElement>(null);
  useGlide(rows);
  const kind = group.placement === UNSORTED ? "unsorted" : group.left === 0 ? "done" : "";
  return (
    <section className={`department ${kind}`} aria-labelledby={titleId}>
      <div className="heading">
        <span className="badge">
          <DepartmentIcon placement={group.placement} />
        </span>
        <h2 id={titleId}>{group.placement}</h2>
        <span className="count">
          {group.left > 0 ? group.left : "Done"}
          {group.left > 0 && <span className="for-screen-readers"> left</span>}
        </span>
      </div>
      <ul ref={rows}>
        {group.items.map((item) => (
          <ProductRow
            key={item.id}
            item={item}
            sorting={sorting && needsSorting(item)}
            locked={locked}
            onChange={onChange}
          />
        ))}
      </ul>
    </section>
  );
}

function ProductRow({ item, sorting, locked, onChange }: { item: Item } & Omit<Props, "group">) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <li>
      <label className="product">
        <input
          type="checkbox"
          checked={item.done}
          disabled={locked}
          onChange={(event) => onChange({ type: "setDone", id: item.id, done: event.target.checked })}
        />
        <bdi>{item.name}</bdi>
        {sorting && <span className="sorting">Sorting</span>}
      </label>
      <button
        id={optionsButtonId(item.id)}
        className="more"
        aria-label={`Options for ${item.name}`}
        aria-haspopup="dialog"
        disabled={locked}
        onClick={() => setMenuOpen(true)}
      >
        <svg viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="3" cy="9" r="1.8" />
          <circle cx="9" cy="9" r="1.8" />
          <circle cx="15" cy="9" r="1.8" />
        </svg>
      </button>
      {menuOpen && (
        <ProductMenu item={item} locked={locked} onChange={onChange} onClose={() => setMenuOpen(false)} />
      )}
    </li>
  );
}
