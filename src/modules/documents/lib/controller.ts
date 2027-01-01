import {
  Annotation,
  EditorSelection,
  type EditorState,
  Transaction,
} from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { api, type Doc } from "@/lib/api";
import {
  configure,
  createState,
  type EditorHooks,
} from "@/modules/editor/lib/setup";
import type { EditorMode } from "@/modules/editor/lib/mode";
import { deriveTitle, isDefaultTitle } from "./title";

export type SaveStatus = "saved" | "dirty" | "saving" | "error";
export type Current = {
  doc: { id: string; title: string } | null;
  status: SaveStatus;
};

const SAVE_DELAY = 300;
const RETRY_DELAY = 3000;
const KEPT_STATES = 12;
const fromDisk = Annotation.define<boolean>();

type Options = {
  hooks: Omit<EditorHooks, "onChange">;
  notify: (message: string) => void;
  onDocsChanged: () => void;
};

/**
 * Owns the open document: loading, autosave, undo history per note.
 * Disk operations run one at a time so a save never targets an old name.
 */
export class DocumentController {
  private view: EditorView | null = null;
  private current: Current = { doc: null, status: "saved" };
  private listeners = new Set<() => void>();
  private states = new Map<string, EditorState>();
  private queue: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private base = 0;
  private crlf = false;
  private dirty = false;
  private mode: EditorMode = "hybrid";
  private root = "";

  constructor(private readonly options: Options) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.current;
  getView = () => this.view;

  private set(next: Partial<Current>) {
    this.current = { ...this.current, ...next };
    for (const listener of this.listeners) listener();
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  mount(parent: HTMLElement) {
    this.view = new EditorView({ parent, state: this.state("") });
    return () => {
      this.view?.destroy();
      this.view = null;
    };
  }

  configure(mode: EditorMode, root: string) {
    const moved = this.root !== "" && this.root !== root;
    this.mode = mode;
    this.root = root;
    if (this.view) configure(this.view, mode, root);
    return moved;
  }

  private state(content: string) {
    return createState(content, this.mode, this.root, {
      ...this.options.hooks,
      onChange: () => this.changed(),
    });
  }

  private changed() {
    if (this.loading || !this.current.doc) return;
    this.dirty = true;
    if (this.current.status !== "dirty") this.set({ status: "dirty" });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY);
  }
  private loading = false;

  private text() {
    const text = this.view?.state.doc.toString() ?? "";
    return this.crlf ? text.replace(/\n/g, "\r\n") : text;
  }

  /** Resolves once everything typed so far is on disk, or has failed. */
  flush = (): Promise<boolean> => this.enqueue(() => this.write());

