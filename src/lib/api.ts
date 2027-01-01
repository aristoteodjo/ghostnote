import type { EditorMode } from "@/modules/editor/lib/mode";
import { invoke } from "@tauri-apps/api/core";

export type VisibilityMode = "bubble" | "autoHide";
export type BubbleIcon = "ghost" | "classic" | "custom";
export type Theme =
  | "system"
  | "light"
  | "sand"
  | "mint"
  | "rose"
  | "dark"
  | "graphite"
  | "dusk"
  | "forest";
export type Shortcuts = {
  toggle: string;
  newNote: string;
  clickThrough: string;
};
export type Prefs = {
  /** Close the editor when another window takes focus. */
  autoClose: boolean;
  /** What stays on screen once it is closed. */
  mode: VisibilityMode;
  alwaysOnTop: boolean;
  privacy: boolean;
  sidebar: boolean;
  opacity: number;
  minWidth: number;
  minHeight: number;
  fontSize: number;
  editorMode: EditorMode;
  theme: Theme;
  bubbleIcon: BubbleIcon;
  /** Absolute path of the imported image, empty when there is none. */
  bubbleImage: string;
  /** Copy text as soon as the mouse has selected it. */
  copyOnSelect: boolean;
  onboarded: boolean;
  autoUpdate: boolean;
  notesDir: string;
  shortcuts: Shortcuts;
};
export type Boot = {
  lastDoc: string | null;
  recovered: boolean;
  launchAtLogin: boolean;
  shortcutErrors: string[];
  version: string;
};
export type ShellState = {
  view: "bubble" | "editor" | "hidden";
  clickThrough: boolean;
};
export type DocMeta = {
  id: string;
  title: string;
  modified: number;
  excerpt: string;
};
export type Doc = {
  id: string;
  title: string;
  content: string;
  modified: number;
};
export type Mark = [number, number];
export type Snippet = { text: string; marks: Mark[]; from: number; to: number };
export type Hit = {
  id: string;
  title: string;
  titleMarks: Mark[];
  modified: number;
  score: number;
  snippets: Snippet[];
};
export type Snapshot = { at: number; size: number; preview: string };

export const api = {
  boot: () => invoke<Boot>("boot"),
  getPrefs: () => invoke<Prefs>("get_prefs"),
  setPrefs: (next: Prefs) => invoke<Prefs>("set_prefs", { next }),
  setLaunchAtLogin: (on: boolean) =>
    invoke<boolean>("set_launch_at_login", { on }),
  pickNotesDir: () => invoke<string | null>("pick_notes_dir"),
  pickBubbleImage: () => invoke<string | null>("pick_bubble_image"),

  listDocs: () => invoke<DocMeta[]>("list_docs"),
  searchDocs: (query: string) => invoke<Hit[]>("search_docs", { query }),
  openDoc: (id: string) => invoke<Doc & { cursor: number }>("open_doc", { id }),
  readDoc: (id: string) => invoke<Doc>("read_doc", { id }),
  createDoc: (title: string, content: string) =>
    invoke<Doc>("create_doc", { title, content }),
  saveDoc: (id: string, content: string, base: number, cursor: number) =>
    invoke<{ modified: number; external: boolean }>("save_doc", {
      id,
      content,
      base,
      cursor,
    }),
  renameDoc: (id: string, title: string) =>
    invoke<Doc>("rename_doc", { id, title }),
  duplicateDoc: (id: string) => invoke<Doc>("duplicate_doc", { id }),
  deleteDoc: (id: string) => invoke<void>("delete_doc", { id }),
  discardIfEmpty: (id: string) => invoke<boolean>("discard_if_empty", { id }),
  listSnapshots: (id: string) => invoke<Snapshot[]>("list_snapshots", { id }),
  readSnapshot: (id: string, at: number) =>
    invoke<string>("read_snapshot", { id, at }),
  saveImage: (ext: string, bytes: ArrayBuffer) =>
    invoke<string>("save_image", bytes, { headers: { "x-ext": ext } }),
  revealDoc: (id: string) => invoke<void>("reveal_doc", { id }),
  openLink: (url: string) => invoke<void>("open_link", { url }),

  shellState: () => invoke<ShellState>("shell_state"),
  toggle: () => invoke<void>("shell_toggle"),
  collapse: () => invoke<void>("shell_collapse"),
  hide: () => invoke<void>("shell_hide"),
  zoom: () => invoke<void>("shell_zoom"),
  finishHide: () => invoke<void>("finish_hide"),
  editorSettled: () => invoke<void>("editor_settled"),
  setClickThrough: (on: boolean) => invoke<void>("set_click_through", { on }),
  bubbleMenu: () => invoke<void>("bubble_menu"),
  startOnboarding: () => invoke<void>("start_onboarding"),
  finishOnboarding: () => invoke<void>("finish_onboarding"),
  /** Installs a newer version if there is one, and returns its number. */
  checkUpdate: () => invoke<string | null>("check_update"),
  restart: () => invoke<void>("restart"),
  quit: () => invoke<void>("quit"),
};
