import { createClient } from "@supabase/supabase-js";
import { type Department, toPlacement } from "../shared/departments.ts";
import { type Item, MAX_ITEMS } from "../shared/list.ts";

export interface ListsDb {
  createList(id: string): Promise<void>;
  /** The products in the order they were typed, or null when there is no such list. */
  getItems(listId: string): Promise<Item[] | null>;
  addItems(listId: string, products: { id: string; name: string }[]): Promise<"ok" | "missing" | "full">;
  setDone(listId: string, itemId: string, done: boolean): Promise<void>;
  move(listId: string, itemId: string, department: Department): Promise<void>;
  deleteItem(listId: string, itemId: string): Promise<void>;
}

interface ItemRow {
  id: string;
  name: string;
  department: string | null;
  placed_by: Item["placedBy"];
  done: boolean;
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
    async getItems(listId) {
      const list = check(
        await client
          .from("lists")
          .select("items(id, name, department, placed_by, done)")
          .eq("id", listId)
          .order("position", { referencedTable: "items" })
          .maybeSingle<{ items: ItemRow[] }>(),
      );
      return list && list.items.map(toItem);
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
  };
}

function toItem(row: ItemRow): Item {
  const { id, name, done } = row;
  return { id, name, placement: toPlacement(row.department), placedBy: row.placed_by, done };
}

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`Database: ${result.error.message}`);
  return result.data;
}
