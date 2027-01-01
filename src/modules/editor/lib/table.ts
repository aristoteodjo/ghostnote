export type Cell = { from: number; to: number; text: string };
export type Align = "left" | "center" | "right" | null;
export type Table = { aligns: Align[]; rows: Cell[][]; lines: Cell[] };
export type Edit = { from: number; to: number; insert: string };

function splitRow(line: string, offset: number): Cell[] {
  const bars: number[] = [];
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\") i++;
    else if (line[i] === "|") bars.push(i);
  }
  const edges = [...bars];
  if (!bars.length || line.slice(0, bars[0]).trim()) edges.unshift(-1);
  if (!bars.length || line.slice((bars.at(-1) ?? 0) + 1).trim()) {
    edges.push(line.length);
  }
  return edges.slice(0, -1).map((edge, i) => {
    const start = edge + 1;
    const raw = line.slice(start, edges[i + 1]);
    const text = raw.trim();
    const lead = text
      ? raw.length - raw.trimStart().length
      : Math.min(1, raw.length);
    const from = offset + start + lead;
    return { from, to: from + text.length, text };
  });
}

function alignOf(cell: string): Align {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  return left ? "left" : null;
}

export function parseTable(source: string): Table {
  let offset = 0;
  const lines = source.split("\n").map((text) => {
    const line = { from: offset, to: offset + text.length, text };
    offset += text.length + 1;
    return line;
  });
  const cells = lines.map((l) => splitRow(l.text, l.from));
  const [header = [], delimiter = [], ...body] = cells;
  return {
    aligns: header.map((_, i) => alignOf(delimiter[i]?.text ?? "")),
    rows: [header, ...body],
    lines: lines.filter((_, i) => i !== 1),
  };
}

export const escapeCell = (text: string) =>
  text
    .replace(/\r?\n/g, "<br>")
    .replace(/(\\*)\|/g, (_, slashes: string) =>
      slashes.length % 2 ? `${slashes}|` : `${slashes}\\|`,
    );

export const unescapeCell = (text: string) => text.replace(/\\\|/g, "|");

const row = (cells: string[]) => `| ${cells.join(" | ")} |`;

/** Smallest edit writing one cell, leaving the rest of the table as typed. */
export function setCell(
  source: string,
  rowIndex: number,
  column: number,
  value: string,
): Edit | null {
  const table = parseTable(source);
  const insert = escapeCell(value.trim());
  const cells = table.rows[rowIndex];
  const line = table.lines[rowIndex];
  if (!cells || !line) return null;
  const cell = cells[column];
  if (cell) {
    if (cell.text === insert) return null;
    return { from: cell.from, to: cell.to, insert };
  }
  if (!insert) return null;
  const texts = table.aligns.map((_, i) => cells[i]?.text ?? "");
  texts[column] = insert;
  return { from: line.from, to: line.to, insert: row(texts) };
}

export type TableOp =
  | { type: "addRow" | "removeRow"; at: number }
  | { type: "addColumn" | "removeColumn"; at: number };

/** Structural edits rewrite the table in a normalized form. */
export function editTable(source: string, op: TableOp): string {
  const table = parseTable(source);
  let aligns = [...table.aligns];
  let rows = table.rows.map((r) => aligns.map((_, i) => r[i]?.text ?? ""));
  if (op.type === "addRow") {
    rows.splice(
      Math.max(1, op.at + 1),
      0,
      aligns.map(() => ""),
    );
  } else if (op.type === "removeRow") {
    if (op.at > 0) rows.splice(op.at, 1);
  } else if (op.type === "addColumn") {
    aligns.splice(op.at + 1, 0, null);
    rows = rows.map((r) => r.toSpliced(op.at + 1, 0, ""));
  } else if (aligns.length > 1) {
    aligns = aligns.toSpliced(op.at, 1);
    rows = rows.map((r) => r.toSpliced(op.at, 1));
  }
  const rule = aligns.map((a) => {
    if (a === "center") return ":---:";
    if (a === "right") return "---:";
    return a === "left" ? ":---" : "---";
  });
  const [header = [], ...body] = rows;
  return [header, rule, ...body].map(row).join("\n");
}
