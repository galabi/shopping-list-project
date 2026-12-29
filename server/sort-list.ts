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
): Promise<SortOutcome | "missing"> {
  const claim = await db.claimProducts(listId, model, dailyCalls);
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
    await db.finishCall(listId, call, ids, { outcome, duration: Date.now() - started, placements: [] });
    return outcome === "quota" ? "limit" : "failed";
  }
  await db.finishCall(listId, call, ids, {
    outcome: "ok",
    duration: Date.now() - started,
    tokens: result.tokens,
    placements: ids.map((id, index) => ({ id, department: result.departments[index] ?? null })),
  });
  return "done";
}
