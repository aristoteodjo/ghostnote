const LABELS_KEY = "key-labels";
const MODIFIERS: [string, string][] = [
  ["Control", "⌃"],
  ["Alt", "⌥"],
  ["Shift", "⇧"],
  ["Super", "⌘"],
];
const NAMED: Record<string, string> = {
  Space: "Espace",
  Enter: "↩",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

function labels(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LABELS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** Shortcuts store physical keys; this learns what the layout prints. */
export function learnKeyLabel(e: KeyboardEvent) {
  if (e.altKey || !/^Key/.test(e.code) || !/^[a-z]$/i.test(e.key)) return;
  const known = labels();
  const label = e.key.toUpperCase();
  if (known[e.code] === label) return;
  localStorage.setItem(
    LABELS_KEY,
    JSON.stringify({ ...known, [e.code]: label }),
  );
}

export function shortcutFromEvent(
  e: Pick<
    KeyboardEvent,
    "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"
  >,
): string | null {
  const usable = /^(Key[A-Z]|Digit\d|F\d{1,2}|Space|Enter|Arrow\w+)$/;
  if (!usable.test(e.code)) return null;
  const isFunction = /^F\d/.test(e.code);
  if (!isFunction && !e.metaKey && !e.ctrlKey && !e.altKey) return null;
  const parts = [
    e.ctrlKey && "Control",
    e.altKey && "Alt",
    e.shiftKey && "Shift",
    e.metaKey && "Super",
    e.code,
  ];
  return parts.filter(Boolean).join("+");
}

export function formatShortcut(value: string): string {
  if (!value) return "Aucun";
  const parts = value.split("+");
  const code = parts.at(-1) ?? "";
  const symbols = MODIFIERS.filter(([name]) => parts.includes(name))
    .map(([, symbol]) => symbol)
    .join("");
  const key = labels()[code] ?? NAMED[code] ?? code.replace(/^(Key|Digit)/, "");
  return symbols + key;
}
