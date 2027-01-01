import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
} from "@codemirror/commands";
import {
  insertNewlineContinueMarkup,
  markdown,
  markdownLanguage,
} from "@codemirror/lang-markdown";
import { indentUnit, syntaxHighlighting } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { search } from "@codemirror/search";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
  drawSelection,
  dropCursor,
  EditorView,
  highlightSpecialChars,
  keymap,
  placeholder,
  tooltips,
} from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";
import { markdownClipboard } from "./clipboard";
import {
  closeFence,
  exitCodeBlock,
  indentItem,
  insertCodeBlock,
  insertTable,
  outdentItem,
  setHeading,
  toggleInline,
  toggleList,
  toggleQuote,
} from "./commands";
import { copyOnSelect } from "./copy-on-select";
import { livePreview } from "./live-preview";
import { type EditorMode, editorMode, notesDir } from "./mode";
import { richEditing } from "./rich";
import { tablePreview } from "./table-widget";
import { selectionToolbar } from "./toolbar";

export type EditorHooks = {
  onChange: () => void;
  onLink: () => void;
  onOpenUrl: (url: string) => void;
  onError: (message: string) => void;
  copyOnSelect: () => boolean;
  onCopied: () => void;
};

const config = new Compartment();

function configured(mode: EditorMode, root: string): Extension {
  return [
    editorMode.of(mode),
    notesDir.of(root),
    EditorView.editorAttributes.of({ "data-mode": mode }),
    mode === "source" ? [] : [livePreview, tablePreview],
    mode === "rich" ? richEditing : [],
  ];
}

export function configure(view: EditorView, mode: EditorMode, root: string) {
  const { state } = view;
  if (state.facet(editorMode) === mode && state.facet(notesDir) === root) {
    return;
  }
  view.dispatch({ effects: config.reconfigure(configured(mode, root)) });
}

/** Digits are matched by physical key: they need Shift on AZERTY. */
function digitShortcuts(event: KeyboardEvent, view: EditorView) {
  const digit = /^Digit(\d)$/.exec(event.code)?.[1];
  if (!digit || !event.metaKey || event.ctrlKey) return false;
  const n = Number(digit);
  if (event.altKey && !event.shiftKey && n <= 6) {
    event.preventDefault();
    return setHeading(n)(view) || true;
  }
  const lists = { 7: "ordered", 8: "bullet", 9: "task" } as const;
  if (event.shiftKey && !event.altKey && n in lists) {
    event.preventDefault();
    return toggleList(lists[n as keyof typeof lists])(view) || true;
  }
  return false;
}

function links(onOpenUrl: (url: string) => void) {
  const target = (e: MouseEvent) => {
    if (e.button !== 0 || !(e.target instanceof Element)) return null;
    const el = e.target.closest<HTMLElement>("[data-href]");
    if (!el || (!e.metaKey && el.dataset.live === undefined)) return null;
    return el.dataset.href ?? null;
  };
  return EditorView.domEventHandlers({
    mousedown(e) {
      if (!target(e)) return false;
      e.preventDefault();
      return true;
    },
    click(e) {
      const url = target(e);
      if (url) onOpenUrl(url);
      return !!url;
    },
  });
}

export function createState(
  doc: string,
  mode: EditorMode,
  root: string,
  hooks: EditorHooks,
): EditorState {
  return EditorState.create({
    doc,
    extensions: [
      config.of(configured(mode, root)),
      markdown({
        base: markdownLanguage,
        codeLanguages: languages,
        addKeymap: false,
      }),
      syntaxHighlighting(classHighlighter),
      history(),
      drawSelection(),
      dropCursor(),
      highlightSpecialChars(),
      indentUnit.of("  "),
      EditorState.allowMultipleSelections.of(true),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({
        "aria-label": "Contenu de la note",
        spellcheck: "true",
        autocorrect: "off",
      }),
      placeholder("Écrivez, ou collez du Markdown…"),
      tooltips({ position: "fixed", parent: document.body }),
      // The find bar is ours; the panel only enables match highlighting.
      search({
        createPanel: () => ({ dom: document.createElement("div"), top: true }),
      }),
      selectionToolbar(hooks.onLink),
      markdownClipboard(hooks.onError),
      copyOnSelect(hooks.copyOnSelect, hooks.onCopied),
      links(hooks.onOpenUrl),
      EditorView.domEventHandlers({ keydown: digitShortcuts }),
      keymap.of([
        { key: "Enter", run: closeFence },
        { key: "Enter", run: insertNewlineContinueMarkup },
        { key: "ArrowDown", run: exitCodeBlock },
        { key: "Tab", run: indentItem },
        { key: "Tab", run: indentMore },
        { key: "Shift-Tab", run: outdentItem },
        { key: "Shift-Tab", run: indentLess },
        { key: "Mod-b", run: toggleInline("bold") },
        { key: "Mod-i", run: toggleInline("italic") },
        { key: "Mod-e", run: toggleInline("code") },
        { key: "Mod-Shift-x", run: toggleInline("strike") },
        { key: "Mod-Alt-c", run: insertCodeBlock },
        { key: "Mod-Alt-t", run: insertTable },
        { key: "Mod-Shift-b", run: toggleQuote },
        {
          key: "Mod-l",
          run: () => {
            hooks.onLink();
            return true;
          },
        },
        ...historyKeymap,
        ...defaultKeymap,
      ]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) hooks.onChange();
      }),
    ],
  });
}
