import { ensureSyntaxTree } from "@codemirror/language";
import { EditorSelection, type EditorState } from "@codemirror/state";
import { EditorView, runScopeHandlers } from "@codemirror/view";
import { afterEach, describe, expect, it } from "vitest";
import {
  closeFence,
  indentItem,
  linkAtSelection,
  linkMarkdown,
  outdentItem,
  setHeading,
  toggleInline,
  toggleList,
  toggleQuote,
} from "./commands";
import { buildPreview } from "./live-preview";
import type { EditorMode } from "./mode";
import { linePrefix } from "./prefix";
import { configure, createState } from "./setup";

const views: EditorView[] = [];
const noop = () => undefined;

/** `|` marks the caret, or both ends of the selection. */
function open(marked: string, mode: EditorMode = "rich") {
  const [before = "", middle, after] = marked.split("|");
  const doc = before + (middle ?? "") + (after ?? "");
  const head =
    after === undefined ? before.length : before.length + (middle ?? "").length;
  const view = new EditorView({
    parent: document.body,
    state: createState(doc, mode, "/notes", {
      onChange: noop,
      onLink: noop,
      onOpenUrl: noop,
      onError: noop,
      copyOnSelect: () => false,
      onCopied: noop,
    }),
  });
  views.push(view);
  view.dispatch({ selection: EditorSelection.range(before.length, head) });
  ensureSyntaxTree(view.state, doc.length, 1000);
  return view;
}

function read({ state }: { state: EditorState }) {
  const { from, to } = state.selection.main;
  const text = state.doc.toString();
  const middle = from === to ? "|" : `|${text.slice(from, to)}|`;
  return text.slice(0, from) + middle + text.slice(to);
}

const press = (view: EditorView, key: string, keyCode: number) =>
  runScopeHandlers(
    view,
    new KeyboardEvent("keydown", { key, keyCode }),
    "editor",
  );
const backspace = (view: EditorView) => press(view, "Backspace", 8);

/** Text left on screen once hidden syntax and widgets are removed. */
function visible(view: EditorView, focused = true) {
  const { state } = view;
  const { decorations } = buildPreview(
    state,
    [{ from: 0, to: state.doc.length }],
    focused,
  );
  let out = "";
  let at = 0;
  decorations.between(0, state.doc.length, (from, to, value) => {
    if (from === to || value.spec.class || from < at) return;
    out += state.sliceDoc(at, from);
    at = to;
  });
  return out + state.sliceDoc(at);
}

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

const SAMPLE = `# Titre *fort*

Texte **gras**, [lien](https://a.b "t"), \`code\` et \\*échappé\\*.

- un
    1. deux
- [x] fait

> cité
> suite

| a | b |
|:-|--:|
| 1 | \\| |

\`\`\`js
const a = 1;
\`\`\`

---
![img](assets/x.png)
`;

describe("fidelity", () => {
  it("never changes the Markdown when switching modes", () => {
    const view = open("|", "rich");
    view.dispatch({ changes: { from: 0, insert: SAMPLE } });
    for (const mode of ["source", "hybrid", "rich", "hybrid"] as const) {
      configure(view, mode, "/notes");
      expect(view.state.doc.toString()).toBe(SAMPLE);
    }
  });
});

describe("preview", () => {
  it("hides syntax in rich mode, even under the caret", () => {
    expect(visible(open("# Ti|tre **gras** et [x](http://a.b)"))).toBe(
      "Titre gras et x",
    );
  });
  it("reveals only the edited line in hybrid mode", () => {
    const view = open("**a|**\n\n**b**", "hybrid");
    expect(visible(view)).toBe("**a**\n\nb");
    expect(visible(view, false)).toBe("a\n\nb");
  });
  it("leaves unfinished syntax alone while typing", () => {
    expect(visible(open("#|"))).toBe("#");
    expect(visible(open("**a|"))).toBe("**a");
  });
  it("does not treat code as Markdown", () => {
    const view = open("```\n# x\n- y\n```\n|");
    const line = view.state.doc.line(2);
    expect(linePrefix(view.state, line).heading).toBe(0);
  });
});

