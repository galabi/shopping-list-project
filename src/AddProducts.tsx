import { type FormEvent, type KeyboardEvent, useRef, useState } from "react";
import { whyNotAdd } from "../shared/list.ts";
import { parseProducts } from "../shared/parse-products.ts";

interface Props {
  count: number;
  locked: boolean;
  onAdd: (names: string[]) => void;
}

export function AddProducts({ count, locked, onAdd }: Props) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const names = parseProducts(text);
    if (names.length === 0) return;
    const reason = whyNotAdd(count, names);
    setProblem(reason);
    // On a problem the text stays in the field, so a pasted list is not lost.
    if (reason) return;
    onAdd(names);
    setText("");
    field.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter while composing (for example Japanese or predictive input) picks a word, it does not submit.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form className="add" onSubmit={submit}>
      <div className="field">
        <textarea
          ref={field}
          dir="auto"
          rows={1}
          aria-label="Add products, one per line"
          aria-describedby={problem ? "add-problem" : undefined}
          placeholder="Add or paste products"
          enterKeyHint="done"
          value={text}
          disabled={locked}
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
          }}
          onKeyDown={onKeyDown}
        />
        <button aria-label="Add" disabled={locked}>
          <svg viewBox="0 0 18 18" aria-hidden="true">
            <path d="M9 2v14M2 9h14" />
          </svg>
        </button>
      </div>
      {problem && (
        <p id="add-problem" className="problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
