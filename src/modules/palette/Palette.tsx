import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppModal } from "@/components/shared/app-modal";
import { api, type Mark } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";

const RECENTS = 60;

type Row = {
  key: string;
  id: string | null;
  title: string;
  titleMarks: Mark[];
  text: string;
  marks: Mark[];
  modified?: number;
  /** Further match of the document shown just above. */
  nested?: boolean;
  range?: { from: number; to: number };
};

function Marked({ text, marks }: { text: string; marks: Mark[] }) {
  let at = 0;
  const parts = marks.flatMap(([from, to]) => {
    const before = text.slice(at, from);
    at = to;
    return [before, <mark key={from}>{text.slice(from, to)}</mark>];
  });
  return (
    <>
      {parts}
      {text.slice(at)}
    </>
  );
}

export function Palette(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentId?: string;
  onOpenDoc: (id: string, range?: { from: number; to: number }) => void;
  onCreate: (title: string) => void;
  onDelete: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const text = query.trim();

  const docs = useQuery({
    queryKey: ["docs", "list"],
    queryFn: api.listDocs,
    enabled: props.open,
    staleTime: 0,
  });
  const hits = useQuery({
    queryKey: ["docs", "search", text],
    queryFn: () => api.searchDocs(text),
    enabled: props.open && !!text,
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 10_000,
  });

  const rows: Row[] = text
    ? (hits.data ?? []).flatMap((hit) => {
        const [first, ...rest] = hit.snippets;
        const head: Row = {
          key: hit.id,
          id: hit.id,
          title: hit.title,
          titleMarks: hit.titleMarks,
          text: first?.text ?? "",
          marks: first?.marks ?? [],
          modified: hit.modified,
          range: first && { from: first.from, to: first.to },
        };
        return [
          head,
          ...rest.map(
            (s): Row => ({
              ...head,
              key: `${hit.id}:${s.from}`,
              text: s.text,
              marks: s.marks,
              nested: true,
              range: { from: s.from, to: s.to },
            }),
          ),
        ];
      })
    : (docs.data ?? []).slice(0, RECENTS).map((doc) => ({
        key: doc.id,
        id: doc.id,
        title: doc.title,
        titleMarks: [],
        text: doc.excerpt,
        marks: [],
        modified: doc.modified,
      }));
  if (text) {
    rows.push({
      key: "create",
      id: null,
      title: `Créer « ${text} »`,
      titleMarks: [],
      text: "",
      marks: [],
    });
  }
  const index = Math.min(active, rows.length - 1);

  useEffect(() => {
    list.current
      ?.querySelector(`[data-index="${index}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const close = () => {
    props.onOpenChange(false);
    setQuery("");
    setActive(0);
  };
  const choose = (row: Row | undefined) => {
    if (!row) return;
    close();
    if (row.id) props.onOpenDoc(row.id, row.range);
    else props.onCreate(text);
  };

  return (
    <AppModal
      bare
      open={props.open}
      onOpenChange={(open) => (open ? props.onOpenChange(true) : close())}
      title="Rechercher dans toutes les notes"
    >
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-raised px-3.5 py-2.5">
        <Search size={15} className="shrink-0 text-soft" aria-hidden />
        <input
          data-initial-focus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={index >= 0 ? `palette-${index}` : undefined}
          aria-label="Rechercher dans toutes les notes"
          className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-soft"
          placeholder="Chercher ou ouvrir une note"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((index + 1) % Math.max(1, rows.length));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((index - 1 + rows.length) % Math.max(1, rows.length));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(rows[index]);
            } else if (e.key === "Backspace" && e.metaKey && !query) {
              e.preventDefault();
              const id = rows[index]?.id;
              if (id) props.onDelete(id);
            }
          }}
        />
      </div>
      <div
        ref={list}
        id="palette-list"
        role="listbox"
        aria-label="Notes"
        className="p-1.5"
      >
        {rows.map((row, i) => (
          <div
            key={row.key}
            id={`palette-${i}`}
            data-index={i}
            role="option"
            tabIndex={-1}
            aria-selected={i === index}
            className={cn("gn-row group", row.nested && "pl-7!")}
            onPointerMove={() => setActive(i)}
            onClick={() => choose(row)}
            onKeyDown={() => undefined}
          >
            <div className="min-w-0 flex-1">
              {!row.nested && (
                <div className="flex items-center gap-2">
                  {!row.id && <Plus size={14} aria-hidden />}
                  <span className="truncate font-medium">
                    <Marked text={row.title} marks={row.titleMarks} />
                  </span>
                  {row.id === props.currentId && !text && (
                    <span className="text-[11px] text-accent">ouverte</span>
                  )}
                  {row.modified && (
                    <time className="ml-auto shrink-0 text-[11px] text-soft">
                      {formatDate(row.modified)}
                    </time>
                  )}
                </div>
              )}
              {row.text && (
                <p className="truncate text-[12px] text-soft">
                  <Marked text={row.text} marks={row.marks} />
                </p>
              )}
            </div>
            {row.id && !row.nested && (
              <button
                type="button"
                tabIndex={-1}
                className="gn-icon-button opacity-0 group-hover:opacity-100 group-aria-selected:opacity-100"
                aria-label={`Supprimer ${row.title}`}
                title="Supprimer (⌘⌫)"
                onClick={(e) => {
                  e.stopPropagation();
                  if (row.id) props.onDelete(row.id);
                }}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
        {text && hits.isSuccess && rows.length === 1 && (
          <p className="px-2.5 py-2 text-soft">
            Aucune note ne contient « {text} ».
          </p>
        )}
        {(docs.isError || hits.isError) && (
          <p role="alert" className="px-2.5 py-2 text-danger">
            Le dossier des notes est illisible. Vérifiez-le dans les réglages.
          </p>
        )}
      </div>
    </AppModal>
  );
}
