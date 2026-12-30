import { randomBytes } from "node:crypto";
import { z } from "zod";
import { DEPARTMENTS, type Department } from "../shared/departments.ts";
import { LIST_ID } from "../shared/list-id.ts";
import { isFullOrder, MAX_ITEMS, MAX_NAME_LENGTH, type SortOutcome } from "../shared/list.ts";
import type { ListsDb } from "./lists-db.ts";

const MAX_BODY_LENGTH = 200_000;

const Products = z.object({
  products: z
    .array(
      z.object({
        id: z.uuid(),
        name: z
          .string()
          .trim()
          .min(1)
          .max(MAX_NAME_LENGTH)
          // Postgres cannot store a null character or half of a surrogate pair.
          .refine((name) => !name.includes("\0") && name.isWellFormed()),
      }),
    )
    .min(1)
    .max(MAX_ITEMS)
    .refine((products) => new Set(products.map(({ id }) => id)).size === products.length),
});
const ItemChange = z.union([
  z.strictObject({ done: z.boolean() }),
  z.strictObject({ department: z.enum(DEPARTMENTS) }),
]);

const Order = z.object({ order: z.custom<Department[]>(isFullOrder) });
const PAGE = /^[\w-]{1,40}$/;

class Refusal extends Error {
  readonly status: number;
  constructor(status: number, code: "missing" | "invalid" | "full") {
    super(code);
    this.status = status;
  }
}

interface Services {
  getDb: () => ListsDb;
  /** again: the shopper asked for one more try. */
  sort: (db: ListsDb, listId: string, again: boolean) => Promise<SortOutcome | "missing">;
  /** Tells every phone that has the list open. page is the one that made the change and knows already. */
  announce: (listId: string, page: string | null) => Promise<void>;
}

/** What the host offers for work that goes on after the reply was sent. */
interface Host {
  waitUntil?: (work: Promise<unknown>) => void;
}

/** Every change answers with the whole list, so a phone is corrected by each reply it gets. */
export function createApi({ getDb, sort, announce }: Services) {
  return async function api(request: Request, host: Host = {}): Promise<Response> {
    try {
      const { answer, changed } = await handle(getDb(), sort, request);
      if (changed) {
        const page = request.headers.get("x-page");
        // The change is saved, and other phones also look for themselves now and then, so this may fail.
        const announced = announce(changed, page && PAGE.test(page) ? page : null).catch((error: unknown) =>
          console.error("Announcing failed", error),
        );
        // Waiting here could make a saved change look unsaved to the browser, which would send it again.
        if (host.waitUntil) host.waitUntil(announced);
        else await announced;
      }
      return json(200, answer);
    } catch (error) {
      if (error instanceof Refusal) return json(error.status, { error: error.message });
      console.error("API failure", error);
      return json(500, { error: "failed" });
    }
  };
}

interface Handled {
  answer: object;
  /** The list other phones should look at again. */
  changed?: string;
}

async function handle(db: ListsDb, sort: Services["sort"], request: Request): Promise<Handled> {
  const [, root, listId, items, itemId, ...rest] = new URL(request.url).pathname.split("/").slice(1);
  const route = `${request.method} ${[root, listId && ":list", items, itemId && ":item", ...rest].filter(Boolean).join("/")}`;

  if (route === "POST lists") {
    const id = randomBytes(16).toString("base64url");
    await db.createList(id);
    return { answer: { id } };
  }
  if (!listId || !LIST_ID.test(listId)) throw new Refusal(404, "missing");

  switch (route) {
    case "GET lists/:list":
      break;
    case "POST lists/:list/items": {
      const { products } = await read(request, Products);
      const result = await db.addItems(listId, products);
      if (result === "missing") throw new Refusal(404, "missing");
      if (result === "full") throw new Refusal(409, "full");
      break;
    }
    case "PATCH lists/:list/items/:item": {
      const id = readItemId(itemId);
      const change = await read(request, ItemChange);
      if ("done" in change) await db.setDone(listId, id, change.done);
      else await db.move(listId, id, change.department);
      break;
    }
    case "DELETE lists/:list/items/:item":
      await db.deleteItem(listId, readItemId(itemId));
      break;
    case "PUT lists/:list/order":
      await db.setOrder(listId, (await read(request, Order)).order);
      break;
    case "POST lists/:list/sort": {
      const outcome = await sort(db, listId, new URL(request.url).searchParams.has("again"));
      if (outcome === "missing") throw new Refusal(404, "missing");
      const sorted = outcome === "done" || outcome === "failed";
      return { answer: { outcome }, changed: sorted ? listId : undefined };
    }
    default:
      throw new Refusal(404, "missing");
  }

  const current = await db.getList(listId);
  if (!current) throw new Refusal(404, "missing");
  return { answer: current, changed: request.method === "GET" ? undefined : listId };
}

async function read<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const text = await request.text();
  if (text.length > MAX_BODY_LENGTH) throw new Refusal(413, "invalid");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Refusal(400, "invalid");
  }
  const result = schema.safeParse(body);
  if (!result.success) throw new Refusal(400, "invalid");
  return result.data;
}

function readItemId(value: string | undefined): string {
  const result = z.uuid().safeParse(value);
  if (!result.success) throw new Refusal(400, "invalid");
  return result.data;
}

function json(status: number, body: object): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
