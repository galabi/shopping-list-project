import { type ReactNode, useId, useRef } from "react";
import { UNSORTED } from "../shared/departments.ts";
import { type Change, type Group, type Item, needsSorting } from "../shared/list.ts";
import { DepartmentIcon } from "./DepartmentIcon.tsx";
import { optionsButtonId } from "./element-ids.ts";
import { Sortable, type SortableFrame } from "./SortableDepartments.tsx";
import { useGlide } from "./use-glide.ts";

interface Props {
  group: Group;
  /** Products that sorting gave up on. Other products nobody has placed are being sorted. */
  stuck: ReadonlySet<string>;
  locked: boolean;
  onChange: (change: Change) => void;
  onOpenMenu: (itemId: string) => void;
}

/** Unsorted always stays on top, so only real departments can be dragged. */
export function DepartmentSection(props: Props) {
  const { placement } = props.group;
  if (placement === UNSORTED) return <Section {...props} />;
  return (
    <Sortable department={placement} disabled={props.locked}>
      {(handle, frame) => <Section {...props} handle={handle} frame={frame} />}
    </Sortable>
  );
}

interface SectionProps extends Props {
  handle?: ReactNode;
  frame?: SortableFrame;
}

function Section({ group, stuck, locked, onChange, onOpenMenu, handle, frame }: SectionProps) {
  const titleId = useId();
  const rows = useRef<HTMLUListElement>(null);
  useGlide(rows);
  const kind = group.placement === UNSORTED ? "unsorted" : group.left === 0 ? "done" : "";
  return (
    <section ref={frame?.ref} style={frame?.style} className={`department ${kind}`} aria-labelledby={titleId}>
      <div className="heading">
        <span className="badge">
          <DepartmentIcon placement={group.placement} />
        </span>
        <h2 id={titleId}>{group.placement}</h2>
        <span className="count">
          {group.left > 0 ? group.left : "Done"}
          {group.left > 0 && <span className="for-screen-readers"> left</span>}
        </span>
        {handle}
      </div>
      <ul ref={rows}>
        {group.items.map((item) => (
          <ProductRow
            key={item.id}
            item={item}
            sorting={needsSorting(item) && !stuck.has(item.id)}
            locked={locked}
            onChange={onChange}
            onOpenMenu={onOpenMenu}
          />
        ))}
      </ul>
    </section>
  );
}

interface RowProps extends Omit<Props, "group" | "stuck"> {
  item: Item;
  sorting: boolean;
}

function ProductRow({ item, sorting, locked, onChange, onOpenMenu }: RowProps) {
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
        onClick={() => onOpenMenu(item.id)}
      >
        <svg viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="3" cy="9" r="1.8" />
          <circle cx="9" cy="9" r="1.8" />
          <circle cx="15" cy="9" r="1.8" />
        </svg>
      </button>
    </li>
  );
}
