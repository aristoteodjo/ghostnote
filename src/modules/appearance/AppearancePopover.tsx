import type { Prefs } from "@/lib/api";
import { Popover } from "@base-ui/react/popover";
import { Palette } from "lucide-react";
import { AppearanceControls } from "./AppearanceControls";

/** No backdrop: the window behind previews every change. */
export function AppearancePopover(props: {
  prefs: Prefs;
  update: (patch: Partial<Prefs>) => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        className="gn-icon-button max-[400px]:hidden!"
        aria-label="Thème et opacité"
        title="Thème et opacité"
      >
        <Palette size={15} />
      </Popover.Trigger>
      <Popover.Portal container={document.getElementById("frame")}>
        <Popover.Positioner className="z-50" sideOffset={6} align="end">
          <Popover.Popup className="gn-menu max-h-(--available-height) w-88 max-w-(--available-width) overflow-y-auto px-3! py-2!">
            <Popover.Title className="sr-only">Thème et opacité</Popover.Title>
            <AppearanceControls {...props} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
