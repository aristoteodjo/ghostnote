import { Toggle } from "@/components/shared/toggle";
import { api, type Prefs } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useTauriEvent } from "@/lib/use-tauri-event";
import { ThemePicker } from "@/modules/appearance/ThemePicker";
import { useTheme } from "@/modules/appearance/lib/use-theme";
import { BubbleFace } from "@/modules/bubble/BubbleFace";
import { BubbleIconPicker } from "@/modules/bubble/BubbleIconPicker";
import { formatShortcut } from "@/modules/settings/lib/shortcut";
import { usePrefs } from "@/modules/settings/lib/use-prefs";
import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import { Toaster, toast } from "sonner";

type StepProps = { prefs: Prefs; update: (patch: Partial<Prefs>) => void };
type Step = {
  title: string;
  text: string;
  body?: (props: StepProps) => ReactNode;
  next: string;
};

const STEPS: Step[] = [
  {
    title: "Vos notes vous suivent partout.",
    text: "Une bulle, un éditeur, et rien d'autre à gérer.",
    next: "Commencer",
  },
  {
    title: "Choisissez votre ambiance",
    text: "Vous pourrez en changer quand vous voudrez.",
    body: (props) => <ThemePicker {...props} />,
    next: "Continuer",
  },
  {
    title: "Votre bulle, votre image",
    text: "Elle reste à l'écran. Un clic ouvre vos notes, un glisser la déplace.",
    body: BubbleStep,
    next: "Continuer",
  },
  {
    title: "Un raccourci, depuis n'importe où",
    text: "Essayez-le maintenant : il affiche ou range l'éditeur.",
    body: ShortcutStep,
    next: "Continuer",
  },
  {
    title: "Réglez l'essentiel",
    text: "Tout se retrouve dans les réglages (⌘,).",
    body: OptionsStep,
    next: "Continuer",
  },
  {
    title: "Tout est prêt.",
    text: "Une note de bienvenue vous attend.",
    next: "Ouvrir Ghostnote",
  },
];

export default function Onboarding() {
  const { prefs, update } = usePrefs();
  useTheme(prefs?.theme);
  const [at, setAt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const last = STEPS.length - 1;
  const step = STEPS[at];
  const Body = step?.body;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLeaving(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!prefs || !step) return null;
  return (
    <main className="ob-screen" data-leaving={leaving}>
      <section
        className="ob-stage"
        data-theme="light"
        aria-label="Bienvenue dans Ghostnote"
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && leaving) {
            void api.finishOnboarding();
          }
        }}
      >
        <div className="ob-sky" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className="ob-halo" data-on={!!Body} aria-hidden="true" />

        <div
          key={at}
          className={cn("ob-step", Body ? "ob-form" : "ob-cover")}
          data-first={at === 0}
        >
          {!Body && (
            <div className="ob-mark">
              <BubbleFace
                icon={prefs.bubbleIcon}
                image={prefs.bubbleImage}
                awake
              />
            </div>
          )}
          <h1 aria-label={step.title}>
            {step.title.split(" ").map((word, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed words
                key={i}
                aria-hidden="true"
                style={{ "--i": i } as React.CSSProperties}
              >
                {word}{" "}
              </span>
            ))}
          </h1>
          <p className="ob-text">{step.text}</p>
          {Body && (
            <div className="ob-body">
              <Body prefs={prefs} update={update} />
            </div>
          )}
          <button
            // biome-ignore lint/a11y/noAutofocus: Enter moves through the tour
            autoFocus
            type="button"
            className="ob-next"
            onClick={() => (at === last ? setLeaving(true) : setAt(at + 1))}
          >
            {step.next}
          </button>
        </div>

        <footer className="ob-footer" data-light={!Body}>
          <button
            type="button"
            className={cn(at === 0 && "invisible")}
            onClick={() => setAt(at - 1)}
          >
            Retour
          </button>
          <p className="ob-dots">
            <span className="sr-only">
              Étape {at + 1} sur {STEPS.length}
            </span>
            {STEPS.map((s, i) => (
              <i key={s.title} data-on={i === at} />
            ))}
          </p>
          <button
            type="button"
            className={cn(at === last && "invisible")}
            onClick={() => setLeaving(true)}
          >
            Passer
          </button>
        </footer>
      </section>
      <Toaster toastOptions={{ className: "gn-toast" }} />
    </main>
  );
}

function BubbleStep({ prefs, update }: StepProps) {
  return (
    <>
      <div className="mx-auto mb-4 size-20 drop-shadow-lg">
        <BubbleFace
          icon={prefs.bubbleIcon}
          image={prefs.bubbleImage}
          awake={false}
        />
      </div>
      <BubbleIconPicker prefs={prefs} update={update} />
    </>
  );
}

const HELD = { "⌃": "ctrlKey", "⌥": "altKey", "⇧": "shiftKey", "⌘": "metaKey" };

function ShortcutStep({ prefs }: StepProps) {
  const [held, setHeld] = useState<Partial<KeyboardEvent>>({});
  const [presses, setPresses] = useState(0);
  useTauriEvent("onboarding:toggle", () => setPresses((n) => n + 1));
  useEffect(() => {
    // The letter never gets here: macOS hands the whole shortcut to the app.
    const onKey = (e: KeyboardEvent) =>
      setHeld({
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        metaKey: e.metaKey,
      });
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, []);

  const keys = [...formatShortcut(prefs.shortcuts.toggle)];
  const open = presses % 2 === 1;
  return (
    <>
      <div className="ob-demo" data-open={open} aria-hidden="true">
        <span className="ob-demo-window">
          <i />
          <i />
          <i />
        </span>
        <span className="ob-demo-bubble">
          <BubbleFace
            icon={prefs.bubbleIcon}
            image={prefs.bubbleImage}
            awake={open}
          />
        </span>
      </div>
      <p className="ob-keys">
        {keys.map((key) => (
          <kbd
            key={key}
            data-on={
              presses > 0 ||
              !!held[HELD[key as keyof typeof HELD] as keyof KeyboardEvent]
            }
          >
            {key}
          </kbd>
        ))}
      </p>
      <p role="status" className="h-5 text-center text-soft">
        {presses > 0 && "C'est ça. Il marche dans toutes vos apps."}
      </p>
    </>
  );
}

function OptionsStep({ prefs, update }: StepProps) {
  const login = useMutation({
    mutationFn: api.setLaunchAtLogin,
    onError: (e) => toast.error(String(e)),
  });
  return (
    <>
      <Toggle
        label="Mode privé"
        hint="Demande à macOS de masquer Ghostnote des partages d'écran. Certaines apps l'ignorent."
        checked={prefs.privacy}
        onChange={(privacy) => update({ privacy })}
      />
      <Toggle
        label="Copier en sélectionnant"
        hint="Le texte sélectionné à la souris est copié aussitôt."
        checked={prefs.copyOnSelect}
        onChange={(copyOnSelect) => update({ copyOnSelect })}
      />
      <Toggle
        label="Fermer quand je change de fenêtre"
        hint="Sinon, l'éditeur reste ouvert pendant que vous travaillez."
        checked={prefs.autoClose}
        onChange={(autoClose) => update({ autoClose })}
      />
      <Toggle
        label="Ouvrir au démarrage du Mac"
        checked={login.data === true}
        disabled={login.isPending}
        onChange={(on) => login.mutate(on)}
      />
    </>
  );
}
