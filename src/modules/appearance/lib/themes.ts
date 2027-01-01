import type { Theme } from "@/lib/api";

/** Colors live in styles/themes.css under the same names. */
export const THEMES: { value: Theme; label: string; dark: boolean }[] = [
  { value: "light", label: "Clair", dark: false },
  { value: "sand", label: "Sable", dark: false },
  { value: "mint", label: "Menthe", dark: false },
  { value: "rose", label: "Rose", dark: false },
  { value: "dark", label: "Sombre", dark: true },
  { value: "graphite", label: "Graphite", dark: true },
  { value: "dusk", label: "Crépuscule", dark: true },
  { value: "forest", label: "Forêt", dark: true },
];

export const OPACITY_STEPS = [1, 0.85, 0.7, 0.5];

export function resolveTheme(theme: string | undefined, systemDark: boolean) {
  return (
    THEMES.find((t) => t.value === theme) ?? {
      value: systemDark ? "dark" : "light",
      dark: systemDark,
    }
  );
}

/** Next preset below the current opacity, back to opaque after the last. */
export const nextOpacity = (current: number) =>
  OPACITY_STEPS.find((step) => step < current - 0.01) ?? 1;
