import { useLayoutEffect } from "react";
import { resolveTheme } from "./themes";

export function useTheme(theme: string | undefined) {
  useLayoutEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const { value, dark } = resolveTheme(theme, media.matches);
      const root = document.documentElement;
      root.dataset.theme = value;
      root.classList.toggle("dark", dark);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
}
