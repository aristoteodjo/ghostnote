import { syntaxTree } from "@codemirror/language";
import { type EditorState, type Range, RangeSet } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { inlineMarks } from "./marks";
import { type EditorMode, editorMode } from "./mode";
import { linePrefix, listDepth } from "./prefix";
import {
  BulletWidget,
  CodeHeaderWidget,
  ImageWidget,
  RuleWidget,
  TaskWidget,
} from "./widgets";

const hide = Decoration.replace({});
const lineClass = (name: string, attributes?: Record<string, string>) =>
  Decoration.line({ class: name, attributes });
const INLINE_CLASS: Record<string, string> = {
  StrongEmphasis: "gn-strong",
  Emphasis: "gn-em",
  Strikethrough: "gn-strike",
  InlineCode: "gn-code",
};

type Built = { decorations: DecorationSet; atomic: DecorationSet };
type Visible = readonly { from: number; to: number }[];

export function buildPreview(
  state: EditorState,
  visible: Visible,
  focused: boolean,
  mode: EditorMode = state.facet(editorMode),
): Built {
  const deco: Range<Decoration>[] = [];
  const hidden: Range<Decoration>[] = [];
  const { doc, selection } = state;

  const touches = (from: number, to: number) =>
    focused && selection.ranges.some((r) => r.from <= to && r.to >= from);
  const lineTouched = (from: number, to: number) =>
    touches(doc.lineAt(from).from, doc.lineAt(to).to);
  const revealed = (from: number, to: number) =>
    mode === "hybrid" && lineTouched(from, to);
  const replace = (from: number, to: number, value = hide) => {
    if (from >= to) return;
    const range = value.range(from, to);
    deco.push(range);
    hidden.push(range);
  };

  const codeBlock = (node: SyntaxNode) => {
    const first = doc.lineAt(node.from);
    const last = doc.lineAt(node.to);
    const fenced = node.name === "FencedCode";
    const marks = node.getChildren("CodeMark");
    const closed = marks.length > 1;
    for (let n = first.number; n <= last.number; n++) {
      const line = doc.line(n);
      const edge = `${n === first.number ? " gn-pre-first" : ""}${
        n === last.number ? " gn-pre-last" : ""
      }`;
      deco.push(lineClass(`gn-pre${edge}`).range(line.from));
    }
    if (!fenced) return;
    // Both modes show a fence under the caret: it stays editable and safe.
    const show = (from: number, to: number) =>
      mode === "hybrid" ? touches(first.from, last.to) : touches(from, to);
    if (!show(first.from, first.to)) {
      const info = node.getChild("CodeInfo");
      const language = info ? state.sliceDoc(info.from, info.to) : "";
      replace(
        node.from,
        first.to,
        Decoration.replace({ widget: new CodeHeaderWidget(language) }),
      );
    }
    const close = marks.at(-1);
    if (closed && close && !show(last.from, last.to)) {
      replace(close.from, close.to);
    }
  };

  const seenLines = new Set<number>();
  const blockPrefix = (pos: number) => {
    const line = doc.lineAt(pos);
    if (seenLines.has(line.from)) return;
    seenLines.add(line.from);
    const prefix = linePrefix(state, line);
    if (prefix.quoteDepth) {
      deco.push(lineClass("gn-quote").range(line.from));
      if (!revealed(line.from, line.to)) replace(line.from, prefix.quoteEnd);
    }
    const { list } = prefix;
    if (list) {
      const end = prefix.heading
        ? line.from + line.text.indexOf("#", prefix.quoteEnd - line.from)
        : prefix.end;
      deco.push(
        lineClass(`gn-item${list.checked ? " gn-done" : ""}`, {
          style: `--depth:${list.depth}`,
        }).range(line.from),
      );
      const caretInside =
        mode === "hybrid" &&
        focused &&
        selection.ranges.some((r) => r.from < end && r.to >= prefix.quoteEnd);
      if (!caretInside) {
        const widget =
          list.checked === null
            ? new BulletWidget(list.marker, list.ordered, list.depth)
            : new TaskWidget(list.checked);
        replace(prefix.quoteEnd, end, Decoration.replace({ widget }));
      }
    }
    if (prefix.heading) {
      deco.push(lineClass(`gn-h gn-h${prefix.heading}`).range(line.from));
      if (!revealed(line.from, line.to)) {
        const from = line.from + line.text.indexOf("#");
        replace(from, prefix.end);
      }
    }
  };

  const link = (node: SyntaxNode, url: string) => {
    const live = !revealed(node.from, node.to);
    deco.push(
      Decoration.mark({
        class: "gn-link",
        attributes: {
          "data-href": url,
          title: live ? url : `⌘ clic pour ouvrir ${url}`,
          ...(live ? { "data-live": "" } : {}),
        },
      }).range(node.from, node.to),
    );
  };

  for (const { from, to } of visible) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(ref) {
        const { name } = ref;
        const node = ref.node;
        if (name === "Table" && node.parent?.name === "Document") return false;
        if (name === "FencedCode" || name === "CodeBlock") {
          codeBlock(node);
          return false;
        }
        if (/^ATXHeading|^(ListMark|QuoteMark)$/.test(name)) {
          blockPrefix(node.from);
        }
        if (name.startsWith("ATXHeading")) {
          const tail = node.getChildren("HeaderMark")[1];
          if (tail && !revealed(node.from, node.to)) {
            replace(tail.from, tail.to);
          }
        } else if (name.startsWith("SetextHeading")) {
          const mark = node.getChild("HeaderMark");
          const level = name.slice(-1);
          const end = mark ? doc.lineAt(mark.from).number - 1 : 0;
          for (let n = doc.lineAt(node.from).number; n <= end; n++) {
            deco.push(lineClass(`gn-h gn-h${level}`).range(doc.line(n).from));
          }
          if (mark && !revealed(node.from, node.to)) {
            replace(mark.from, mark.to);
          }
        } else if (name === "HorizontalRule") {
          if (mode === "rich" || !lineTouched(node.from, node.to)) {
            replace(
              node.from,
              node.to,
              Decoration.replace({ widget: new RuleWidget() }),
            );
          }
        } else if (name === "Image") {
          const url = node.getChild("URL");
          const marks = node.getChildren("LinkMark");
          if (url && marks[1] && !revealed(node.from, node.to)) {
            const alt = state.sliceDoc(node.from + 2, marks[1].from);
            const source = state
              .sliceDoc(url.from, url.to)
              .replace(/^<|>$/g, "");
            replace(
              node.from,
              node.to,
              Decoration.replace({ widget: new ImageWidget(source, alt) }),
            );
          }
          return false;
        } else if (name === "Escape") {
          if (!revealed(node.from, node.to)) replace(node.from, node.from + 1);
        } else if (name === "Link") {
          const marks = inlineMarks(node);
          const url = node.getChild("URL");
          if (marks && url) {
            link(node, state.sliceDoc(url.from, url.to).replace(/^<|>$/g, ""));
            if (!revealed(node.from, node.to)) {
              for (const m of marks) replace(m.from, m.to);
            }
          }
        } else if (name === "URL" && node.parent?.name !== "Link") {
          const text = state.sliceDoc(node.from, node.to);
          const mail = /^[^\s/:]+@[^\s/:]+$/.test(text);
          const web = /^(https?|mailto):/i.test(text);
          link(node, mail ? `mailto:${text}` : web ? text : `https://${text}`);
        } else if (INLINE_CLASS[name]) {
          deco.push(
            Decoration.mark({ class: INLINE_CLASS[name] }).range(
              node.from,
              node.to,
            ),
          );
          if (!revealed(node.from, node.to)) {
            for (const m of inlineMarks(node) ?? []) replace(m.from, m.to);
          }
        } else if (name === "Paragraph" || name === "Task") {
          continuation(node);
        }
        return undefined;
      },
    });
  }

  /** Wrapped source lines of a list item align with its text. */
  function continuation(node: SyntaxNode) {
    const depth = listDepth(node);
    if (!depth) return;
    const last = doc.lineAt(node.to).number;
    for (let n = doc.lineAt(node.from).number; n <= last; n++) {
      const line = doc.line(n);
      if (seenLines.has(line.from) || linePrefix(state, line).list) continue;
      seenLines.add(line.from);
      deco.push(
        lineClass("gn-item gn-item-more", { style: `--depth:${depth}` }).range(
          line.from,
        ),
      );
      const indent = /^[ \t]*/.exec(line.text)?.[0].length ?? 0;
      if (!revealed(line.from, line.to)) {
        replace(line.from, line.from + indent);
      }
    }
  }

  return {
    decorations: Decoration.set(deco, true),
    atomic: mode === "rich" ? Decoration.set(hidden, true) : Decoration.none,
  };
}

export const livePreview = ViewPlugin.fromClass(
  class {
    built: Built;
    constructor(view: EditorView) {
      this.built = buildPreview(view.state, view.visibleRanges, view.hasFocus);
    }
    update(u: ViewUpdate) {
      const parsed = syntaxTree(u.startState) !== syntaxTree(u.state);
      if (
        u.docChanged ||
        u.viewportChanged ||
        u.selectionSet ||
        u.focusChanged ||
        parsed
      ) {
        this.built = buildPreview(
          u.state,
          u.view.visibleRanges,
          u.view.hasFocus,
        );
      }
    }
  },
  {
    decorations: (p) => p.built.decorations,
    provide: (plugin) =>
      EditorView.atomicRanges.of(
        (view) => view.plugin(plugin)?.built.atomic ?? RangeSet.empty,
      ),
  },
);
