import { UNSORTED } from "../shared/departments.ts";
import type { SortOutcome } from "../shared/list.ts";
import { type Classification, ClassifyError, type Classifier } from "./gemini.ts";
import type { ListsDb } from "./lists-db.ts";

/** Asks Gemini about the products of one list that nobody has placed yet, at most 50 at a time. */
export async function sortList(
  db: ListsDb,
  classify: Classifier,
  model: string,
  dailyCalls: number,
  listId: string,
  again: boolean,
): Promise<SortOutcome | "missing"> {
  const claim = await db.claimProducts(listId, model, dailyCalls, again);
  if (claim.status !== "ok") return claim.status;

  const { call, products } = claim;
  const ids = products.map(({ id }) => id);
  const started = Date.now();
  let result: Classification;
  try {
    result = await classify(products.map(({ name }) => name));
  } catch (error) {
    const outcome = error instanceof ClassifyError ? error.outcome : "error";
    console.error("Sorting failed:", error instanceof Error ? error.message : error);
    const tokens = error instanceof ClassifyError ? error.tokens : undefined;
    await db.finishCall(listId, call, ids, { outcome, duration: Date.now() - started, tokens, placements: [] });
    return outcome === "quota" ? "limit" : "failed";
  }

  const placements = ids.flatMap((id, index) => {
    const placement = result.departments[index];
    return placement ? [{ id, department: placement === UNSORTED ? null : placement }] : [];
  });
  // Products Gemini skipped stay unplaced, so they can be asked about again and the failure is shown.
  const complete = placements.length === ids.length;
  await db.finishCall(listId, call, ids, {
    outcome: complete ? "ok" : "bad_answer",
    duration: Date.now() - started,
    tokens: result.tokens,
    placements,
  });
  return complete ? "done" : "failed";
}
