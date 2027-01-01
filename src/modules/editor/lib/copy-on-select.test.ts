import { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { copyOnSelect } from "./copy-on-select";

const exec = vi.fn(() => true);
const copied = vi.fn();
let enabled = true;
let view: EditorView;

beforeEach(() => {
  enabled = true;
  vi.clearAllMocks();
  document.execCommand = exec;
  // Missing from jsdom, read by CodeMirror on mousedown.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  view = new EditorView({
    parent: document.body,
    doc: "one two",
    extensions: copyOnSelect(() => enabled, copied),
  });
});
afterEach(() => view.destroy());

const fire = (target: EventTarget, type: string, init: MouseEventInit = {}) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, ...init }));
const select = (anchor: number, head: number) =>
  view.dispatch({ selection: { anchor, head } });

it("copies a mouse selection, even released outside the editor", () => {
  fire(view.contentDOM, "mousedown");
  select(0, 3);
  expect(exec).not.toHaveBeenCalled();
  fire(window, "mouseup");
  expect(exec).toHaveBeenCalledExactlyOnceWith("copy");
  expect(copied).toHaveBeenCalledOnce();
});

it("ignores clicks, blanks, keyboard selections and drags", () => {
  fire(view.contentDOM, "mousedown");
  select(2, 2);
  fire(window, "mouseup");

  fire(view.contentDOM, "mousedown");
  select(3, 4);
  fire(window, "mouseup");

  select(0, 3);
  fire(window, "mouseup");

  fire(view.contentDOM, "mousedown");
  fire(view.contentDOM, "dragstart");
  fire(window, "mouseup");
  expect(exec).not.toHaveBeenCalled();
});

it("does nothing when turned off", () => {
  enabled = false;
  fire(view.contentDOM, "mousedown");
  select(0, 3);
  fire(window, "mouseup");
  expect(exec).not.toHaveBeenCalled();
});
