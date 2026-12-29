import { LIST_ID } from "../shared/list-id.ts";

export type Page = { page: "new" } | { page: "list"; id: string } | { page: "missing" };

/** A cut-off link must not look like a new list: whoever sent it would never see what is added there. */
export function readPath(path: string): Page {
  if (path === "/") return { page: "new" };
  const id = /^\/l\/([^/]+)\/?$/.exec(path)?.[1];
  return id && LIST_ID.test(id) ? { page: "list", id } : { page: "missing" };
}
