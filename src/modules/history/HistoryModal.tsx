import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AppModal } from "@/components/shared/app-modal";
import { api } from "@/lib/api";
import { formatFull } from "@/lib/format";

export function HistoryModal(props: {
  docId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestore: (content: string) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const versions = useQuery({
    queryKey: ["history", props.docId],
    queryFn: () => api.listSnapshots(props.docId),
    enabled: props.open,
    staleTime: 0,
  });
  const at = picked ?? versions.data?.[0]?.at ?? null;
  const content = useQuery({
    queryKey: ["history", props.docId, at],
    queryFn: () => api.readSnapshot(props.docId, at ?? 0),
    enabled: props.open && at !== null,
  });

  return (
    <AppModal
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Versions précédentes"
      description="Une version est gardée toutes les 5 minutes d'écriture."
      footer={
        <button
          type="button"
          className="gn-button gn-primary"
          disabled={typeof content.data !== "string"}
          onClick={() => {
            if (typeof content.data !== "string") return;
            props.onRestore(content.data);
            props.onOpenChange(false);
          }}
        >
          Restaurer cette version
        </button>
      }
    >
      {versions.data?.length ? (
        <div className="grid gap-2 px-4 pb-4">
          <div
            role="listbox"
            aria-label="Versions"
            className="max-h-40 overflow-y-auto"
          >
            {versions.data.map((v) => (
              <button
                key={v.at}
                type="button"
                role="option"
                aria-selected={v.at === at}
                className="gn-row w-full text-left"
                onClick={() => setPicked(v.at)}
              >
                <span className="shrink-0">{formatFull(v.at)}</span>
                <span className="truncate text-[12px] text-soft">
                  {v.preview}
                </span>
              </button>
            ))}
          </div>
          <pre className="max-h-64 overflow-auto rounded-lg bg-sunken p-3 font-mono text-[12px] whitespace-pre-wrap">
            {content.data}
          </pre>
        </div>
      ) : (
        <p className="px-4 pb-5 text-soft">
          {versions.isError
            ? "L'historique est illisible."
            : "Pas encore de version. La première arrivera pendant que vous écrivez."}
        </p>
      )}
    </AppModal>
  );
}
