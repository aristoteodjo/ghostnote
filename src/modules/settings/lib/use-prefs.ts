import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, type Prefs } from "@/lib/api";
import { useTauriEvent } from "@/lib/use-tauri-event";

const KEY = ["prefs"];

export function usePrefs() {
  const client = useQueryClient();
  const { data: prefs } = useQuery({ queryKey: KEY, queryFn: api.getPrefs });
  useTauriEvent<Prefs>("prefs:changed", (next) => {
    client.setQueryData(KEY, next);
  });

  const { mutate } = useMutation({
    // One at a time, so a slider cannot land on an older value.
    scope: { id: "prefs" },
    mutationFn: api.setPrefs,
    onError: (error) => {
      toast.error(String(error));
      void client.invalidateQueries({ queryKey: KEY });
    },
  });

  const update = (patch: Partial<Prefs>) => {
    const current = client.getQueryData<Prefs>(KEY);
    if (!current) return;
    const next = { ...current, ...patch };
    client.setQueryData(KEY, next);
    mutate(next);
  };
  return { prefs, update };
}
