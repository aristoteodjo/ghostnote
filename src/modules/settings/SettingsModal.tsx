import { Slider } from "@base-ui/react/slider";
import { Switch } from "@base-ui/react/switch";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { AppModal } from "@/components/shared/app-modal";
import {
  api,
  type Boot,
  type Shortcuts,
  type Theme,
  type VisibilityMode,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatShortcut, shortcutFromEvent } from "./lib/shortcut";
import { usePrefs } from "./lib/use-prefs";

const MODES: { value: VisibilityMode; title: string; text: string }[] = [
  {
    value: "bubble",
    title: "Bulle flottante",
    text: "L'éditeur se range dans la bulle quand vous changez d'app.",
  },
  {
    value: "always",
    title: "Toujours visible",
    text: "L'éditeur reste ouvert pendant que vous travaillez ailleurs.",
  },
  {
    value: "autoHide",
    title: "Masquage automatique",
    text: "Tout disparaît quand vous changez d'app. Le raccourci le ramène.",
  },
];
const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "Système" },
  { value: "light", label: "Clair" },
  { value: "dark", label: "Sombre" },
];
const KEYS: { name: keyof Shortcuts; label: string }[] = [
  { name: "toggle", label: "Afficher ou ranger" },
  { name: "newNote", label: "Nouvelle note" },
  { name: "clickThrough", label: "Laisser passer les clics" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line px-4 py-3 first:border-0">
      <h2 className="mb-1.5 text-[12px] font-semibold text-soft">{title}</h2>
      {children}
    </section>
  );
}

function Toggle(props: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the switch is the control
    <label className="flex items-center justify-between gap-4 py-1.5">
      <span>
        {props.label}
        {props.hint && (
          <span className="block text-[12px] text-soft">{props.hint}</span>
        )}
      </span>
      <Switch.Root
        className="gn-switch"
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={props.onChange}
      >
        <Switch.Thumb className="gn-switch-thumb" />
      </Switch.Root>
    </label>
  );
}

function Range(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (n: number) => string;
  onChange: (n: number) => void;
}) {
  return (
    <Slider.Root
      className="grid grid-cols-[1fr_9rem_3.5rem] max-[420px]:grid-cols-[1fr_auto] items-center gap-3 py-1.5"
      value={props.value}
      min={props.min}
      max={props.max}
      step={props.step}
      onValueChange={(v) => props.onChange(Array.isArray(v) ? v[0] : v)}
    >
      <Slider.Label>{props.label}</Slider.Label>
      <Slider.Control className="max-[420px]:order-last max-[420px]:col-span-2 flex h-5 items-center">
        <Slider.Track className="h-1 w-full rounded-full bg-line">
          <Slider.Indicator className="rounded-full bg-accent" />
          <Slider.Thumb className="gn-thumb" />
        </Slider.Track>
      </Slider.Control>
      <span className="text-right text-soft tabular-nums">
        {props.format(props.value)}
      </span>
    </Slider.Root>
  );
}

function ShortcutField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span>{props.label}</span>
      <button
        type="button"
        className={cn("gn-button min-w-24", recording && "gn-recording")}
        aria-label={`${props.label} : ${formatShortcut(props.value)}. Cliquer pour changer`}
        onClick={() => setRecording(true)}
        onBlur={() => setRecording(false)}
        onKeyDown={(e) => {
          if (!recording) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Escape") return setRecording(false);
          if (e.key === "Backspace") {
            props.onChange("");
            return setRecording(false);
          }
          const next = shortcutFromEvent(e.nativeEvent);
          if (!next) return;
          props.onChange(next);
          setRecording(false);
        }}
      >
        {recording ? "Tapez…" : formatShortcut(props.value)}
      </button>
    </div>
  );
}

