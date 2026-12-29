import { type FormEvent, type KeyboardEvent, useRef, useState } from "react";
import { whyNotAdd } from "../shared/list.ts";
import { parseProducts } from "../shared/parse-products.ts";
import { ADD_FIELD_ID } from "./element-ids.ts";

interface Props {
  count: number;
  locked: boolean;
  /** Resolves to whether the products were saved. */
  onAdd: (names: string[]) => Promise<boolean>;
}

export function AddProducts({ count, locked, onAdd }: Props) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const names = parseProducts(text);
    if (names.length === 0) return;
    const reason = whyNotAdd(count, names);
    setProblem(reason);
    // On a problem the text stays in the field, so a pasted list is not lost.
    if (reason) return;
    setText("");
    field.current?.focus();
    if (!(await onAdd(names))) {
      // Nothing typed may be lost: failed products return to the field, before anything typed since.
      setText((typedSince) => [...names, typedSince].join("\n").trimEnd());
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter while composing (for example in Japanese) picks a word, it does not submit.
    // Safari can report isComposing as false for that key, but still gives it the code 229.
    const composing = event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
    if (event.key === "Enter" && !event.shiftKey && !composing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form className="add" onSubmit={submit}>
      <div className="field">
        <textarea
          ref={field}
        id={ADD_FIELD_ID}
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
