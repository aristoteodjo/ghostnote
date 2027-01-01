import { Range } from "@/components/shared/range";
import type { Prefs } from "@/lib/api";
import { cn } from "@/lib/cn";
import { THEMES } from "./lib/themes";

export function AppearanceControls(props: {
  prefs: Prefs;
  update: (patch: Partial<Prefs>) => void;
}) {
  const { prefs, update } = props;
  const system = prefs.theme === "system";
  return (
    <>
      <label className="flex items-center gap-2 py-1.5">
        <input
          type="checkbox"
          className="accent-accent"
          checked={system}
          onChange={() => {
            const dark = document.documentElement.classList.contains("dark");
            update({ theme: system ? (dark ? "dark" : "light") : "system" });
          }}
        />
        Suivre le thème du Mac
      </label>
      <div
        role="radiogroup"
        aria-label="Thème"
        className={cn(
          "grid grid-cols-4 gap-1 pb-1.5 max-[300px]:grid-cols-2",
          system && "opacity-60",
        )}
      >
        {THEMES.map((theme) => (
          // biome-ignore lint/a11y/useSemanticElements: swatch group
          <button
            key={theme.value}
            type="button"
            role="radio"
            aria-checked={prefs.theme === theme.value}
            className="gn-theme"
            onClick={() => update({ theme: theme.value })}
          >
            <span className="gn-ring">
              <span className="gn-swatch" data-theme={theme.value} />
            </span>
            {theme.label}
          </button>
        ))}
      </div>
      <Range
        label="Opacité du fond"
        value={prefs.opacity}
        min={0.2}
        max={1}
        step={0.05}
        format={(n) => `${Math.round(n * 100)} %`}
        onChange={(opacity) => update({ opacity })}
      />
      <Range
        label="Taille du texte"
        value={prefs.fontSize}
        min={12}
        max={24}
        step={1}
        format={(n) => `${n} pt`}
        onChange={(fontSize) => update({ fontSize })}
      />
    </>
  );
}