export function SettingsModal(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clickThrough: boolean;
  beforeRelocate: () => Promise<boolean>;
}) {
  const client = useQueryClient();
  const { prefs, update } = usePrefs();
  const boot = client.getQueryData<Boot>(["boot"]);
  const login = useMutation({
    mutationFn: api.setLaunchAtLogin,
    onSuccess: (on) => {
      if (typeof on !== "boolean") return;
      client.setQueryData<Boot>(
        ["boot"],
        (b) => b && { ...b, launchAtLogin: on },
      );
    },
    onError: (e) => toast.error(String(e)),
  });
  const folder = useMutation({
    mutationFn: async () => {
      if (!(await props.beforeRelocate())) {
        throw new Error(
          "Enregistrez la note ouverte avant de changer de dossier",
        );
      }
      return api.pickNotesDir();
    },
    onSuccess: (path) => {
      if (typeof path === "string" && path) update({ notesDir: path });
    },
    onError: (e) => toast.error(String(e)),
  });
  if (!prefs) return null;

  return (
    <AppModal
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Réglages"
    >
      <Section title="Présence à l'écran">
        <div
          role="radiogroup"
          aria-label="Présence à l'écran"
          className="mb-2 grid gap-1"
        >
          {MODES.map((mode) => (
            <label key={mode.value} className="gn-choice">
              <input
                type="radio"
                name="mode"
                checked={prefs.mode === mode.value}
                onChange={() => update({ mode: mode.value })}
              />
              <span>
                {mode.title}
                <span className="block text-[12px] text-soft">{mode.text}</span>
              </span>
            </label>
          ))}
        </div>
        <Toggle
          label="Au-dessus des autres fenêtres"
          checked={prefs.alwaysOnTop}
          onChange={(alwaysOnTop) => update({ alwaysOnTop })}
        />
        <Toggle
          label="Mode privé"
          hint="Demande à macOS d'exclure Ghostnote des captures. Certaines apps récentes l'ignorent : vérifiez avant une présentation."
          checked={prefs.privacy}
          onChange={(privacy) => update({ privacy })}
        />
        <Toggle
          label="Laisser passer les clics"
          hint={`L'éditeur reste visible mais ne réagit plus. ${formatShortcut(prefs.shortcuts.clickThrough)} pour en sortir.`}
          checked={props.clickThrough}
          onChange={(on) => void api.setClickThrough(on)}
        />
        <Toggle
          label="Ouvrir au démarrage du Mac"
          checked={boot?.launchAtLogin ?? false}
          disabled={login.isPending}
          onChange={(on) => login.mutate(on)}
        />
      </Section>

      <Section title="Apparence">
        <div className="flex items-center justify-between py-1.5">
          <span>Thème</span>
          <div role="radiogroup" aria-label="Thème" className="gn-segment">
            {THEMES.map((theme) => (
              // biome-ignore lint/a11y/useSemanticElements: segmented control
              <button
                key={theme.value}
                type="button"
                role="radio"
                aria-checked={prefs.theme === theme.value}
                onClick={() => update({ theme: theme.value })}
              >
                {theme.label}
              </button>
            ))}
          </div>
        </div>
        <Range
          label="Opacité du fond"
          value={prefs.opacity}
          min={0.3}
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
        <Range
          label="Largeur minimale"
          value={prefs.minWidth}
          min={200}
          max={900}
          step={20}
          format={(n) => `${n} pt`}
          onChange={(minWidth) => update({ minWidth })}
        />
        <Range
          label="Hauteur minimale"
          value={prefs.minHeight}
          min={120}
          max={900}
          step={20}
          format={(n) => `${n} pt`}
          onChange={(minHeight) => update({ minHeight })}
        />
      </Section>

      <Section title="Raccourcis globaux">
        {KEYS.map(({ name, label }) => (
          <ShortcutField
            key={name}
            label={label}
            value={prefs.shortcuts[name]}
            onChange={(value) =>
              update({ shortcuts: { ...prefs.shortcuts, [name]: value } })
            }
          />
        ))}
      </Section>

      <Section title="Fichiers">
        <div className="flex items-center justify-between gap-4 py-1.5">
          <span className="min-w-0">
            Dossier des notes
            <span
              className="block truncate text-[12px] text-soft"
              title={prefs.notesDir}
            >
              {prefs.notesDir}
            </span>
          </span>
          <button
            type="button"
            className="gn-button"
            disabled={folder.isPending}
            onClick={() => folder.mutate()}
          >
            Changer…
          </button>
        </div>
      </Section>
    </AppModal>
  );
}
