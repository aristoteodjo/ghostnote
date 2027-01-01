import { convertFileSrc } from "@tauri-apps/api/core";
import { type EditorView, WidgetType } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { notesDir } from "./mode";

export class BulletWidget extends WidgetType {
  constructor(
    readonly marker: string,
    readonly ordered: boolean,
    readonly depth: number,
  ) {
    super();
  }
  eq(other: BulletWidget) {
    return (
      other.marker === this.marker &&
      other.ordered === this.ordered &&
      other.depth === this.depth
    );
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = this.ordered ? "gn-marker gn-number" : "gn-marker";
    const bullets = ["•", "◦", "▪"];
    el.textContent = this.ordered
      ? this.marker
      : (bullets[(this.depth - 1) % bullets.length] ?? "•");
    return el;
  }
}

export class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(other: TaskWidget) {
    return other.checked === this.checked;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("span");
    wrap.className = "gn-marker";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.className = "gn-task";
    box.checked = this.checked;
    box.setAttribute("aria-label", "Tâche faite");
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => {
      e.preventDefault();
      const line = view.state.doc.lineAt(view.posAtDOM(wrap));
      const at = line.text.search(/\[[ xX]\]/);
      if (at < 0) return;
      const from = line.from + at + 1;
      const done = view.state.sliceDoc(from, from + 1) !== " ";
      view.dispatch({
        changes: { from, to: from + 1, insert: done ? " " : "x" },
        userEvent: "input.task",
      });
    });
    wrap.append(box);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

export class RuleWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = "gn-rule";
    return el;
  }
}

export class CodeHeaderWidget extends WidgetType {
  constructor(readonly language: string) {
    super();
  }
  eq(other: CodeHeaderWidget) {
    return other.language === this.language;
  }
  toDOM(view: EditorView) {
    const el = document.createElement("span");
    el.className = "gn-code-header";
    const label = document.createElement("span");
    label.textContent = this.language || "texte";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.textContent = "Copier";
    copy.addEventListener("mousedown", (e) => e.preventDefault());
    copy.addEventListener("click", () => {
      const pos = view.posAtDOM(el);
      let node = syntaxTree(view.state).resolveInner(pos, 1);
      while (node.parent && node.name !== "FencedCode") node = node.parent;
      const code = node.getChildren("CodeText");
      const first = code[0];
      const last = code.at(-1);
      const text =
        first && last ? view.state.sliceDoc(first.from, last.to) : "";
      void navigator.clipboard.writeText(text).then(() => {
        copy.textContent = "Copié";
        setTimeout(() => {
          copy.textContent = "Copier";
        }, 1200);
      });
    });
    el.append(label, copy);
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

export function imageSource(url: string, root: string): string | null {
  if (isRemote(url)) return URL.canParse(url) ? url : null;
  if (/^data:image\//i.test(url)) return url;
  if (/^[a-z][a-z\d+.-]*:/i.test(url) || url.startsWith("/")) return null;
  try {
    const path = decodeURI(url).replace(/^\.\//, "");
    if (path.split("/").includes("..")) return null;
    return convertFileSrc(`${root}/${path}`);
  } catch {
    return null;
  }
}

export const isRemote = (url: string) => /^https:/i.test(url);

/** Remote images the user chose to load, until the app quits. */
const allowedImages = new Set<string>();

export class ImageWidget extends WidgetType {
  constructor(
    readonly url: string,
    readonly alt: string,
  ) {
    super();
  }
  eq(other: ImageWidget) {
    return other.url === this.url && other.alt === this.alt;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("span");
    wrap.className = "gn-image";
    const fail = () => {
      wrap.replaceChildren();
      wrap.classList.add("gn-image-missing");
      wrap.textContent = `Image introuvable : ${this.alt || this.url}`;
      view.requestMeasure();
    };
    const src = imageSource(this.url, view.state.facet(notesDir));
    if (!src) {
      fail();
      return wrap;
    }
    const load = () => {
      const img = document.createElement("img");
      img.alt = this.alt;
      img.referrerPolicy = "no-referrer";
      img.onload = () => view.requestMeasure();
      img.onerror = fail;
      img.src = src;
      wrap.replaceChildren(img);
    };
    if (!isRemote(src) || allowedImages.has(src)) {
      load();
      return wrap;
    }
    // Loading it would tell its server when and where the note is read.
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gn-image-remote";
    button.textContent = `Charger l'image depuis ${new URL(src).host}`;
    button.title = src;
    button.addEventListener("mousedown", (e) => e.preventDefault());
    button.addEventListener("click", () => {
      allowedImages.add(src);
      load();
    });
    wrap.append(button);
    return wrap;
  }
  ignoreEvent(event: Event) {
    return event.target instanceof HTMLButtonElement;
  }
  get estimatedHeight() {
    return isRemote(this.url) && !allowedImages.has(this.url) ? -1 : 200;
  }
}
