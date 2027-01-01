import { useEffect, useState } from "react";
import hero from "@/assets/app-hero.webp";
import icon from "@/assets/icon.png";

/** The bubble of the page behaves like the one of the app. */
export function Demo() {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || !e.metaKey || e.code !== "KeyG") return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="stage demo" data-open={open}>
      <img
        className="demo-window"
        src={hero}
        width={1440}
        height={1120}
        fetchPriority="high"
        aria-hidden={!open}
        alt="L'éditeur de Ghostnote : la liste des notes à gauche, une note mise en forme à droite."
      />
      <button
        type="button"
        className="demo-bubble"
        aria-pressed={open}
        aria-label={open ? "Ranger l'éditeur" : "Ouvrir l'éditeur"}
        onClick={() => setOpen(!open)}
      >
        <img src={icon} alt="" width={64} height={64} />
      </button>
      <p className="demo-hint" aria-hidden="true">
        {open
          ? "Cliquez sur la bulle pour ranger"
          : "Cliquez encore pour rouvrir"}
      </p>
    </div>
  );
}
