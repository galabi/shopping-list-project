import { expect, it } from "vitest";
import { readPath } from "./list-path.ts";

const id = "S3GRruINwsIuLg5VZJmNfg";

it("starts a new list only at the front page", () => {
  expect(readPath("/")).toEqual({ page: "new" });
});
it.each([`/l/${id}`, `/l/${id}/`])("opens the list at %s", (path) => {
  expect(readPath(path)).toEqual({ page: "list", id });
});
it.each(["/l/", "/l", "/l/short", `/l/${id}/x`, `/l/${id}.`, "/other"])("finds no list at %s", (path) => {
  expect(readPath(path)).toEqual({ page: "missing" });
});