describe("images", () => {
  it("loads a remote image only on request", () => {
    const view = open("![x](https://example.com/p.png)\n\n|");
    expect(
      view.dom.querySelector<HTMLImageElement>(".gn-image img"),
    ).toBeNull();
    const button = view.dom.querySelector<HTMLElement>(".gn-image-remote");
    expect(button?.textContent).toContain("example.com");
    button?.click();
    expect(view.dom.querySelector<HTMLImageElement>(".gn-image img")?.src).toBe(
      "https://example.com/p.png",
    );
  });
});

describe("rich editing", () => {
  it.each([
    ["**gras**|", "**gra|**"],
    ["**g**|", "|"],
    ["a **b|** c", "a | c"],
    ["# |Titre", "|Titre"],
    ["- |item", "|item"],
    ["un **de|ux** tr|ois", "un **de|**ois"],
    ["|**gras**|", "|"],
    ["[li|](http://a.b)", "[l|](http://a.b)"],
  ])("backspace turns %j into %j", (from, to) => {
    const view = open(from);
    backspace(view);
    expect(read(view)).toBe(to);
  });

  it("keeps the caret out of block markers", () => {
    const view = open("x\n# Titre|");
    view.dispatch({ selection: { anchor: 2 }, userEvent: "select" });
    expect(read(view)).toBe("x\n# |Titre");
    view.dispatch({ selection: { anchor: 3 }, userEvent: "select" });
    expect(read(view)).toBe("x|\n# Titre");
  });
});

describe("formatting", () => {
  it("toggles inline formats both ways", () => {
    const view = open("un |mot| ici");
    toggleInline("bold")(view);
    expect(read(view)).toBe("un **|mot|** ici");
    toggleInline("bold")(view);
    expect(read(view)).toBe("un |mot| ici");
  });
  it("formats the word under the caret and trims spaces", () => {
    const word = open("un mo|t");
    toggleInline("italic")(word);
    expect(word.state.doc.toString()).toBe("un *mot*");
    const spaced = open("un| mot |ici");
    toggleInline("bold")(spaced);
    expect(spaced.state.doc.toString()).toBe("un **mot** ici");
  });
  it("wraps each line on its own, after its markers", () => {
    const view = open("|- a\n- b|");
    toggleInline("bold")(view);
    expect(view.state.doc.toString()).toBe("- **a**\n- **b**");
  });
  it("sets, changes and removes headings", () => {
    const view = open("Titre|");
    setHeading(2)(view);
    expect(view.state.doc.toString()).toBe("## Titre");
    setHeading(1)(view);
    expect(view.state.doc.toString()).toBe("# Titre");
    setHeading(1)(view);
    expect(view.state.doc.toString()).toBe("Titre");
  });
  it("converts between list kinds", () => {
    const view = open("|a\nb|");
    const steps = [
      ["bullet", "- a\n- b"],
      ["ordered", "1. a\n2. b"],
      ["task", "- [ ] a\n- [ ] b"],
      ["task", "a\nb"],
    ] as const;
    for (const [kind, expected] of steps) {
      toggleList(kind)(view);
      expect(view.state.doc.toString()).toBe(expected);
    }
  });
  it("toggles quotes", () => {
    const view = open("|a\nb|");
    toggleQuote(view);
    expect(view.state.doc.toString()).toBe("> a\n> b");
    toggleQuote(view);
    expect(view.state.doc.toString()).toBe("a\nb");
  });
  it("nests by the parent's marker width", () => {
    const view = open("1. a\n2. b|");
    indentItem(view);
    expect(view.state.doc.toString()).toBe("1. a\n   2. b");
    outdentItem(view);
    expect(view.state.doc.toString()).toBe("1. a\n2. b");
  });
  it("continues lists and closes fences on Enter", () => {
    const list = open("- a|");
    press(list, "Enter", 13);
    expect(read(list)).toBe("- a\n- |");
    const fence = open("```js|");
    closeFence(fence);
    expect(read(fence)).toBe("```js\n|\n```");
    expect(closeFence(open("```js|\n```"))).toBe(false);
  });
  it("reads and writes links", () => {
    const target = linkAtSelection(open("a [b|c](http://d.e) f").state);
    expect(target).toMatchObject({ text: "bc", url: "http://d.e", from: 2 });
    expect(linkMarkdown("x", "http://a/b (c)")).toBe("[x](<http://a/b (c)>)");
  });
});
