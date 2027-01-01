import { Range } from "@/components/shared/range";
import type { Prefs } from "@/lib/api";
import { ThemePicker } from "./ThemePicker";

export function AppearanceControls(props: {
  prefs: Prefs;
  update: (patch: Partial<Prefs>) => void;
}) {
  const { prefs, update } = props;
  return (
    <>
      <ThemePicker prefs={prefs} update={update} />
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
