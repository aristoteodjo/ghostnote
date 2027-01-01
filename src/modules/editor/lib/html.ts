import { gfm } from "@joplin/turndown-plugin-gfm";
import DOMPurify from "dompurify";
import { marked } from "marked";
import TurndownService from "turndown";

const clean = (html: string) =>
  DOMPurify.sanitize(html, { FORBID_TAGS: ["style", "form", "input"] });

/** Live DOM: nothing in here may fetch a remote resource. */
export const inlineToHtml = (markdown: string) =>
  DOMPurify.sanitize(
    marked.parseInline(markdown, { async: false, gfm: true }),
    {
      ALLOWED_TAGS: ["strong", "em", "del", "code", "a", "br"],
      ALLOWED_ATTR: ["href", "title"],
    },
  );

export const markdownToHtml = (markdown: string) =>
  clean(marked.parse(markdown, { async: false, gfm: true }));

const STRUCTURE =
  /<(h[1-6]|ul|ol|table|strong|b|em|i|a|pre|blockquote|code|del|s)[\s>]/i;
const MARKDOWN =
  /^(#{1,6} |[-*+] |\d+\. |> |```|\|.+\|)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\n]+\)/m;

let service: TurndownService | null = null;

function turndown(): TurndownService {
  if (!service) {
    service = new TurndownService({
      headingStyle: "atx",
      bulletListMarker: "-",
      codeBlockStyle: "fenced",
      emDelimiter: "*",
    });
    service.use(gfm);
    service.remove(["style", "script", "title"]);
    service.addRule("listItem", {
      filter: "li",
      replacement(content, node) {
        const parent = node.parentElement;
        const start = Number(parent?.getAttribute("start") ?? 1);
        const index = parent ? [...parent.children].indexOf(node) : 0;
        const marker = parent?.nodeName === "OL" ? `${start + index}. ` : "- ";
        const body = content
          .trim()
          .replace(/\n/g, `\n${" ".repeat(marker.length)}`);
        return `${marker}${body}${node.nextSibling ? "\n" : ""}`;
      },
    });
  }
  return service;
}

/**
 * Markdown to insert for a rich paste, or null when the plain text is
 * already the better source (Markdown, code editors, unstyled text).
 */
export function pasteAsMarkdown(html: string, plain: string): string | null {
  if (!html || MARKDOWN.test(plain)) return null;
  if (!STRUCTURE.test(html) || /vscode-|data-vscode/i.test(html)) return null;
  // Google Docs wraps everything in a meaningless bold tag.
  const source = html.replace(
    /<b [^>]*font-weight:\s*normal[^>]*>([\s\S]*)<\/b>/i,
    "$1",
  );
  return turndown().turndown(clean(source)).trim() || null;
}
