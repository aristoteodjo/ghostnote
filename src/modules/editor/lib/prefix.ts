import { syntaxTree } from "@codemirror/language";
import type { EditorState, Line } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

export type LinePrefix = {
  /** End of the `> ` markers, or the line start. */
  quoteEnd: number;
  quoteDepth: number;
  list: {
    marker: string;
    ordered: boolean;
    checked: boolean | null;
    /** Position of the `[ ]` marker, when there is one. */
    taskFrom: number | null;
    depth: number;
  } | null;
  heading: number;
  /** Where the text of the line really starts. */
  end: number;
};

const QUOTE = /^(?:[ \t]{0,3}>[ \t]?)+/;
const LIST = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(?:(\[[ xX]\])(?:[ \t]+|$))?/;
const HEADING = /^(#{1,6})[ \t]+/;

function nodeIs(state: EditorState, pos: number, name: string) {
  return syntaxTree(state).resolveInner(pos, 1).name === name;
}

export function listDepth(node: SyntaxNode | null): number {
  let depth = 0;
  for (let n = node; n; n = n.parent) if (n.name === "ListItem") depth++;
  return depth;
}

/** Block markers opening a line, each confirmed by the syntax tree. */
export function linePrefix(state: EditorState, line: Line): LinePrefix {
  const prefix: LinePrefix = {
    quoteEnd: line.from,
    quoteDepth: 0,
    list: null,
    heading: 0,
    end: line.from,
  };
  let rest = line.text;

  const quote = QUOTE.exec(rest);
  if (quote && nodeIs(state, line.from + quote[0].indexOf(">"), "QuoteMark")) {
    prefix.quoteDepth = quote[0].split(">").length - 1;
    prefix.quoteEnd = prefix.end = line.from + quote[0].length;
    rest = rest.slice(quote[0].length);
  }

  const list = LIST.exec(rest);
  if (list) {
    const [whole, indent = "", marker = "", gap = "", task] = list;
    const markerFrom = prefix.end + indent.length;
    if (nodeIs(state, markerFrom, "ListMark")) {
      const ordered = /\d/.test(marker);
      prefix.list = {
        marker,
        ordered,
        checked: task ? task !== "[ ]" : null,
        taskFrom: task ? markerFrom + marker.length + gap.length : null,
        depth: listDepth(syntaxTree(state).resolveInner(markerFrom, 1)),
      };
      prefix.end += whole.length;
      rest = rest.slice(whole.length);
    }
  }

  const heading = HEADING.exec(rest);
  if (heading && nodeIs(state, prefix.end, "HeaderMark")) {
    prefix.heading = heading[1]?.length ?? 0;
    prefix.end += heading[0].length;
  }
  return prefix;
}
