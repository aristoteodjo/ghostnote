import { EditorView, ViewPlugin } from "@codemirror/view";

/**
 * Copies what the mouse just selected, as terminals do. Keyboard selections
 * are left alone, so text can still be selected and pasted over.
 */
export function copyOnSelect(enabled: () => boolean, onCopied: () => void) {
  return ViewPlugin.define(
    (view) => {
      // The button is often released outside the editor.
      const onMouseUp = () => {
        if (!plugin.selecting) return;
        plugin.selecting = false;
        const { state } = view;
        const text = state.selection.ranges
          .map((r) => state.sliceDoc(r.from, r.to))
          .join("");
        if (!text.trim() || !enabled()) return;
        // Goes through the editor's own copy handler: Markdown plus HTML.
        if (document.execCommand("copy")) onCopied();
      };
      window.addEventListener("mouseup", onMouseUp);
      const plugin = {
        selecting: false,
        destroy: () => window.removeEventListener("mouseup", onMouseUp),
      };
      return plugin;
    },
    {
      provide: (plugin) =>
        EditorView.domEventObservers({
          mousedown(e, view) {
            const p = view.plugin(plugin);
            if (p) p.selecting = e.button === 0 && !e.ctrlKey;
          },
          // Moving selected text is not selecting it.
          dragstart(_, view) {
            const p = view.plugin(plugin);
            if (p) p.selecting = false;
          },
        }),
    },
  );
}
