import { useId, useState } from "react";
import { UNSORTED } from "../shared/departments.ts";
import type { Change, Group, Item } from "../shared/list.ts";
import { ProductMenu } from "./ProductMenu.tsx";

interface Props {
  group: Group;
  locked: boolean;
  onChange: (change: Change) => void;
}

export function DepartmentSign({ group, locked, onChange }: Props) {
  const titleId = useId();
  const kind = group.placement === UNSORTED ? "unsorted" : group.left === 0 ? "done" : "";
  return (
    <section className={`department ${kind}`} aria-labelledby={titleId}>
      <div className="sign">
        <h2 id={titleId}>{group.placement}</h2>
        <span>{group.left > 0 ? `${group.left} left` : "Done"}</span>
      </div>
      <ul>
        {group.items.map((item) => (
          <ProductRow key={item.id} item={item} locked={locked} onChange={onChange} />
        ))}
      </ul>
    </section>
  );
}

function ProductRow({ item, locked, onChange }: { item: Item } & Omit<Props, "group">) {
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
      </label>
      <button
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
