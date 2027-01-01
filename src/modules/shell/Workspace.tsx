import { api, type Prefs, type ShellState } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useTauriEvent } from "@/lib/use-tauri-event";
import { AppearancePopover } from "@/modules/appearance/AppearancePopover";
import { OpacitySlider } from "@/modules/appearance/OpacitySlider";
import { nextOpacity } from "@/modules/appearance/lib/themes";
import { useTheme } from "@/modules/appearance/lib/use-theme";
import { DocumentController } from "@/modules/documents/lib/controller";
import { WELCOME } from "@/modules/documents/lib/welcome";
import { Sidebar } from "@/modules/documents/Sidebar";
import { LinkModal } from "@/modules/editor/LinkModal";
import {
  type LinkTarget,
  linkAtSelection,
  linkMarkdown,
} from "@/modules/editor/lib/commands";
import { EDITOR_MODES, type EditorMode } from "@/modules/editor/lib/mode";
import { HistoryModal } from "@/modules/history/HistoryModal";
import { Palette } from "@/modules/palette/Palette";
import { FindBar } from "@/modules/search/FindBar";
import { formatShortcut, learnKeyLabel } from "@/modules/settings/lib/shortcut";
import { usePrefs } from "@/modules/settings/lib/use-prefs";
import { SettingsModal } from "@/modules/settings/SettingsModal";
import { Menu } from "@base-ui/react/menu";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Ellipsis, PanelLeft, SquarePen } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Toaster, toast } from "sonner";
import { PrivacySwitch, TrafficLights } from "./WindowControls";

const EXIT_MS = 130;
const ENTER_MS = 200;
/** Matches the overlay breakpoint of .gn-sidebar. */
const NARROW = "(max-width: 479px)";
const MODE_LABEL: Record<EditorMode, string> = {
  rich: "Riche",
  hybrid: "Hybride",
  source: "Source",
};
const STATUS_LABEL = {
  saved: "Enregistré",
  dirty: "Modifié",
  saving: "Enregistrement",
  error: "Non enregistré",
};

type Overlay = "palette" | "settings" | "history" | null;
type Phase = "closed" | "open" | "closing";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const fail = (error: unknown) => toast.error(String(error));

