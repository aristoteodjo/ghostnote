/** In-memory backend, to work on the interface in a plain browser. */
import { emit } from "@tauri-apps/api/event";
import {
  mockConvertFileSrc,
  mockIPC,
  mockWindows,
} from "@tauri-apps/api/mocks";
import type { Doc, Hit, Prefs, ShellState } from "./api";

export function installMock() {
  mockWindows("editor", "bubble");
  mockConvertFileSrc("macos");
  const docs = new Map<string, Doc>();
  const snapshots = new Map<string, { at: number; content: string }[]>();
  let last: string | null = null;
  let shell: ShellState = {
    view: "editor",
    clickThrough: false,
  };
  let prefs: Prefs = {
    autoClose: false,
    mode: "bubble",
    alwaysOnTop: true,
    privacy: false,
    sidebar: false,
    opacity: 1,
    minWidth: 240,
    minHeight: 160,
    fontSize: 15,
    editorMode: "hybrid",
    theme: "system",
    bubbleIcon: "ghost",
    bubbleImage: "",
    copyOnSelect: true,
    onboarded: true,
    autoUpdate: true,
    notesDir: "/mock",
    shortcuts: {
      toggle: "Alt+Super+KeyG",
      newNote: "Alt+Super+KeyN",
      clickThrough: "Alt+Shift+Super+KeyG",
    },
  };
  const setShell = (patch: Partial<ShellState>) => {
    shell = { ...shell, ...patch };
    void emit("shell:state", shell);
  };
  const create = (title: string, content: string) => {
    const base = title || "Sans titre";
    let id = `${base}.md`;
    for (let n = 2; docs.has(id); n++) id = `${base} ${n}.md`;
    const doc = { id, title: id.slice(0, -3), content, modified: Date.now() };
    docs.set(id, doc);
    return doc;
  };
  const get = (id: string) => {
    const doc = docs.get(id);
    if (!doc) throw new Error(`Introuvable : ${id}`);
    return doc;
  };
  const search = (query: string): Hit[] => {
    const q = query.toLowerCase();
    return [...docs.values()].flatMap((d) => {
      const at = d.content.toLowerCase().indexOf(q);
      const inTitle = d.title.toLowerCase().indexOf(q);
      if (at < 0 && inTitle < 0) return [];
      const text = d.content.slice(at, at + 90).replace(/\s+/g, " ");
      return [
        {
          id: d.id,
          title: d.title,
          titleMarks: inTitle < 0 ? [] : [[inTitle, inTitle + q.length]],
          modified: d.modified,
          score: 1,
          snippets:
            at < 0
              ? []
              : [{ text, marks: [[0, q.length]], from: at, to: at + q.length }],
        } satisfies Hit,
      ];
    });
  };

  // biome-ignore lint/suspicious/noExplicitAny: loose IPC payloads
  const handlers: Record<string, (a: any) => unknown> = {
    boot: () => {
      setTimeout(() => void emit("editor:show", [560, 40]), 50);
      return {
        lastDoc: last,
        recovered: false,
        launchAtLogin: false,
        shortcutErrors: [],
        version: "0.1.0",
      };
    },
    get_prefs: () => prefs,
    set_prefs: ({ next }) => {
      prefs = next;
      return prefs;
    },
    set_launch_at_login: ({ on }) => on,
    pick_notes_dir: () => null,
    pick_bubble_image: () => null,
    list_docs: () =>
      [...docs.values()]
        .sort((a, b) => b.modified - a.modified)
        .map(({ content, ...d }) => ({ ...d, excerpt: content.slice(0, 90) })),
    search_docs: ({ query }) => search(query),
    open_doc: ({ id }) => {
      last = id;
      return { ...get(id), cursor: 0 };
    },
    read_doc: ({ id }) => get(id),
    create_doc: ({ title, content }) => create(title, content),
    save_doc: ({ id, content }) => {
      const list = snapshots.get(id) ?? [];
      list.unshift({ at: Date.now(), content: get(id).content });
      snapshots.set(id, list);
      docs.set(id, { ...get(id), content, modified: Date.now() });
      return { modified: get(id).modified, external: false };
    },
    rename_doc: ({ id, title }) => {
      const { content } = get(id);
      docs.delete(id);
      return create(title, content);
    },
    duplicate_doc: ({ id }) =>
      create(`${get(id).title} copie`, get(id).content),
    delete_doc: ({ id }) => void docs.delete(id),
    discard_if_empty: ({ id }) => docs.delete(id),
    list_snapshots: ({ id }) =>
      (snapshots.get(id) ?? []).map((s) => ({
        at: s.at,
        size: s.content.length,
        preview: s.content.slice(0, 80),
      })),
    read_snapshot: ({ id, at }) =>
      snapshots.get(id)?.find((s) => s.at === at)?.content,
    open_link: ({ url }) => console.info("open", url),
    start_onboarding: () => console.info("onboarding"),
    finish_onboarding: () => console.info("onboarded"),
    check_update: () => null,
    shell_state: () => shell,
    shell_toggle: () =>
      setShell({ view: shell.view === "editor" ? "bubble" : "editor" }),
    shell_collapse: () => {
      void emit("editor:hide");
      setTimeout(() => void emit("editor:show", [560, 40]), 1200);
    },
    set_click_through: ({ on }) => setShell({ clickThrough: on }),
  };
  mockIPC((command, args) => handlers[command]?.(args) ?? null, {
    shouldMockEvents: true,
  });
}
