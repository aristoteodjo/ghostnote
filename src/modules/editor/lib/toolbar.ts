import {
  type EditorState,
  StateField,
  type StateCommand,
} from "@codemirror/state";
import { type EditorView, showTooltip, type Tooltip } from "@codemirror/view";
import { setHeading, toggleInline, toggleList } from "./commands";
import { editorMode } from "./mode";

const create = (onLink: () => void) => (view: EditorView) => {
  const dom = document.createElement("div");
  dom.className = "gn-toolbar";
  dom.setAttribute("role", "toolbar");
  dom.setAttribute("aria-label", "Mise en forme");
  const add = (label: string, title: string, run: () => void, css = "") => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.title = title;
    button.setAttribute("aria-label", title);
    button.style.cssText = css;
    button.addEventListener("mousedown", (e) => {
      e.preventDefault();
      run();
    });
    dom.append(button);
  };
  const command = (c: StateCommand) => () => {
    c(view);
    view.focus();
  };
  add("B", "Gras (⌘B)", command(toggleInline("bold")), "font-weight:700");
  add(
    "I",
    "Italique (⌘I)",
    command(toggleInline("italic")),
    "font-style:italic",
  );
  add(
    "S",
    "Barré (⇧⌘X)",
    command(toggleInline("strike")),
    "text-decoration:line-through",
  );
  add(
    "<>",
    "Code (⌘E)",
    command(toggleInline("code")),
    "font-family:var(--font-mono)",
  );
  add("Lien", "Lien (⌘L)", onLink);
  add("H1", "Titre 1 (⌥⌘1)", command(setHeading(1)));
  add("H2", "Titre 2 (⌥⌘2)", command(setHeading(2)));
  add("•", "Liste à puces (⇧⌘8)", command(toggleList("bullet")));
  return { dom, offset: { x: 0, y: 6 } };
};

export function selectionToolbar(onLink: () => void) {
  const open = create(onLink);
  const tooltip = (state: EditorState): Tooltip | null => {
    const { main } = state.selection;
    if (main.empty || state.facet(editorMode) === "source") return null;
    if (!state.sliceDoc(main.from, main.to).trim()) return null;
    return { pos: main.from, above: true, create: open };
  };
  return StateField.define<Tooltip | null>({
    create: () => null,
    update(value, tr) {
      // Search and programmatic jumps also select text: stay quiet then.
      if (tr.selection && !tr.isUserEvent("select")) {
        return tr.isUserEvent("input.format") ? tooltip(tr.state) : null;
      }
      if (!tr.selection && !(value && tr.docChanged)) return value;
      const next = tooltip(tr.state);
      return next && value && next.pos === value.pos ? value : next;
    },
    provide: (field) => showTooltip.from(field),
  });
}
