import ghost from "@/assets/bubble-ghost.png";
import { Ghost } from "@/components/shared/ghost";
import type { BubbleIcon } from "@/lib/api";
import { convertFileSrc } from "@tauri-apps/api/core";

/** What the bubble looks like. Fills its parent. */
export function BubbleFace(props: {
  icon: BubbleIcon;
  image: string;
  awake: boolean;
}) {
  if (props.icon === "classic") {
    return (
      <span className="gn-face gn-face-classic">
        <Ghost awake={props.awake} className="size-[54%]" />
      </span>
    );
  }
  const custom = props.icon === "custom" && props.image;
  return (
    <img
      key={custom || "ghost"}
      src={custom ? convertFileSrc(props.image) : ghost}
      alt=""
      draggable={false}
      className={custom ? "gn-face gn-face-custom" : "gn-face"}
      // The file may be gone or unreadable: never leave an empty bubble.
      onError={(e) => {
        if (custom) e.currentTarget.src = ghost;
      }}
    />
  );
}
