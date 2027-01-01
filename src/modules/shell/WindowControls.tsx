import { api } from "@/lib/api";
import { Switch } from "@base-ui/react/switch";
import { Maximize2, Minus, X } from "lucide-react";
import { useEffect, useState } from "react";

/** Window buttons in the macOS order, for a panel that has no native ones. */
export function TrafficLights() {
  const [active, setActive] = useState(() => document.hasFocus());
  useEffect(() => {
    const on = () => setActive(true);
    const off = () => setActive(false);
    window.addEventListener("focus", on);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("focus", on);
      window.removeEventListener("blur", off);
    };
  }, []);
  return (
    <div className="gn-lights" data-active={active}>
      <button
        type="button"
        tabIndex={-1}
        data-light="close"
        aria-label="Masquer"
        title="Tout masquer, le raccourci global rouvre"
        onClick={() => void api.hide()}
      >
        <X size={9} strokeWidth={3.5} />
      </button>
      <button
        type="button"
        tabIndex={-1}
        data-light="minimize"
        aria-label="Réduire en bulle"
        title="Réduire (⌘W)"
        onClick={() => void api.collapse()}
      >
        <Minus size={9} strokeWidth={4} />
      </button>
      <button
        type="button"
        tabIndex={-1}
        data-light="zoom"
        aria-label="Agrandir ou rétablir"
        title="Agrandir ou rétablir"
        onClick={() => void api.zoom()}
      >
        <Maximize2 size={7} strokeWidth={4} />
      </button>
    </div>
  );
}

export function PrivacySwitch(props: { on: boolean; onToggle: () => void }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the switch is the control
    <label
      className="gn-privacy"
      data-on={props.on}
      title={
        props.on
          ? "Masqué des partages d'écran (⇧⌘P)"
          : "Visible dans les partages d'écran (⇧⌘P)"
      }
    >
      <span className="max-[500px]:sr-only">Mode privé</span>
      <Switch.Root
        className="gn-switch"
        checked={props.on}
        onCheckedChange={props.onToggle}
      >
        <Switch.Thumb className="gn-switch-thumb" />
      </Switch.Root>
    </label>
  );
}
