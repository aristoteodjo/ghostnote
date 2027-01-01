import { describe, expect, it } from "vitest";
import { inlineToHtml, pasteAsMarkdown } from "./html";

describe("paste", () => {
  it("converts rich content to Markdown", () => {
    const html =
      "<h2>Titre</h2><p>Un <strong>mot</strong></p><ul><li>a<ul><li>b</li></ul></li></ul>";
    expect(pasteAsMarkdown(html, "Titre Un mot a b")).toBe(
      "## Titre\n\nUn **mot**\n\n- a\n  - b",
    );
  });
  it("converts tables and numbered lists", () => {
    const table =
      "<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>";
    expect(pasteAsMarkdown(table, "a 1")).toMatch(
      /\| a +\|\n\| -+ \|\n\| 1 +\|/,
    );
    expect(pasteAsMarkdown("<ol><li>a</li><li>b</li></ol>", "a b")).toBe(
      "1. a\n2. b",
    );
  });
  it("trusts plain text that is already Markdown or code", () => {
    expect(pasteAsMarkdown("<b>x</b>", "**x**")).toBeNull();
    expect(pasteAsMarkdown('<pre class="vscode-x">x</pre>', "x")).toBeNull();
    expect(pasteAsMarkdown("<span>x</span>", "x")).toBeNull();
  });
  it("keeps table cells free of scripts and remote resources", () => {
    const hostile =
      '![a](https://t.co/p.png)<img src=x onerror="a()"><script>b()</script>' +
      '<b style="background:url(https://t.co)">x</b><svg><image href="https://t.co"/></svg>';
    expect(inlineToHtml(hostile)).not.toMatch(
      /<(?!\/?(strong|em|a)\b)|t\.co|style/,
    );
    expect(inlineToHtml("**a** `b`")).toBe("<strong>a</strong> <code>b</code>");
  });
});
