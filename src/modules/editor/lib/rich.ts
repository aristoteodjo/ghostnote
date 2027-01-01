/**
 * Rich mode edits raw Markdown through hidden syntax. These functions keep
 * the hidden markers balanced and the caret out of them.
 */
import { deleteMarkupBackward } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import {
  type ChangeSpec,
  EditorSelection,
  EditorState,
  type Extension,
  findClusterBreak,
  Prec,
} from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { inlineNodes, type Span } from "./marks";
import { editorMode } from "./mode";
import { linePrefix } from "./prefix";

/**
 * Parts of [from, to] to delete. A node emptied by the deletion goes away
 * with its markers; a node cut in half keeps them.
 */
export function balancedDeletion(
  state: EditorState,
  from: number,
  to: number,
): Span[] {
  const kept: Span[] = [];
  let start = from;
  let end = to;
  const nodes = inlineNodes(
    state,
    Math.max(0, from - 1),
    Math.min(state.doc.length, to + 1),
  );
  for (const node of nodes) {
    const first = node.marks[0];
    const last = node.marks[node.marks.length - 1];
    if (!first || !last) continue;
    if (from <= first.to && to >= last.from) {
      start = Math.min(start, node.from);
      end = Math.max(end, node.to);
      continue;
    }
    for (const mark of [first, last]) {
      if (mark.from < to && mark.to > from) kept.push(mark);
    }
  }
  kept.sort((a, b) => a.from - b.from);
  const out: Span[] = [];
  let at = start;
  for (const mark of kept) {
    if (mark.from > at) out.push({ from: at, to: mark.from });
    at = Math.max(at, mark.to);
  }
  if (at < end) out.push({ from: at, to: end });
  return out;
}

/** The visible character before or after `pos`, past hidden markers. */
export function visibleNeighbor(
  state: EditorState,
  pos: number,
  forward: boolean,
): Span | null {
  const line = state.doc.lineAt(pos);
  const marks = inlineNodes(state, line.from, line.to).flatMap((n) => n.marks);
  let at = pos;
  for (let moved = true; moved; ) {
    moved = false;
    for (const m of marks) {
      if (forward ? m.from === at && m.to > at : m.to === at && m.from < at) {
        at = forward ? m.to : m.from;
        moved = true;
      }
    }
  }
  const offset = at - line.from;
  const next = findClusterBreak(line.text, offset, forward);
  if (next === offset) return null;
  return forward
    ? { from: at, to: line.from + next }
    : { from: line.from + next, to: at };
}

function remove(view: EditorView, spans: Span[]): boolean {
  const first = spans[0];
  if (!first) return false;
  // Staying inside the markers keeps the format for what is typed next.
  view.dispatch({
    changes: spans,
    selection: { anchor: first.from },
    userEvent: "delete",
    scrollIntoView: true,
  });
  return true;
}

function deleteSelection(view: EditorView): boolean {
  const { state } = view;
  const spans = state.selection.ranges
    .filter((r) => !r.empty)
    .flatMap((r) => balancedDeletion(state, r.from, r.to));
  if (!spans.length) return false;
  view.dispatch({
    changes: spans,
    selection: EditorSelection.cursor(
      state.changes(spans).mapPos(state.selection.main.from, 1),
    ),
    userEvent: "delete.selection",
    scrollIntoView: true,
  });
  return true;
}

function backspace(view: EditorView): boolean {
  const { state } = view;
  const { main, ranges } = state.selection;
  if (ranges.some((r) => !r.empty)) return deleteSelection(view);
  if (ranges.length > 1) return false;
  const line = state.doc.lineAt(main.head);
  const prefix = linePrefix(state, line);
  if (main.head === prefix.end && prefix.end > line.from) {
    if (prefix.heading) {
      const marker = line.text.lastIndexOf("#", prefix.end - line.from);
      const from = line.from + marker + 1 - prefix.heading;
      return remove(view, [{ from, to: prefix.end }]);
    }
    return deleteMarkupBackward(view);
  }
  const target = visibleNeighbor(state, main.head, false);
  if (!target) return false;
  return remove(view, balancedDeletion(state, target.from, target.to));
}

function del(view: EditorView): boolean {
  const { state } = view;
  const { main, ranges } = state.selection;
  if (ranges.some((r) => !r.empty)) return deleteSelection(view);
  if (ranges.length > 1) return false;
  const target = visibleNeighbor(state, main.head, true);
  if (target) {
    return remove(view, balancedDeletion(state, target.from, target.to));
  }
  const line = state.doc.lineAt(main.head);
  if (line.number === state.doc.lines) return false;
  // Joining lines must not drag the next line's block markers along.
  const next = state.doc.line(line.number + 1);
  return remove(view, [{ from: main.head, to: linePrefix(state, next).end }]);
}

/** Keeps the caret after block markers and steps over tables. */
const caretGuard = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.startState.facet(editorMode) !== "rich") return tr;
  if (tr.docChanged || !tr.isUserEvent("select")) return tr;
  const { main } = tr.newSelection;
  const before = tr.startState.selection.main.head;
  if (!main.empty) return tr;
  const { state } = tr;
  const line = state.doc.lineAt(main.head);

  if (!tr.isUserEvent("select.pointer")) {
    const node = syntaxTree(state).topNode.childAfter(line.from);
    const inside =
      node?.name === "Table" && node.from <= main.head && node.to >= main.head;
    if (inside && node && (before < node.from || before > node.to)) {
      const target = before < node.from ? node.to + 1 : node.from - 1;
      if (target >= 0 && target <= state.doc.length) {
        return [tr, { selection: { anchor: target }, sequential: true }];
      }
    }
  }

  const { end } = linePrefix(state, line);
  if (main.head >= end) return tr;
  const leavingLeft = before === end && line.from > 0;
  return [
    tr,
    {
      selection: { anchor: leavingLeft ? line.from - 1 : end },
      sequential: true,
    },
  ];
});

const typeOverSelection = EditorView.inputHandler.of(
  (view, from, to, insert) => {
    if (from === to || view.composing) return false;
    const { state } = view;
    const nodes = inlineNodes(state, from, to);
    const cut = nodes.some((n) =>
      n.marks.some((m) => m.from < to && m.to > from),
    );
    if (!cut) return false;
    const changes: ChangeSpec[] = balancedDeletion(state, from, to);
    changes.push({ from, insert });
    const set = state.changes(changes);
    view.dispatch({
      changes: set,
      selection: { anchor: set.mapPos(from, 1) },
      userEvent: "input.type",
      scrollIntoView: true,
    });
    return true;
  },
);

export const richEditing: Extension = [
  caretGuard,
  typeOverSelection,
  Prec.high(
    keymap.of([
      { key: "Backspace", run: backspace, shift: backspace },
      { key: "Delete", run: del },
    ]),
  ),
];
