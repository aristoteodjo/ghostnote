import {
  closeSearchPanel,
  openSearchPanel,
  SearchQuery,
  setSearchQuery,
} from "@codemirror/search";
import { EditorView } from "@codemirror/view";
import { CaseSensitive, ChevronDown, ChevronUp, X } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import type { DocumentController } from "@/modules/documents/lib/controller";
import { findMatches, MAX_MATCHES, matchFrom } from "./lib/matches";

export function FindBar(props: {
  controller: DocumentController;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Changes when the document does, to keep the count honest. */
  revision: string;
  onClose: () => void;
}) {
  const { controller, inputRef } = props;
  const [text, setText] = useState(() => {
    const state = controller.getView()?.state;
    const { from = 0, to = 0 } = state?.selection.main ?? {};
    const selected = state?.sliceDoc(from, to) ?? "";
    return selected.includes("\n") ? "" : selected;
  });
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [found, setFound] = useState({ index: -1, total: 0 });

  const go = (step: 0 | 1 | -1, query = text, exact = caseSensitive) => {
    const view = controller.getView();
    if (!view) return;
    const matches = findMatches(view.state, query, exact);
    const { from, to } = view.state.selection.main;
    let index = matchFrom(matches, from);
    const onMatch = matches[index]?.from === from && matches[index]?.to === to;
    if (step === 1 && onMatch) index = (index + 1) % matches.length;
    if (step === -1 && matches.length) {
      index = (index - 1 + matches.length) % matches.length;
    }
    const match = matches[index];
    if (match) {
      view.dispatch({
        selection: { anchor: match.from, head: match.to },
        effects: EditorView.scrollIntoView(match.from, { y: "center" }),
      });
    }
    setFound({ index, total: matches.length });
  };

  useEffect(() => {
    const view = controller.getView();
    if (!view) return;
    openSearchPanel(view);
    view.dispatch({
      effects: setSearchQuery.of(
        new SearchQuery({ search: text, caseSensitive, literal: true }),
      ),
    });
  }, [controller, text, caseSensitive]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: recount on revision
  useEffect(() => {
    const view = controller.getView();
    if (!view) return;
    const matches = findMatches(view.state, text, caseSensitive);
    const { from } = view.state.selection.main;
    setFound({
      index: matches.findIndex((m) => m.from === from),
      total: matches.length,
    });
  }, [props.revision]);

  useEffect(() => {
    inputRef.current?.select();
    return () => {
      const view = controller.getView();
      if (view) closeSearchPanel(view);
    };
  }, [controller, inputRef]);

  const total = `${found.total}${found.total === MAX_MATCHES ? "+" : ""}`;
  const count = !text
    ? ""
    : found.total
      ? `${found.index + 1} sur ${total}`
      : "Aucun résultat";

  return (
    <search className="flex items-center gap-1 border-b border-line px-3 py-1.5">
      <input
        ref={inputRef}
        // biome-ignore lint/a11y/noAutofocus: opened by an explicit shortcut
        autoFocus
        className="gn-field min-w-0 flex-1"
        placeholder="Chercher dans la note"
        aria-label="Chercher dans la note"
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          go(0, e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            go(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            e.preventDefault();
            props.onClose();
          }
        }}
      />
      <output className="min-w-20 text-right text-[12px] text-soft tabular-nums">
        {count}
      </output>
      <button
        type="button"
        className="gn-icon-button"
        aria-pressed={caseSensitive}
        aria-label="Respecter la casse"
        title="Respecter la casse"
        onClick={() => {
          setCaseSensitive(!caseSensitive);
          go(0, text, !caseSensitive);
        }}
      >
        <CaseSensitive size={16} />
      </button>
      <button
        type="button"
        className="gn-icon-button"
        aria-label="Résultat précédent"
        title="Précédent (⇧↩)"
        disabled={!found.total}
        onClick={() => go(-1)}
      >
        <ChevronUp size={16} />
      </button>
      <button
        type="button"
        className="gn-icon-button"
        aria-label="Résultat suivant"
        title="Suivant (↩)"
        disabled={!found.total}
        onClick={() => go(1)}
      >
        <ChevronDown size={16} />
      </button>
      <button
        type="button"
        className="gn-icon-button"
        aria-label="Fermer la recherche"
        title="Fermer (Échap)"
        onClick={props.onClose}
      >
        <X size={15} />
      </button>
    </search>
  );
}
