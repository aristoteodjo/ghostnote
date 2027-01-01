import { SearchQuery } from "@codemirror/search";
import type { EditorState } from "@codemirror/state";

export type Match = { from: number; to: number };
export const MAX_MATCHES = 5000;

export function findMatches(
  state: EditorState,
  text: string,
  caseSensitive: boolean,
): Match[] {
  if (!text) return [];
  const query = new SearchQuery({ search: text, caseSensitive, literal: true });
  const cursor = query.getCursor(state);
  const out: Match[] = [];
  for (let n = cursor.next(); !n.done; n = cursor.next()) {
    out.push({ from: n.value.from, to: n.value.to });
    if (out.length === MAX_MATCHES) break;
  }
  return out;
}

/** First match at or after `pos`, wrapping to the start. */
export function matchFrom(matches: Match[], pos: number): number {
  if (!matches.length) return -1;
  const index = matches.findIndex((m) => m.from >= pos);
  return Math.max(index, 0);
}
