const DEFAULT_TITLE = /^Sans titre( \d+)?$/;

export const isDefaultTitle = (title: string) => DEFAULT_TITLE.test(title);

/** First written line, stripped of its Markdown. */
export function deriveTitle(content: string): string {
  for (const raw of content.split("\n")) {
    const line = raw
      .replace(/^(?:\s|>|#{1,6}\s|[-*+]\s|\d+[.)]\s|\[[ xX]\]\s)+/, "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_~`|]/g, "")
      .trim();
    if (/[\p{L}\p{N}]/u.test(line)) return line.slice(0, 60).trim();
  }
  return "";
}
