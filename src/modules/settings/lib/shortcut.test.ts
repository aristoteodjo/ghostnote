import { expect, it } from "vitest";
import { formatShortcut, shortcutFromEvent } from "./shortcut";

const key = (code: string, mods = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

it("requires a real modifier", () => {
  expect(shortcutFromEvent(key("KeyA", { shiftKey: true }))).toBeNull();
  expect(shortcutFromEvent(key("MetaLeft", { metaKey: true }))).toBeNull();
  expect(shortcutFromEvent(key("KeyG", { altKey: true, metaKey: true }))).toBe(
    "Alt+Super+KeyG",
  );
  expect(shortcutFromEvent(key("F5"))).toBe("F5");
});

it("prints macOS symbols", () => {
  expect(formatShortcut("Alt+Shift+Super+KeyG")).toBe("⌥⇧⌘G");
  expect(formatShortcut("")).toBe("Aucun");
});