  private async write(): Promise<boolean> {
    clearTimeout(this.timer);
    const { doc } = this.current;
    if (!this.dirty || !doc || !this.view) return true;
    this.dirty = false;
    this.set({ status: "saving" });
    try {
      const { head } = this.view.state.selection.main;
      const saved = await api.saveDoc(doc.id, this.text(), this.base, head);
      this.base = saved.modified;
      if (saved.external) {
        this.options.notify(
          "Note aussi modifiée ailleurs. L'autre version est dans l'historique.",
        );
      }
      this.set({ status: this.dirty ? "dirty" : "saved" });
      this.options.onDocsChanged();
      return true;
    } catch (error) {
      if (this.current.status !== "error") {
        this.options.notify(`Enregistrement impossible : ${String(error)}`);
      }
      this.dirty = true;
      this.set({ status: "error" });
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.flush(), RETRY_DELAY);
      return false;
    }
  }

  private async requireSaved() {
    if (!(await this.write())) {
      throw new Error("La note ouverte n'a pas pu être enregistrée");
    }
  }

  private remember() {
    const { doc } = this.current;
    if (!doc || !this.view) return;
    this.states.delete(doc.id);
    this.states.set(doc.id, this.view.state);
    for (const id of this.states.keys()) {
      if (this.states.size <= KEPT_STATES) break;
      this.states.delete(id);
    }
  }

  private async nameFromContent() {
    const { doc } = this.current;
    if (!doc || !this.view || !isDefaultTitle(doc.title)) return;
    const title = deriveTitle(this.view.state.doc.toString());
    if (title) await this.applyRename(title);
  }

  /** Saves, then names or drops an untitled note before leaving it. */
  private async leave() {
    const { doc } = this.current;
    if (!doc) return;
    await this.requireSaved();
    if (isDefaultTitle(doc.title) && !this.text().trim()) {
      await api.discardIfEmpty(doc.id);
      this.set({ doc: null });
      return;
    }
    await this.nameFromContent();
    this.remember();
  }

  private show(doc: Doc, selection?: { from: number; to: number }) {
    const { view } = this;
    if (!view) return;
    const content = doc.content.replace(/\r\n/g, "\n");
    this.crlf = doc.content.includes("\r\n");
    this.base = doc.modified;
    this.dirty = false;
    const kept = this.states.get(doc.id);
    this.loading = true;
    view.setState(
      kept && kept.doc.toString() === content ? kept : this.state(content),
    );
    configure(view, this.mode, this.root);
    this.loading = false;
    if (selection) {
      const clamp = (n: number) => Math.min(n, view.state.doc.length);
      const range = EditorSelection.range(
        clamp(selection.from),
        clamp(selection.to),
      );
      view.dispatch({
        selection: range,
        effects: EditorView.scrollIntoView(range, { y: "center" }),
      });
    } else {
      view.dispatch({ scrollIntoView: true });
    }
    this.set({ doc: { id: doc.id, title: doc.title }, status: "saved" });
  }

  open = (id: string, range?: { from: number; to: number }) =>
    this.enqueue(async () => {
      if (this.current.doc?.id === id) {
        if (range) {
          this.view?.dispatch({
            selection: { anchor: range.from, head: range.to },
            effects: EditorView.scrollIntoView(range.from, { y: "center" }),
          });
        }
        return;
      }
      await this.leave();
      const doc = await api.openDoc(id);
      this.show(doc, range ?? { from: doc.cursor, to: doc.cursor });
      this.options.onDocsChanged();
    });

  create = (title = "", content = "") =>
    this.enqueue(async () => {
      const { doc } = this.current;
      const blank =
        !title && !content && doc && isDefaultTitle(doc.title) && !this.text();
      if (blank) return;
      await this.leave();
      const created = await api.createDoc(title, content);
      this.show(await api.openDoc(created.id));
      this.options.onDocsChanged();
    });

  private async applyRename(title: string) {
    const { doc } = this.current;
    if (!doc) return;
    const renamed = await api.renameDoc(doc.id, title);
    this.states.delete(doc.id);
    this.base = renamed.modified;
    this.set({ doc: { id: renamed.id, title: renamed.title } });
    this.options.onDocsChanged();
  }

  rename = (title: string) =>
    this.enqueue(async () => {
      const clean = title.trim();
      if (!clean || clean === this.current.doc?.title) return;
      await this.requireSaved();
      await this.applyRename(clean);
    });

  duplicate = (id: string) =>
    this.enqueue(async () => {
      await this.leave();
      const copy = await api.duplicateDoc(id);
      this.show(await api.openDoc(copy.id));
      this.options.onDocsChanged();
    });

  /** Moves a note to the Trash and returns what is needed to undo. */
  remove = (id: string) =>
    this.enqueue(async () => {
      const isOpen = this.current.doc?.id === id;
      if (isOpen) await this.requireSaved();
      const { title, content } = await api.readDoc(id);
      await api.deleteDoc(id);
      this.states.delete(id);
      if (isOpen) {
        this.dirty = false;
        this.set({ doc: null, status: "saved" });
        await this.openLatest();
      }
      this.options.onDocsChanged();
      return { title, content };
    });

  private async openLatest() {
    const [latest] = await api.listDocs();
    const id = latest?.id ?? (await api.createDoc("", "")).id;
    this.show(await api.openDoc(id));
  }

  start = (lastDoc: string | null, welcome: string) =>
    this.enqueue(async () => {
      if (lastDoc) {
        try {
          const doc = await api.openDoc(lastDoc);
          this.show(doc, { from: doc.cursor, to: doc.cursor });
          return;
        } catch {
          // Renamed or deleted outside the app: fall back to the latest note.
        }
      } else if (!(await api.listDocs()).length) {
        await api.createDoc("Bienvenue", welcome);
      }
      await this.openLatest();
    });

  /** The notes folder changed: nothing of the old one stays open. */
  relocate = () =>
    this.enqueue(async () => {
      this.states.clear();
      this.dirty = false;
      this.set({ doc: null, status: "saved" });
      await this.openLatest();
      this.options.onDocsChanged();
    });

  settle = () =>
    this.enqueue(async () => {
      if (await this.write()) await this.nameFromContent();
    });

  /** Picks up edits another app made while we were away. */
  sync = () =>
    this.enqueue(async () => {
      const { doc } = this.current;
      const { view } = this;
      if (!doc || !view || this.dirty) return;
      const disk = await api.readDoc(doc.id).catch(() => null);
      if (!disk || disk.modified === this.base || this.dirty) return;
      this.base = disk.modified;
      this.crlf = disk.content.includes("\r\n");
      this.replace(disk.content.replace(/\r\n/g, "\n"), true);
    });

  /** Swaps the content as one undoable step touching only what differs. */
  replace(next: string, disk = false) {
    const { view } = this;
    if (!view) return;
    const old = view.state.doc.toString();
    if (old === next) return;
    let from = 0;
    while (from < old.length && old[from] === next[from]) from++;
    let end = 0;
    const room = Math.min(old.length, next.length) - from;
    while (end < room && old.at(-1 - end) === next.at(-1 - end)) end++;
    this.loading = disk;
    view.dispatch({
      changes: {
        from,
        to: old.length - end,
        insert: next.slice(from, next.length - end),
      },
      annotations: [fromDisk.of(disk), Transaction.userEvent.of("replace")],
    });
    this.loading = false;
  }
}
