import { syntaxTree } from "@codemirror/language";
import {
  type ChangeSpec,
  EditorSelection,
  type EditorState,
  type Line,
  type StateCommand,
} from "@codemirror/state";
import { enclosing, inlineMarks } from "./marks";
import { linePrefix } from "./prefix";

const INLINE = {
  bold: { mark: "**", node: "StrongEmphasis" },
  italic: { mark: "*", node: "Emphasis" },
  strike: { mark: "~~", node: "Strikethrough" },
  code: { mark: "`", node: "InlineCode" },
} as const;

export type InlineFormat = keyof typeof INLINE;

export const toggleInline =
  (format: InlineFormat): StateCommand =>
  ({ state, dispatch }) => {
    const { mark, node } = INLINE[format];
    const spec = state.changeByRange((range) => {
      const target = range.empty ? (state.wordAt(range.head) ?? range) : range;
      const existing = enclosing(state, target.from, target.to, node);
      if (existing) {
        const changes = state.changes(inlineMarks(existing) ?? []);
        return {
          changes,
          range: EditorSelection.range(
            changes.mapPos(range.anchor),
            changes.mapPos(range.head),
          ),
        };
      }
      if (target.empty) {
        return {
          changes: { from: range.head, insert: mark + mark },
          range: EditorSelection.cursor(range.head + mark.length),
        };
      }
      // Markers never span blocks: wrap the text of each line on its own.
      const changes: ChangeSpec[] = [];
      for (const line of linesIn(state, target.from, target.to)) {
        const from = Math.max(target.from, linePrefix(state, line).end);
        const to = Math.min(target.to, line.to);
        const text = state.sliceDoc(from, Math.max(from, to));
        const start = from + text.length - text.trimStart().length;
        const end = from + text.trimEnd().length;
        if (end > start) {
          changes.push(
            { from: start, insert: mark },
            { from: end, insert: mark },
          );
        }
      }
      const set = state.changes(changes);
      return {
        changes: set,
        range: EditorSelection.range(
          set.mapPos(range.anchor, range.anchor <= range.head ? 1 : -1),
          set.mapPos(range.head, range.anchor <= range.head ? -1 : 1),
        ),
      };
    });
    if (spec.changes.empty) return false;
    dispatch(
      state.update(spec, { userEvent: "input.format", scrollIntoView: true }),
    );
    return true;
  };

function linesIn(state: EditorState, from: number, to: number): Line[] {
  const out: Line[] = [];
  for (let pos = from; ; ) {
    const line = state.doc.lineAt(pos);
    out.push(line);
    if (line.to >= to) return out;
    pos = line.to + 1;
  }
}

function inCode(state: EditorState, pos: number) {
  for (const name of ["FencedCode", "CodeBlock"]) {
    if (enclosing(state, pos, pos, name)) return true;
  }
  return false;
}

function rewriteLines(
  edit: (state: EditorState, lines: Line[]) => ChangeSpec[],
): StateCommand {
  return ({ state, dispatch }) => {
    const { from, to } = state.selection.main;
    const all = linesIn(state, from, to);
    const lines = all.length > 1 ? all.filter((l) => l.text.trim()) : all;
    if (!lines.length || inCode(state, from)) return false;
    const changes = state.changes(edit(state, lines));
    if (changes.empty) return false;
    dispatch(
      state.update({
        changes,
        selection: state.selection.map(changes, 1),
        userEvent: "input.format",
        scrollIntoView: true,
      }),
    );
    return true;
  };
}

/** Same level again, or 0, returns to a paragraph. */
export const setHeading = (level: number): StateCommand =>
  rewriteLines((state, lines) =>
    lines.map((line) => {
      const prefix = linePrefix(state, line);
      const from = prefix.heading
        ? line.from + line.text.indexOf("#".repeat(prefix.heading))
        : prefix.end;
      const next = level && level !== prefix.heading ? level : 0;
      return {
        from,
        to: prefix.end,
        insert: next ? `${"#".repeat(next)} ` : "",
      };
    }),
  );

export type ListKind = "bullet" | "ordered" | "task";

export const toggleList = (kind: ListKind): StateCommand =>
  rewriteLines((state, lines) => {
    const prefixes = lines.map((l) => linePrefix(state, l));
    const isKind = (list: (typeof prefixes)[number]["list"]) =>
      !!list &&
      (kind === "task"
        ? list.checked !== null
        : list.checked === null && list.ordered === (kind === "ordered"));
    const off = prefixes.every((p) => isKind(p.list));
    return lines.map((line, i) => {
      const prefix = prefixes[i] ?? linePrefix(state, line);
      const body = line.text.slice(prefix.quoteEnd - line.from);
      const indent = /^[ \t]*/.exec(body)?.[0].length ?? 0;
      const from = prefix.quoteEnd + indent;
      const markers =
        /^(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\](?:[ \t]+|$))?)?/;
      const old = prefix.list ? markers.exec(body.slice(indent)) : null;
      const marker = { bullet: "- ", ordered: `${i + 1}. `, task: "- [ ] " };
      return {
        from,
        to: from + (old?.[0].length ?? 0),
        insert: off ? "" : marker[kind],
      };
    });
  });

export const toggleQuote: StateCommand = rewriteLines((state, lines) => {
  const off = lines.every((l) => linePrefix(state, l).quoteDepth > 0);
  return lines.map((line) =>
    off
      ? {
          from: line.from,
          to:
            line.from + (/^[ \t]{0,3}>[ \t]?/.exec(line.text)?.[0].length ?? 0),
        }
      : { from: line.from, insert: "> " },
  );
});

