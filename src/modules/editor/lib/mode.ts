import { Facet } from "@codemirror/state";

export type EditorMode = "rich" | "hybrid" | "source";

export const EDITOR_MODES: EditorMode[] = ["rich", "hybrid", "source"];

export const editorMode = Facet.define<EditorMode, EditorMode>({
  combine: (values) => values[0] ?? "hybrid",
});

/** Absolute notes folder, to resolve relative images. */
export const notesDir = Facet.define<string, string>({
  combine: (values) => values[0] ?? "",
});
