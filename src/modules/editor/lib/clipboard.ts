import { type Extension, Prec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { api } from "@/lib/api";
import { markdownToHtml, pasteAsMarkdown } from "./html";
import { enclosing } from "./marks";
import { editorMode } from "./mode";
import { balancedDeletion } from "./rich";

const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

let plainPaste = false;

function insert(view: EditorView, text: string) {
  view.dispatch(view.state.replaceSelection(text), {
    userEvent: "input.paste",
    scrollIntoView: true,
  });
}

/** Copies Markdown as text and its rendering as HTML, for rich targets. */
function copy(event: ClipboardEvent, view: EditorView, cut: boolean) {
  const { state } = view;
  const ranges = state.selection.ranges.filter((r) => !r.empty);
  if (!ranges.length || !event.clipboardData) return false;
  const text = ranges.map((r) => state.sliceDoc(r.from, r.to)).join("\n");
  event.preventDefault();
  event.clipboardData.setData("text/plain", text);
  if (state.facet(editorMode) !== "source") {
    event.clipboardData.setData("text/html", markdownToHtml(text));
  }
  if (cut) {
    const rich = state.facet(editorMode) === "rich";
    view.dispatch({
      changes: ranges.flatMap((r) =>
        rich ? balancedDeletion(state, r.from, r.to) : [r],
      ),
      userEvent: "delete.cut",
      scrollIntoView: true,
    });
  }
  return true;
}

function paste(
  event: ClipboardEvent,
  view: EditorView,
  onError: (message: string) => void,
) {
  const data = event.clipboardData;
  if (!data) return false;
  const plain = data.getData("text/plain");
  const { from } = view.state.selection.main;
  if (plainPaste || enclosing(view.state, from, from, "FencedCode")) {
    return false;
  }
  const image = [...data.files].find((f) => IMAGE_TYPES[f.type]);
  if (image && !plain) {
    event.preventDefault();
    void image
      .arrayBuffer()
      .then((b) => api.saveImage(IMAGE_TYPES[image.type] ?? "", b))
      .then((path) => insert(view, `![](${path})`))
      .catch((e) => onError(String(e)));
    return true;
  }
  if (view.state.facet(editorMode) === "source") return false;
  const markdown = pasteAsMarkdown(data.getData("text/html"), plain);
  if (!markdown) return false;
  event.preventDefault();
  insert(view, markdown);
  return true;
}

export const markdownClipboard = (
  onError: (message: string) => void,
): Extension =>
  Prec.high(
    EditorView.domEventHandlers({
      keydown(e) {
        plainPaste = e.metaKey && e.shiftKey && e.key.toLowerCase() === "v";
        return false;
      },
      copy: (e, view) => copy(e, view, false),
      cut: (e, view) => copy(e, view, true),
      paste: (e, view) => paste(e, view, onError),
    }),
  );
