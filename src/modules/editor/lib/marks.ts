import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";

export type Span = { from: number; to: number };
export type InlineNode = Span & { name: string; marks: Span[] };

const MARK_OF: Record<string, string> = {
  StrongEmphasis: "EmphasisMark",
  Emphasis: "EmphasisMark",
  Strikethrough: "StrikethroughMark",
  InlineCode: "CodeMark",
};

/** Syntax of an inline node that rendered modes do not show. */
export function inlineMarks(node: SyntaxNode): Span[] | null {
  const mark = MARK_OF[node.name];
  if (mark) {
    return node.getChildren(mark).map(({ from, to }) => ({ from, to }));
  }
  if (node.name === "Link") {
    const marks = node.getChildren("LinkMark");
    const open = marks[0];
    const close = marks[1];
    if (!node.getChild("URL") || !open || !close) return null;
    return [
      { from: open.from, to: open.to },
      { from: close.from, to: node.to },
    ];
  }
  return null;
}

export function inlineNodes(
  state: EditorState,
  from: number,
  to: number,
): InlineNode[] {
  const out: InlineNode[] = [];
  syntaxTree(state).iterate({
    from,
    to,
    enter(ref) {
      const marks = inlineMarks(ref.node);
      if (marks) {
        out.push({ name: ref.name, from: ref.from, to: ref.to, marks });
      }
    },
  });
  return out;
}

export function enclosing(
  state: EditorState,
  from: number,
  to: number,
  name: string,
): SyntaxNode | null {
  for (const side of [1, -1] as const) {
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, side);
    for (; node; node = node.parent) {
      if (node.name === name && node.from <= from && node.to >= to) return node;
    }
  }
  return null;
}
