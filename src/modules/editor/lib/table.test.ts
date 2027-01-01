import { describe, expect, it } from "vitest";
import { editTable, escapeCell, parseTable, setCell } from "./table";

const T = "| a | b |\n|:--|--:|\n| 1 | x \\| y |\n| seul |";

const apply = (source: string, r: number, c: number, value: string) => {
  const edit = setCell(source, r, c, value);
  return edit
    ? source.slice(0, edit.from) + edit.insert + source.slice(edit.to)
    : source;
};

describe("tables", () => {
  it("reads cells, alignment and escaped pipes", () => {
    const { aligns, rows } = parseTable(T);
    expect(aligns).toEqual(["left", "right"]);
    expect(rows.map((r) => r.map((c) => c.text))).toEqual([
      ["a", "b"],
      ["1", "x \\| y"],
      ["seul"],
    ]);
  });
  it("edits one cell without touching the rest", () => {
    expect(apply(T, 1, 0, "99")).toBe(T.replace("| 1 |", "| 99 |"));
    expect(apply(T, 1, 1, "p|q")).toContain("p\\|q");
    expect(apply(T, 2, 1, "neuf")).toContain("| seul | neuf |");
  });
  it("fills empty cells and tables without outer pipes", () => {
    expect(apply("| a | b |\n|---|---|\n|  |  |", 1, 1, "z")).toContain(
      "|  | z |",
    );
    expect(apply("a | b\n--|--\n1 | 2", 1, 1, "z")).toBe("a | b\n--|--\n1 | z");
  });
  it("adds and removes rows and columns", () => {
    const t = "| a | b |\n| --- | ---: |\n| 1 | 2 |";
    expect(editTable(t, { type: "addRow", at: 1 })).toBe(`${t}\n|  |  |`);
    expect(editTable(t, { type: "removeColumn", at: 0 })).toBe(
      "| b |\n| ---: |\n| 2 |",
    );
    expect(editTable(t, { type: "removeRow", at: 0 })).toBe(t);
  });
  it("escapes pipes once", () => {
    expect(escapeCell("a|b")).toBe("a\\|b");
    expect(escapeCell("a\\|b")).toBe("a\\|b");
  });
});
