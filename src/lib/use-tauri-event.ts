import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";

export function useTauriEvent<T>(name: string, handler: (payload: T) => void) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    const stop = listen<T>(name, (event) => latest.current(event.payload));
    return () => {
      void stop.then((unlisten) => unlisten());
    };
  }, [name]);
}
