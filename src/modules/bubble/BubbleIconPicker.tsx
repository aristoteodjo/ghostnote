import { api, type BubbleIcon, type Prefs } from "@/lib/api";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { BubbleFace } from "./BubbleFace";

const ICONS: { value: BubbleIcon; label: string }[] = [
  { value: "ghost", label: "Fantôme" },
  { value: "classic", label: "Classique" },
  { value: "custom", label: "Mon image" },
];

export function BubbleIconPicker(props: {
  prefs: Prefs;
  update: (patch: Partial<Prefs>) => void;
}) {
  const { prefs, update } = props;
  const pick = useMutation({
    mutationFn: api.pickBubbleImage,
    onSuccess: (path) => {
      if (typeof path === "string" && path) {
        update({ bubbleIcon: "custom", bubbleImage: path });
      }
    },
    onError: (e) => toast.error(String(e)),
  });
  const icons = ICONS.filter((i) => i.value !== "custom" || prefs.bubbleImage);

  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-4">
        <span id="bubble-icon">Icône de la bulle</span>
        <button
          type="button"
          className="gn-button"
          disabled={pick.isPending}
          onClick={() => pick.mutate()}
        >
          Choisir une image…
        </button>
      </div>
      <div
        role="radiogroup"
        aria-labelledby="bubble-icon"
        className="flex flex-wrap gap-1 pt-1"
      >
        {icons.map(({ value, label }) => (
          // biome-ignore lint/a11y/useSemanticElements: swatch group
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={prefs.bubbleIcon === value}
            className="gn-theme w-20"
            onClick={() => update({ bubbleIcon: value })}
          >
            <span className="gn-ring">
              <span className="block size-10">
                <BubbleFace icon={value} image={prefs.bubbleImage} awake />
              </span>
            </span>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
