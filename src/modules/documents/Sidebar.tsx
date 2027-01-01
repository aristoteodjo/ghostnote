import { useQuery } from "@tanstack/react-query";
import { Search, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";

export function Sidebar(props: {
  currentId?: string;
  onOpenDoc: (id: string) => void;
  onDelete: (id: string) => void;
  onSearch: () => void;
}) {
  const docs = useQuery({
    queryKey: ["docs", "list"],
    queryFn: api.listDocs,
    staleTime: 0,
  });

  return (
    <nav aria-label="Notes précédentes" className="gn-sidebar">
      <button type="button" className="gn-side-search" onClick={props.onSearch}>
        <Search size={13} aria-hidden />
        <span className="truncate">Rechercher</span>
        <kbd className="ml-auto font-sans">⌘K</kbd>
      </button>
      <ul className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {docs.data?.map((doc) => (
          <li key={doc.id} className="group relative">
            <button
              type="button"
              className="gn-note"
              aria-current={doc.id === props.currentId ? "page" : undefined}
              onClick={() => props.onOpenDoc(doc.id)}
            >
              <span className="block truncate font-medium">{doc.title}</span>
              <span className="block truncate text-[11.5px] text-soft">
                {formatDate(doc.modified)}
                {doc.excerpt && ` · ${doc.excerpt}`}
              </span>
            </button>
            <button
              type="button"
              className="gn-icon-button gn-note-delete"
              aria-label={`Supprimer ${doc.title}`}
              title="Mettre à la corbeille"
              onClick={() => props.onDelete(doc.id)}
            >
              <Trash2 size={13} />
            </button>
          </li>
        ))}
      </ul>
      {docs.isError && (
        <p role="alert" className="px-3 pb-3 text-danger">
          Dossier des notes illisible.
        </p>
      )}
    </nav>
  );
}
