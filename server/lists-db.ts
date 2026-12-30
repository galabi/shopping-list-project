import { createClient } from "@supabase/supabase-js";
import { DEPARTMENTS, type Department, toPlacement } from "../shared/departments.ts";
import { isFullOrder, type Item, MAX_ITEMS, type Snapshot } from "../shared/list.ts";
import type { ClassifyError } from "./gemini.ts";

export interface ListsDb {
  createList(id: string): Promise<void>;
  /** The products in the order they were typed, or null when there is no such list. */
  getList(listId: string): Promise<Snapshot | null>;
  setOrder(listId: string, order: readonly Department[]): Promise<void>;
  addItems(listId: string, products: { id: string; name: string }[]): Promise<"ok" | "missing" | "full">;
  setDone(listId: string, itemId: string, done: boolean): Promise<void>;
  move(listId: string, itemId: string, department: Department): Promise<void>;
  deleteItem(listId: string, itemId: string): Promise<void>;
  /**
   * Reserves unplaced products for one Gemini call and counts it against the day's limit. again: also
   * products whose two tries failed.
   */
  claimProducts(listId: string, model: string, dailyCalls: number, again: boolean): Promise<Claim>;
  /** Records the call and saves its placements, except where a person has chosen in the meantime. */
  finishCall(listId: string, call: number, claimed: string[], result: CallResult): Promise<void>;
}

export type Claim =
  | { status: "ok"; call: number; products: { id: string; name: string }[] }
  | { status: "missing" | "nothing" | "busy" | "limit" };

export interface CallResult {
  outcome: "ok" | ClassifyError["outcome"];
  duration: number;
  tokens?: { input: number; output: number };
  /** A null department means Gemini was unsure. Products left out can be asked about again. */
  placements: { id: string; department: Department | null }[];
}

interface ItemRow {
  id: string;
  name: string;
  department: string | null;
  placed_by: Item["placedBy"];
  done: boolean;
  sort_failed: boolean;
}

export function supabaseListsDb(url: string, secretKey: string): ListsDb {
  const client = createClient(url, secretKey, {
    // Together with the 4 second limit in the database, both calls of a request end before the browser
    // gives up at 10 seconds and sends the change again.
    db: { timeout: 4_500 },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Every statement names the list too, so an item id alone gives no access to another list.
  const update = async (listId: string, itemId: string, values: Partial<ItemRow>) =>
    check(await client.from("items").update(values).eq("list_id", listId).eq("id", itemId));

  return {
    async createList(id) {
      check(await client.from("lists").insert({ id }));
    },
    async getList(listId) {
      const list = check(
        await client
          .from("lists")
          .select("department_order, items(id, name, department, placed_by, done, sort_failed)")
          .eq("id", listId)
          .order("position", { referencedTable: "items" })
          .maybeSingle<{ department_order: unknown; items: ItemRow[] }>(),
      );
      if (!list) return null;
      // A list saved before the departments changed falls back to the default order.
      const order = isFullOrder(list.department_order) ? list.department_order : DEPARTMENTS;
      return { items: list.items.map(toItem), order };
    },
    async setOrder(listId, order) {
      check(await client.from("lists").update({ department_order: order }).eq("id", listId));
    },
    async addItems(listId, products) {
      return check(
        await client.rpc("add_items", { p_list_id: listId, p_items: products, p_max: MAX_ITEMS }),
      );
    },
    async setDone(listId, itemId, done) {
      await update(listId, itemId, { done });
    },
    async move(listId, itemId, department) {
      await update(listId, itemId, { department, placed_by: "person" });
    },
    async deleteItem(listId, itemId) {
      check(await client.from("items").delete().eq("list_id", listId).eq("id", itemId));
    },
    async claimProducts(listId, model, dailyCalls, again) {
      return check(
        await client.rpc("claim_products", {
          p_list_id: listId,
          p_model: model,
          p_daily_calls: dailyCalls,
          p_again: again,
        }),
      );
    },
    async finishCall(listId, call, claimed, { outcome, duration, tokens, placements }) {
      check(
        await client.rpc("finish_call", {
          p_list_id: listId,
          p_call: call,
          p_claimed: claimed,
          p_outcome: outcome,
          p_duration_ms: duration,
          p_input_tokens: tokens?.input ?? null,
          p_output_tokens: tokens?.output ?? null,
          p_placements: placements,
        }),
      );
    },
  };
}

function toItem(row: ItemRow): Item {
  const { id, name, done } = row;
  const item: Item = { id, name, placement: toPlacement(row.department), placedBy: row.placed_by, done };
  return row.sort_failed ? { ...item, sortFailed: true } : item;
}

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`Database: ${result.error.message}`);
  return result.data;
}
