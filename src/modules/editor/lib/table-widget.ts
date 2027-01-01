import { syntaxTree } from "@codemirror/language";
import { type EditorState, type Range, StateField } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from "@codemirror/view";
import { inlineToHtml } from "./html";
import {
  editTable,
  parseTable,
  setCell,
  type TableOp,
  unescapeCell,
} from "./table";

type Host = HTMLElement & { gnSource?: string };

class TableWidget extends WidgetType {
  constructor(readonly source: string) {
    super();
  }

  eq(other: TableWidget) {
    return other.source === this.source;
  }

  toDOM(view: EditorView) {
    const host: Host = document.createElement("div");
    host.className = "gn-table";
    host.contentEditable = "false";
    this.render(host, view);
    return host;
  }

  updateDOM(host: Host, view: EditorView) {
    const before = parseTable(host.gnSource ?? "");
    const after = parseTable(this.source);
    const sameShape =
      before.rows.length === after.rows.length &&
      before.aligns.join() === after.aligns.join();
    if (!sameShape) {
      this.render(host, view);
      return true;
    }
    host.gnSource = this.source;
    for (const cell of host.querySelectorAll<HTMLElement>("[data-row]")) {
      if (cell === document.activeElement) continue;
      const [r, c] = position(cell);
      show(cell, after.rows[r]?.[c]?.text ?? "");
    }
    return true;
  }

  render(host: Host, view: EditorView) {
    host.gnSource = this.source;
    const { aligns, rows } = parseTable(this.source);
    let active: [number, number] = [rows.length - 1, aligns.length - 1];

    const scroller = document.createElement("div");
    scroller.className = "gn-table-scroll";
    const table = document.createElement("table");
    rows.forEach((cells, r) => {
      const tr = document.createElement("tr");
      aligns.forEach((align, c) => {
        const cell = document.createElement(r ? "td" : "th");
        cell.contentEditable = "plaintext-only";
        cell.spellcheck = false;
        cell.dataset.row = String(r);
        cell.dataset.column = String(c);
        if (align) cell.style.textAlign = align;
        show(cell, cells[c]?.text ?? "");
        cell.addEventListener("focus", () => {
          active = [r, c];
          const text = parseTable(host.gnSource ?? "").rows[r]?.[c]?.text;
          cell.textContent = unescapeCell(text ?? "");
        });
        cell.addEventListener("blur", () => {
          const text = parseTable(host.gnSource ?? "").rows[r]?.[c]?.text;
          show(cell, text ?? "");
        });
        cell.addEventListener("input", () => {
          const source = host.gnSource ?? "";
          const edit = setCell(source, r, c, cell.textContent ?? "");
          if (!edit) return;
          const at = view.posAtDOM(host);
          view.dispatch({
            changes: {
              from: at + edit.from,
              to: at + edit.to,
              insert: edit.insert,
            },
            userEvent: "input.type",
          });
        });
        cell.addEventListener("keydown", (e) => onKey(e, r, c));
        tr.append(cell);
      });
      table.append(tr);
    });
    scroller.append(table);

    const focusCell = (r: number, c: number) => {
      const cell = host.querySelector<HTMLElement>(
        `[data-row="${r}"][data-column="${c}"]`,
      );
      if (!cell) return false;
      cell.focus();
      const range = document.createRange();
      range.selectNodeContents(cell);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return true;
    };

    const apply = (op: TableOp, focus: [number, number]) => {
      const source = host.gnSource ?? "";
      const at = view.posAtDOM(host);
      view.dispatch({
        changes: {
          from: at,
          to: at + source.length,
          insert: editTable(source, op),
        },
        userEvent: "input.table",
      });
      focusCell(...focus);
    };

    const leave = (after: boolean) => {
      const at = view.posAtDOM(host);
      const end = at + (host.gnSource ?? "").length;
      const atEnd = after && end >= view.state.doc.length;
      view.dispatch({
        ...(atEnd ? { changes: { from: end, insert: "\n" } } : {}),
        selection: { anchor: after ? end + 1 : Math.max(0, at - 1) },
        scrollIntoView: true,
      });
      view.focus();
    };

    const onKey = (e: KeyboardEvent, r: number, c: number) => {
      if (e.isComposing) return;
      const last = rows.length - 1;
      const width = aligns.length;
      if (e.key === "Tab") {
        e.preventDefault();
        const index = r * width + c + (e.shiftKey ? -1 : 1);
        if (index < 0) leave(false);
        else if (index >= rows.length * width) {
          apply({ type: "addRow", at: last }, [rows.length, 0]);
        } else focusCell(Math.floor(index / width), index % width);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (r === last) apply({ type: "addRow", at: last }, [r + 1, c]);
        else focusCell(r + 1, c);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        leave(true);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!focusCell(r + 1, c)) leave(true);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (!focusCell(r - 1, c)) leave(false);
      }
    };

    const bar = document.createElement("div");
    bar.className = "gn-table-bar";
    const action = (text: string, title: string, run: () => void) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.title = title;
      button.addEventListener("mousedown", (e) => e.preventDefault());
      button.addEventListener("click", run);
      bar.append(button);
    };
    action("+ Ligne", "Ajouter une ligne dessous", () =>
      apply({ type: "addRow", at: active[0] }, [active[0] + 1, active[1]]),
    );
    action("+ Colonne", "Ajouter une colonne à droite", () =>
      apply({ type: "addColumn", at: active[1] }, [active[0], active[1] + 1]),
    );
    action("− Ligne", "Supprimer la ligne active", () =>
      apply({ type: "removeRow", at: active[0] }, [
        Math.max(0, active[0] - 1),
        active[1],
      ]),
    );
    action("− Colonne", "Supprimer la colonne active", () =>
      apply({ type: "removeColumn", at: active[1] }, [
        active[0],
        Math.max(0, active[1] - 1),
      ]),
    );
    action("Markdown", "Modifier la source du tableau", () => {
      view.dispatch({ selection: { anchor: view.posAtDOM(host) } });
      view.focus();
    });
    host.replaceChildren(scroller, bar);
  }

  ignoreEvent() {
    return true;
  }

  get estimatedHeight() {
    return this.source.split("\n").length * 34;
  }
}

function position(cell: HTMLElement): [number, number] {
  return [Number(cell.dataset.row), Number(cell.dataset.column)];
}

function show(cell: HTMLElement, markdown: string) {
  cell.innerHTML = inlineToHtml(markdown);
}

function build(state: EditorState): DecorationSet {
  const out: Range<Decoration>[] = [];
  const { main } = state.selection;
  const cursor = syntaxTree(state).cursor();
  if (!cursor.firstChild()) return Decoration.none;
  do {
    const { from, to } = cursor;
    if (cursor.name !== "Table") continue;
    // Under the caret, the table shows its source in every mode.
    if (main.from <= to && main.to >= from) continue;
    if (state.doc.lineAt(from).from !== from) continue;
    out.push(
      Decoration.replace({
        widget: new TableWidget(state.sliceDoc(from, to)),
        block: true,
      }).range(from, to),
    );
  } while (cursor.nextSibling());
  return Decoration.set(out);
}

export const tablePreview = StateField.define<DecorationSet>({
  create: build,
  update(value, tr) {
    const parsed = syntaxTree(tr.startState) !== syntaxTree(tr.state);
    return tr.docChanged || tr.selection || parsed ? build(tr.state) : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});
