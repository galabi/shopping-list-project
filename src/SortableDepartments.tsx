import {
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { type CSSProperties, type ReactNode, useState } from "react";
import type { Department } from "../shared/departments.ts";
import { DepartmentIcon } from "./DepartmentIcon.tsx";
import { sectionAt } from "./section-at.ts";

/** Aims with the middle of the dragged heading, which the finger or the arrow keys move. */
const underHeading: CollisionDetection = ({ collisionRect, droppableContainers, droppableRects }) => {
  const sections = droppableContainers.flatMap(({ id }) => {
    const rect = droppableRects.get(id);
    return rect ? [{ id, top: rect.top, bottom: rect.bottom }] : [];
  });
  const id = sectionAt(collisionRect.top + collisionRect.height / 2, sections);
  return id === null ? [] : [{ id }];
};

interface Props {
  /** The departments on screen, in their current order. */
  departments: Department[];
  onMove: (moved: Department, target: Department) => void;
  children: ReactNode;
}

/** While dragging only the heading follows the finger, so a long department does not cover the others. */
export function SortableDepartments({ departments, onMove, children }: Props) {
  const [dragged, setDragged] = useState<Department | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragged(null);
    if (over && over.id !== active.id) onMove(active.id as Department, over.id as Department);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={underHeading}
      onDragStart={({ active }) => setDragged(active.id as Department)}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragged(null)}
    >
      <SortableContext items={departments} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
      <DragOverlay>
        {dragged && (
          <div className="heading dragged">
            <span className="badge">
              <DepartmentIcon placement={dragged} />
            </span>
            <h2>{dragged}</h2>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

interface SortableProps {
  department: Department;
  disabled: boolean;
  children: (handle: ReactNode, frame: SortableFrame) => ReactNode;
}
export interface SortableFrame {
  ref: (element: HTMLElement | null) => void;
  style: CSSProperties;
}

export function Sortable({ department, disabled, children }: SortableProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: department, disabled });
  const handle = (
    <button
      ref={setActivatorNodeRef}
      className="handle"
      {...attributes}
      {...listeners}
      aria-label={`Move ${department}`}
      disabled={disabled}
    >
      <svg viewBox="0 0 18 18" aria-hidden="true">
        <path d="M2 5h14M2 9h14M2 13h14" />
      </svg>
    </button>
  );
  return children(handle, {
    ref: setNodeRef,
    style: {
      transform: transform ? `translateY(${transform.y}px)` : undefined,
      transition,
      opacity: isDragging ? 0.35 : undefined,
    },
  });
}
