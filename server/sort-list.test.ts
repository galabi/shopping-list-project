import { expect, it, vi } from "vitest";
import { ClassifyError, type Classifier } from "./gemini.ts";
import type { Claim, ListsDb } from "./lists-db.ts";
import { sortList } from "./sort-list.ts";

const products = [{ id: "a", name: "milk" }, { id: "b", name: "???" }];
function setup(claim: Claim, classify: Classifier) {
  const finish = vi.fn(async () => {});
  const db = { claimProducts: async () => claim, finishCall: finish } as unknown as ListsDb;
  return { finish, run: () => sortList(db, classify, "test-model", 100, "list", false) };
}
const good: Classifier = async () => ({ departments: ["Dairy & Eggs", "Unsorted"], tokens: { input: 1, output: 2 } });

it("saves the departments and what the call used", async () => {
  const { finish, run } = setup({ status: "ok", call: 7, products }, good);
  expect(await run()).toBe("done");
  expect(finish).toHaveBeenCalledExactlyOnceWith(
    "list",
    7,
    products.map(({ id }) => id),
    expect.objectContaining({ outcome: "ok", tokens: { input: 1, output: 2 }, placements: [{ id: "a", department: "Dairy & Eggs" }, { id: "b", department: null }] }),
  );
});

it("releases the products and records the reason when Gemini fails", async () => {
  const { finish, run } = setup({ status: "ok", call: 7, products }, async () => Promise.reject(new ClassifyError("timeout")));
  expect(await run()).toBe("failed");
  expect(finish).toHaveBeenCalledWith("list", 7, ["a", "b"], expect.objectContaining({ outcome: "timeout", placements: [] }));
});

it("saves what was answered, and reports a failure for products that were skipped", async () => {
  const { finish, run } = setup({ status: "ok", call: 7, products }, async () => ({ departments: ["Dairy & Eggs", null], tokens: { input: 1, output: 2 } }));
  expect(await run()).toBe("failed");
  expect(finish).toHaveBeenCalledWith("list", 7, ["a", "b"], expect.objectContaining({ outcome: "bad_answer", placements: [{ id: "a", department: "Dairy & Eggs" }] }));
});

it("asks for another try when only the minute limit was reached", async () => {
  const tokens = { input: 3, output: 4 };
  const { finish, run } = setup({ status: "ok", call: 7, products }, async () => Promise.reject(new ClassifyError("rate_limit", "", tokens)));
  expect(await run()).toBe("failed");
  expect(finish).toHaveBeenCalledWith("list", 7, ["a", "b"], expect.objectContaining({ outcome: "rate_limit", tokens }));
});

it.each(["nothing", "busy", "limit", "missing"] as const)("does not call Gemini when the claim says %s", async (status) => {
  const classify = vi.fn(good);
  expect(await setup({ status }, classify).run()).toBe(status);
  expect(classify).not.toHaveBeenCalled();
});

it("reports the daily limit when Google says the quota is used up", async () => {
  const { run } = setup({ status: "ok", call: 7, products }, async () => Promise.reject(new ClassifyError("quota")));
  expect(await run()).toBe("limit");
});
