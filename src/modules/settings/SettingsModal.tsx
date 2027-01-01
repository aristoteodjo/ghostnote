import { AppModal } from "@/components/shared/app-modal";
import { Range } from "@/components/shared/range";
import { Toggle } from "@/components/shared/toggle";
import { api, type Boot, type Shortcuts, type VisibilityMode } from "@/lib/api";
import { cn } from "@/lib/cn";
import { AppearanceControls } from "@/modules/appearance/AppearanceControls";
import { BubbleIconPicker } from "@/modules/bubble/BubbleIconPicker";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { formatShortcut, shortcutFromEvent } from "./lib/shortcut";
import { usePrefs } from "./lib/use-prefs";

const MODES: { value: VisibilityMode; title: string; text: string }[] = [
  {
    value: "bubble",
    title: "Garder la bulle",
    text: "La bulle reste à l'écran pour rouvrir l'éditeur.",
  },
  {
    value: "autoHide",
    title: "Tout masquer",
    text: "Rien ne reste à l'écran. Le raccourci global ramène l'éditeur.",
  },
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
  onUpdateReady: (version: string) => void;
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
  const updates = useMutation({
    mutationFn: api.checkUpdate,
    onSuccess: (version) => {
      if (typeof version === "string") props.onUpdateReady(version);
      else toast("Ghostnote est à jour");
    },
    onError: () => toast.error("Vérification impossible. Êtes-vous en ligne ?"),
  });
  if (!prefs) return null;

  return (
    <AppModal
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Réglages"
    >
      <Section title="Présence à l'écran">
        <Toggle
          label="Fermer quand je change de fenêtre"
          hint="Désactivé, l'éditeur reste ouvert pendant que vous travaillez ailleurs."
          checked={prefs.autoClose}
          onChange={(autoClose) => update({ autoClose })}
        />
        <p id="close-mode" className="pt-1.5">
          Une fois l'éditeur fermé
        </p>
        <div
          role="radiogroup"
          aria-labelledby="close-mode"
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
        <BubbleIconPicker prefs={prefs} update={update} />
        <AppearanceControls prefs={prefs} update={update} />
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

      <Section title="Édition">
        <Toggle
          label="Copier en sélectionnant"
          hint="Le texte sélectionné à la souris est copié dès que vous relâchez. Une sélection au clavier ne remplace pas le presse-papiers."
          checked={prefs.copyOnSelect}
          onChange={(copyOnSelect) => update({ copyOnSelect })}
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

      <Section title="Mises à jour">
        <Toggle
          label="Mettre à jour automatiquement"
          hint="La nouvelle version se télécharge en arrière-plan et s'ouvre au prochain démarrage."
          checked={prefs.autoUpdate}
          onChange={(autoUpdate) => update({ autoUpdate })}
        />
        <div className="flex items-center justify-between gap-4 py-1.5">
          <span>Version {boot?.version}</span>
          <button
            type="button"
            className="gn-button"
            disabled={updates.isPending}
            onClick={() => updates.mutate()}
          >
            {updates.isPending ? "Vérification…" : "Vérifier"}
          </button>
        </div>
      </Section>

      <Section title="Découverte">
        <div className="flex items-center justify-between gap-4 py-1.5">
          <span>Présentation de Ghostnote</span>
          <button
            type="button"
            className="gn-button"
            onClick={() => {
              props.onOpenChange(false);
              void api.startOnboarding();
            }}
          >
            Revoir
          </button>
        </div>
      </Section>
    </AppModal>
  );
}
