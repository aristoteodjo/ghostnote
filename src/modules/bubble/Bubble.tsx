import { api, type ShellState } from "@/lib/api";
import { useTauriEvent } from "@/lib/use-tauri-event";
import { useTheme } from "@/modules/appearance/lib/use-theme";
import { usePrefs } from "@/modules/settings/lib/use-prefs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useRef } from "react";
import { BubbleFace } from "./BubbleFace";

const DRAG_THRESHOLD = 4;

export function Bubble() {
  const client = useQueryClient();
  const { data: shell } = useQuery({
    queryKey: ["shell"],
    queryFn: api.shellState,
  });
  useTauriEvent<ShellState>("shell:state", (next) =>
    client.setQueryData(["shell"], next),
  );
  const { prefs } = usePrefs();
  useTheme(prefs?.theme);
  const press = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const open = shell?.view === "editor";

  return (
    <main className="grid h-screen place-items-center">
      <button
        type="button"
        className="gn-bubble"
        data-open={open}
        aria-expanded={open}
        aria-label={open ? "Réduire l'éditeur" : "Ouvrir l'éditeur"}
        onPointerDown={(e) => {
          dragged.current = false;
          if (e.button === 0) press.current = { x: e.screenX, y: e.screenY };
        }}
        onPointerMove={(e) => {
          const from = press.current;
          if (!from) return;
          const moved = Math.hypot(e.screenX - from.x, e.screenY - from.y);
          if (moved < DRAG_THRESHOLD) return;
          press.current = null;
          dragged.current = true;
          void getCurrentWindow().startDragging();
        }}
        onPointerUp={() => {
          press.current = null;
        }}
        onClick={() => {
          if (!dragged.current) void api.toggle();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          press.current = null;
          void api.bubbleMenu();
        }}
      >
        {prefs && (
          <BubbleFace
            icon={prefs.bubbleIcon}
            image={prefs.bubbleImage}
            awake={open}
          />
        )}
      </button>
    </main>
  );
}