export const insertCodeBlock: StateCommand = ({ state, dispatch }) => {
  const { from, to } = state.selection.main;
  if (inCode(state, from)) return false;
  const first = state.doc.lineAt(from);
  const last = state.doc.lineAt(to);
  const body = state.sliceDoc(first.from, last.to);
  dispatch(
    state.update({
      changes: {
        from: first.from,
        to: last.to,
        insert: `\`\`\`\n${body}\n\`\`\``,
      },
      selection: { anchor: first.from + 4 + body.length },
      userEvent: "input.format",
      scrollIntoView: true,
    }),
  );
  return true;
};

export const insertTable: StateCommand = ({ state, dispatch }) => {
  const line = state.doc.lineAt(state.selection.main.head);
  const lead = line.text.trim() ? "\n\n" : "";
  const table = "| Colonne 1 | Colonne 2 |\n| --- | --- |\n|  |  |";
  const at = line.to;
  const insert = `${lead}${table}\n\n`;
  dispatch(
    state.update({
      changes: { from: at, insert },
      selection: { anchor: at + insert.length },
      userEvent: "input.format",
      scrollIntoView: true,
    }),
  );
  return true;
};

export type LinkTarget = {
  from: number;
  to: number;
  text: string;
  url: string;
};

export function linkAtSelection(state: EditorState): LinkTarget {
  const { main } = state.selection;
  const node = enclosing(state, main.from, main.to, "Link");
  const url = node?.getChild("URL");
  const marks = node?.getChildren("LinkMark");
  if (node && url && marks?.[0] && marks[1]) {
    return {
      from: node.from,
      to: node.to,
      text: state.sliceDoc(marks[0].to, marks[1].from),
      url: state.sliceDoc(url.from, url.to),
    };
  }
  const word = main.empty ? (state.wordAt(main.head) ?? main) : main;
  const text = state.sliceDoc(word.from, word.to);
  return { from: word.from, to: word.to, text, url: "" };
}

export function linkMarkdown(text: string, url: string): string {
  const target = /[\s()<>]/.test(url)
    ? `<${url.replace(/[<>]/g, encodeURIComponent)}>`
    : url;
  return `[${text || url}](${target})`;
}

/** Typing Enter after an opening fence writes the closing one. */
export const closeFence: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  const open = /^(\s*)(`{3,}|~{3,})[\w+#.-]*$/.exec(line.text);
  if (!open || !main.empty || main.head !== line.to) return false;
  let fences = 0;
  for (const text of state.doc.iterLines()) {
    if (/^\s*(`{3,}|~{3,})/.test(text)) fences++;
  }
  if (fences % 2 === 0) return false;
  const indent = open[1] ?? "";
  dispatch(
    state.update({
      changes: {
        from: line.to,
        insert: `\n${indent}\n${indent}${open[2]}`,
      },
      selection: { anchor: line.to + 1 + indent.length },
      userEvent: "input",
      scrollIntoView: true,
    }),
  );
  return true;
};

/** Leaves a code block that ends the document. */
export const exitCodeBlock: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const block = enclosing(state, main.head, main.head, "FencedCode");
  if (!main.empty || !block || block.to !== state.doc.length) return false;
  const line = state.doc.lineAt(main.head);
  if (line.number < state.doc.lines - 1) return false;
  dispatch(
    state.update({
      changes: { from: state.doc.length, insert: "\n" },
      selection: { anchor: state.doc.length + 1 },
      userEvent: "input",
      scrollIntoView: true,
    }),
  );
  return true;
};

const LIST_LINE = /^(\s*)((?:[-*+]|\d{1,9}[.)])\s+)/;

/**
 * Nesting depends on the parent's marker width (2 for `- `, 3 for `1. `),
 * so a fixed indent unit would not nest under ordered lists.
 */
function shiftItem(direction: 1 | -1): StateCommand {
  return ({ state, dispatch }) => {
    const { from, to } = state.selection.main;
    const lines = linesIn(state, from, to);
    const first = lines[0];
    const match = first && LIST_LINE.exec(first.text);
    if (!first || !match) return false;
    if (!syntaxTree(state).topNode.firstChild) return false;
    const current = match[1]?.length ?? 0;
    let target = direction === 1 ? -1 : 0;
    for (let n = first.number - 1; n > 0; n--) {
      const text = state.doc.line(n).text;
      if (!text.trim()) continue;
      const prev = LIST_LINE.exec(text);
      if (!prev) {
        if (/^\s/.test(text)) continue;
        break;
      }
      const indent = prev[1]?.length ?? 0;
      if (direction === 1 && indent <= current) {
        if (indent === current) target = indent + (prev[2]?.length ?? 2);
        break;
      }
      if (direction === -1 && indent < current) {
        target = indent;
        break;
      }
    }
    // The first item of a list has no parent to nest under.
    if (target < 0 || target === current) return true;
    const delta = target - current;
    const changes = lines
      .filter((l) => l.text.trim())
      .map((l) => {
        const indent = /^\s*/.exec(l.text)?.[0].length ?? 0;
        return delta > 0
          ? { from: l.from, insert: " ".repeat(delta) }
          : { from: l.from, to: l.from + Math.min(indent, -delta) };
      });
    dispatch(state.update({ changes, userEvent: "input.indent" }));
    return true;
  };
}

export const indentItem = shiftItem(1);
export const outdentItem = shiftItem(-1);