export default function Workspace() {
  const client = useQueryClient();
  const { prefs, update } = usePrefs();
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [finding, setFinding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [link, setLink] = useState<LinkTarget | null>(null);
  const [phase, setPhase] = useState<Phase>("closed");
  const [origin, setOrigin] = useState("50% 0");
  const phaseRef = useRef<Phase>("closed");
  const host = useRef<HTMLDivElement>(null);
  const findInput = useRef<HTMLInputElement>(null);

  const [controller] = useState(
    () =>
      new DocumentController({
        notify: (message) => toast(message),
        onDocsChanged: () =>
          void client.invalidateQueries({ queryKey: ["docs"] }),
        hooks: {
          onLink: () => {
            const view = controller.getView();
            if (view) setLink(linkAtSelection(view.state));
          },
          onOpenUrl: (url) => void api.openLink(url).catch(fail),
          onError: fail,
          copyOnSelect: () =>
            client.getQueryData<Prefs>(["prefs"])?.copyOnSelect ?? false,
          onCopied: () =>
            toast("Copié", {
              id: "copied",
              duration: 1000,
              className: "gn-toast gn-toast-pill",
            }),
        },
      }),
  );
  const { doc, status } = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  const { data: shell } = useQuery({
    queryKey: ["shell"],
    queryFn: api.shellState,
  });
  const ready = !!prefs;
  const notesDir = prefs?.notesDir;
  const mode = prefs?.editorMode;

  useTheme(prefs?.theme);

  useEffect(() => {
    if (!ready || !host.current) return;
    return controller.mount(host.current);
  }, [controller, ready]);

  useEffect(() => {
    if (!mode || notesDir === undefined) return;
    if (controller.configure(mode, notesDir)) {
      void controller.relocate().catch(fail);
    }
  }, [controller, mode, notesDir]);

  const { data: boot } = useQuery({
    queryKey: ["boot"],
    queryFn: async () => {
      const result = await api.boot();
      await controller.start(result.lastDoc, WELCOME).catch(fail);
      return result;
    },
    enabled: ready,
  });
  useEffect(() => {
    if (!boot) return;
    if (boot.recovered) {
      toast("Ghostnote s'était fermé brusquement. Votre dernière note est là.");
    }
    for (const error of boot.shortcutErrors) toast.error(error);
  }, [boot]);

  const focusEditor = () => controller.getView()?.focus();
  const move = (next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  useTauriEvent<ShellState>("shell:state", (next) =>
    client.setQueryData(["shell"], next),
  );
  useTauriEvent<[number, number]>("editor:show", ([x, y]) => {
    setOrigin(`${x}px ${y}px`);
    move("open");
    void controller.sync();
    focusEditor();
    void wait(ENTER_MS).then(() => {
      if (phaseRef.current !== "open") return;
      void api.editorSettled();
      // Becoming key, WebKit focuses the first control: give it to the text.
      if (!document.querySelector('[role="dialog"]')) focusEditor();
    });
  });
  useTauriEvent("editor:hide", () => {
    move("closing");
    void Promise.all([controller.settle(), wait(EXIT_MS)]).then(() => {
      if (phaseRef.current !== "closing") return;
      move("closed");
      setOverlay(null);
      void api.finishHide();
    });
  });
  useTauriEvent("editor:flush", () => void controller.flush());
  useTauriEvent("app:new", () => {
    setOverlay(null);
    void controller.create().then(focusEditor, fail);
  });
  useTauriEvent("app:settings", () => setOverlay("settings"));
  const updateReady = (version: string) =>
    toast(`Ghostnote ${version} est installé`, {
      id: "update",
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
      action: {
        label: "Redémarrer",
        onClick: () =>
          void controller.flush().then((saved) => {
            if (saved) void api.restart();
          }),
      },
    });
  useTauriEvent<string>("update:ready", updateReady);
  useTauriEvent("app:quit", () => {
    void controller.flush().finally(() => void api.quit());
  });

  const remove = useMutation({
    mutationFn: controller.remove,
    onSuccess: (gone) => {
      if (typeof gone?.content !== "string") return;
      toast(`« ${gone.title} » est dans la corbeille`, {
        action: {
          label: "Annuler",
          onClick: () =>
            void controller.create(gone.title, gone.content).catch(fail),
        },
      });
    },
    onError: fail,
  });

  const sidebar = prefs?.sidebar ?? false;
  const privacy = prefs?.privacy ?? false;
  const toggleSidebar = () => update({ sidebar: !sidebar });
  const togglePrivacy = () => {
    update({ privacy: !privacy });
    toast(
      privacy
        ? "Mode privé désactivé : Ghostnote apparaît dans les partages d'écran."
        : "Mode privé activé : Ghostnote est masqué des partages d'écran.",
      { id: "privacy" },
    );
  };
  const createNote = () => void controller.create().then(focusEditor, fail);
  const openDoc = (id: string) => {
    // On a narrow window the sidebar covers the text it just opened.
    if (matchMedia(NARROW).matches) update({ sidebar: false });
    void controller.open(id).then(focusEditor, fail);
  };

  const openFind = () => {
    setOverlay(null);
    setFinding(true);
    findInput.current?.select();
    findInput.current?.focus();
  };
  const closeFind = () => {
    setFinding(false);
    focusEditor();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      learnKeyLabel(e);
      if (!e.metaKey || e.ctrlKey) return;
      if (e.altKey) {
        // Option changes the character, so match the physical key.
        if (e.code !== "KeyS") return;
        e.preventDefault();
        toggleSidebar();
        return;
      }
      const key = e.key.toLowerCase();
      const actions: Record<string, () => void> = e.shiftKey
        ? {
            p: togglePrivacy,
            o: () => {
              const opacity = nextOpacity(prefs?.opacity ?? 1);
              update({ opacity });
              toast(`Opacité ${Math.round(opacity * 100)} %`, {
                id: "opacity",
              });
            },
            m: () => {
              const at = EDITOR_MODES.indexOf(mode ?? "hybrid");
              const next = EDITOR_MODES[(at + 1) % EDITOR_MODES.length];
              if (next) update({ editorMode: next });
            },
          }
        : {
            f: openFind,
            k: () => setOverlay((o) => (o === "palette" ? null : "palette")),
            n: () => {
              setOverlay(null);
              void controller.create().then(focusEditor, fail);
            },
            w: () => void api.collapse(),
            m: () => void api.collapse(),
            s: () => void controller.flush(),
            ",": () => setOverlay("settings"),
          };
      const action = actions[key];
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      action();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const words = useWordCount(controller, doc?.id, status);
  const clickThrough = shell?.clickThrough ?? false;

  return (
    <div
      id="frame"
      data-phase={phase}
      className="gn-frame"
      style={
        {
          "--origin": origin,
          "--opacity": prefs?.opacity ?? 1,
          "--text": `${prefs?.fontSize ?? 15}px`,
        } as React.CSSProperties
      }
    >
      <header data-tauri-drag-region className="gn-header">
        <div data-tauri-drag-region className="flex items-center gap-3">
          <TrafficLights />
          <button
            type="button"
            className="gn-icon-button"
            aria-pressed={sidebar}
            aria-label="Notes précédentes"
            title="Notes précédentes (⌥⌘S)"
            onClick={toggleSidebar}
          >
            <PanelLeft size={16} />
          </button>
        </div>
        {renaming && doc ? (
          <input
            // biome-ignore lint/a11y/noAutofocus: replaces the title just clicked
            autoFocus
            className="gn-field w-full min-w-0 text-center font-semibold"
            aria-label="Nom de la note"
            defaultValue={doc.title}
            onFocus={(e) => e.target.select()}
            onBlur={(e) => {
              setRenaming(false);
              void controller.rename(e.target.value).catch(fail);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") e.currentTarget.value = doc.title;
              if (e.key === "Enter" || e.key === "Escape") {
                e.preventDefault();
                e.currentTarget.blur();
                focusEditor();
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="gn-title"
            title="Renommer la note"
            disabled={!doc}
            onClick={() => setRenaming(true)}
          >
            {doc?.title ?? "Ghostnote"}
          </button>
        )}
        <div
          data-tauri-drag-region
          className="flex items-center justify-end gap-1.5"
        >
          <button
            type="button"
            className="gn-icon-button max-[340px]:hidden!"
            aria-label="Nouvelle note"
            title="Nouvelle note (⌘N)"
            onClick={createNote}
          >
            <SquarePen size={15} />
          </button>
          {prefs && <AppearancePopover prefs={prefs} update={update} />}
          <PrivacySwitch on={privacy} onToggle={togglePrivacy} />
          <Menu.Root>
            <Menu.Trigger
              className="gn-icon-button"
              aria-label="Actions de la note"
            >
              <Ellipsis size={16} />
            </Menu.Trigger>
            <Menu.Portal container={document.getElementById("frame")}>
              <Menu.Positioner className="z-50" sideOffset={4} align="end">
                <Menu.Popup className="gn-menu">
                  <Menu.Item onClick={createNote}>
                    Nouvelle note <kbd>⌘N</kbd>
                  </Menu.Item>
                  <Menu.Separator className="my-1 h-px bg-line" />
                  <Menu.Item disabled={!doc} onClick={() => setRenaming(true)}>
                    Renommer
                  </Menu.Item>
                  <Menu.Item
                    disabled={!doc}
                    onClick={() =>
                      doc && void controller.duplicate(doc.id).catch(fail)
                    }
                  >
                    Dupliquer
                  </Menu.Item>
                  <Menu.Item
                    disabled={!doc}
                    onClick={() => setOverlay("history")}
                  >
                    Versions précédentes
                  </Menu.Item>
                  <Menu.Item
                    disabled={!doc}
                    onClick={() =>
                      doc && void api.revealDoc(doc.id).catch(fail)
                    }
                  >
                    Afficher dans le Finder
                  </Menu.Item>
                  <Menu.Separator className="my-1 h-px bg-line" />
                  <Menu.CheckboxItem
                    checked={prefs?.autoClose ?? false}
                    onCheckedChange={(autoClose) => update({ autoClose })}
                  >
                    Fermer quand je change de fenêtre
                    <Menu.CheckboxItemIndicator>
                      <Check size={14} />
                    </Menu.CheckboxItemIndicator>
                  </Menu.CheckboxItem>
                  <Menu.Item onClick={openFind}>
                    Chercher dans la note <kbd>⌘F</kbd>
                  </Menu.Item>
                  <Menu.Item onClick={() => setOverlay("settings")}>
                    Réglages <kbd>⌘,</kbd>
                  </Menu.Item>
                  <Menu.Separator className="my-1 h-px bg-line" />
                  <Menu.Item
                    className="text-danger"
                    disabled={!doc}
                    onClick={() => doc && remove.mutate(doc.id)}
                  >
                    Mettre à la corbeille
                  </Menu.Item>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </header>

      {clickThrough && prefs && (
        <p
          role="status"
          className="bg-accent px-4 py-1 text-[12px] text-on-accent"
        >
          Les clics traversent la fenêtre.{" "}
          {formatShortcut(prefs.shortcuts.clickThrough)} pour reprendre la main.
        </p>
      )}
      {finding && (
        <FindBar
          key={`find:${doc?.id}`}
          controller={controller}
          inputRef={findInput}
          revision={`${doc?.id}:${status}`}
          onClose={closeFind}
        />
      )}

      <div className="relative flex min-h-0 flex-1">
        {sidebar && (
          <Sidebar
            currentId={doc?.id}
            onOpenDoc={openDoc}
            onDelete={(id) => remove.mutate(id)}
            onSearch={() => setOverlay("palette")}
          />
        )}
        <main ref={host} className="gn-editor min-w-0 flex-1" />
      </div>

      <footer className="[@media(max-height:180px)]:hidden! flex h-9 shrink-0 items-center gap-3 border-t border-line px-3 text-[11.5px] text-soft">
        {prefs && (
          <OpacitySlider
            value={prefs.opacity}
            onChange={(opacity) => update({ opacity })}
          />
        )}
        <div
          role="radiogroup"
          aria-label="Mode d'édition"
          className="gn-segment"
        >
          {EDITOR_MODES.map((value) => (
            // biome-ignore lint/a11y/useSemanticElements: segmented control
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              title={`${MODE_LABEL[value]} (⇧⌘M pour changer)`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => update({ editorMode: value })}
            >
              {MODE_LABEL[value]}
            </button>
          ))}
        </div>
        <span className="ml-auto whitespace-nowrap tabular-nums max-[340px]:hidden">
          {words} {words > 1 ? "mots" : "mot"}
        </span>
        <span
          role="status"
          className={cn(
            "gn-status whitespace-nowrap max-[340px]:ml-auto",
            status === "error" && "text-danger",
          )}
          data-status={status}
        >
          <span className={cn(status !== "error" && "max-[560px]:sr-only")}>
            {STATUS_LABEL[status]}
          </span>
        </span>
      </footer>

      <Palette
        open={overlay === "palette"}
        onOpenChange={(open) => setOverlay(open ? "palette" : null)}
        currentId={doc?.id}
        onOpenDoc={(id, range) =>
          void controller.open(id, range).then(focusEditor, fail)
        }
        onCreate={(title) =>
          void controller.create(title).then(focusEditor, fail)
        }
        onDelete={(id) => remove.mutate(id)}
      />
      <SettingsModal
        open={overlay === "settings"}
        onOpenChange={(open) => setOverlay(open ? "settings" : null)}
        clickThrough={clickThrough}
        beforeRelocate={controller.flush}
        onUpdateReady={updateReady}
      />
      {doc && (
        <HistoryModal
          key={`history:${doc.id}`}
          docId={doc.id}
          open={overlay === "history"}
          onOpenChange={(open) => setOverlay(open ? "history" : null)}
          onRestore={(content) =>
            controller.replace(content.replace(/\r\n/g, "\n"))
          }
        />
      )}
      {link && (
        <LinkModal
          target={link}
          onClose={() => {
            setLink(null);
            focusEditor();
          }}
          onSubmit={(text, url) => {
            const insert = url ? linkMarkdown(text, url) : text;
            controller.getView()?.dispatch({
              changes: { from: link.from, to: link.to, insert },
              selection: { anchor: link.from + insert.length },
              userEvent: "input",
            });
            setLink(null);
            focusEditor();
          }}
        />
      )}
      <Toaster
        position="bottom-center"
        offset={40}
        mobileOffset={{ bottom: 40, left: 12, right: 12 }}
        toastOptions={{ className: "gn-toast" }}
      />
    </div>
  );
}

function useWordCount(
  controller: DocumentController,
  id: string | undefined,
  status: string,
) {
  const [words, setWords] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: recount on save
  useEffect(() => {
    const text = controller.getView()?.state.doc.toString() ?? "";
    setWords(text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0);
  }, [controller, id, status]);
  return words;
}
