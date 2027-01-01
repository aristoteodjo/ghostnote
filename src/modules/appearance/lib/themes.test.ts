import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { nextOpacity, resolveTheme, THEMES } from "./themes";

const css = readFileSync("src/styles/themes.css", "utf8");

function tokens(theme: string) {
  const block = css
    .split("}")
    .find((b) => b.includes(`[data-theme="${theme}"]`));
  return Object.fromEntries(
    [...(block ?? "").matchAll(/--([\w-]+):\s*(#[\da-f]{6})/g)].map((m) => [
      m[1],
      m[2] ?? "",
    ]),
  ) as Record<string, string>;
}

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a = "", b = "") => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

it.each(THEMES.map((t) => t.value))("%s is readable (AA)", (theme) => {
  const t = tokens(theme);
  for (const [text, background] of [
    ["ink", "surface"],
    ["ink", "tint"],
    ["soft", "surface"],
    ["soft", "raised"],
    ["soft", "sunken"],
    ["soft", "tint"],
    ["accent", "surface"],
    ["on-accent", "accent"],
    ["danger", "raised"],
  ] as const) {
    expect(
      contrast(t[text], t[background]),
      `${text} on ${background}`,
    ).toBeGreaterThanOrEqual(4.5);
  }
});

it("follows the system unless a theme is chosen", () => {
  expect(resolveTheme("system", true)).toMatchObject({ value: "dark" });
  expect(resolveTheme("system", false)).toMatchObject({ value: "light" });
  expect(resolveTheme("sand", true)).toMatchObject({ dark: false });
});

it("cycles opacity presets", () => {
  expect([1, 0.85, 0.7, 0.5, 0.3].map(nextOpacity)).toEqual([
    0.85, 0.7, 0.5, 1, 1,
  ]);
});
