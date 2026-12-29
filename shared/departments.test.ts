import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEPARTMENTS, toPlacement, UNSORTED } from "./departments.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("departments (SPEC section 3)", () => {
  it("match the specification, in the same default order", () => {
    const section = read("../docs/SPEC.md")
      .split("### Departments and default order")[1]!
      .split("## 4.")[0]!;
    const fromSpec = [...section.matchAll(/^\d+\. (.+)$/gm)].map((match) => match[1]);
    expect(fromSpec).toHaveLength(11);
    expect(DEPARTMENTS).toEqual(fromSpec);
  });

  it("do not include Unsorted, because Gemini must not guess it", () => {
    expect(DEPARTMENTS).not.toContain(UNSORTED);
  });

  it("cover every expected answer in the D1 test list", () => {
    const rows = [...read("../docs/TEST-PRODUCTS.md").matchAll(/^\| \d+ \| .+? \| (.+?) \|/gm)];
    expect(rows).toHaveLength(20);
    for (const row of rows) expect(DEPARTMENTS).toContain(row[1]);
  });
});

describe("toPlacement (SPEC section 7: closed list)", () => {
  it("keeps a department from the list", () => {
    expect(toPlacement("Frozen")).toBe("Frozen");
  });

  it.each(["Aisle 7", "frozen", "", "toString", null, undefined, 3, { department: "Frozen" }])(
    "turns %j into Unsorted",
    (value) => {
      expect(toPlacement(value)).toBe(UNSORTED);
    },
  );
});
