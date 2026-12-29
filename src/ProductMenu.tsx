import { useEffect, useRef } from "react";
import { DEPARTMENTS } from "../shared/departments.ts";
import type { Change, Item } from "../shared/list.ts";
import { DepartmentIcon } from "./DepartmentIcon.tsx";
import { NoConnection } from "./NoConnection.tsx";

interface Props {
  item: Item;
  locked: boolean;
  onChange: (change: Change) => void;
  onClose: () => void;
}

/** A native modal dialog: the browser keeps focus inside, closes on Escape and returns focus. */
export function ProductMenu({ item, locked, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // No cleanup: closing here would fire onClose when StrictMode runs the effect twice.
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  function choose(change: Change) {
    dialog.current?.close();
    onChange(change);
  }

  return (
    <dialog
      ref={dialog}
      className="menu"
      aria-label={`Options for ${item.name}`}
      onClose={onClose}
      onClick={(event) => {
        // The dialog itself is only hit on the backdrop, because its content fills it.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="menu-content">
        {locked && <NoConnection />}
        <h2>
          Move <bdi>{item.name}</bdi> to
        </h2>
        {DEPARTMENTS.map((department) => (
          <button
            key={department}
            disabled={locked}
            aria-current={department === item.placement || undefined}
            onClick={() => choose({ type: "move", id: item.id, department })}
          >
            <DepartmentIcon placement={department} />
            {department}
          </button>
        ))}
        <button
          className="delete"
          disabled={locked}
          onClick={() => choose({ type: "delete", id: item.id })}
        >
          Delete product
        </button>
        <button onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </dialog>
  );
}
