import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { cn } from "@/lib/cn";

type AppModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Hides the visible header; the title stays for screen readers. */
  bare?: boolean;
  className?: string;
  footer?: ReactNode;
  children: ReactNode;
};

/** The only modal of the app. */
export function AppModal({
  open,
  onOpenChange,
  title,
  description,
  bare = false,
  className,
  footer,
  children,
}: AppModalProps) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={document.getElementById("frame")}>
        <Dialog.Backdrop className="gn-backdrop absolute inset-0 z-40" />
        <Dialog.Popup
          ref={popup}
          initialFocus={() =>
            popup.current?.querySelector<HTMLElement>("[data-initial-focus]") ??
            popup.current
          }
          className={cn(
            "gn-popup absolute inset-x-3 top-12 z-50 mx-auto flex max-h-[calc(100%-4.5rem)] [@media(max-height:360px)]:top-2 [@media(max-height:360px)]:max-h-[calc(100%-1rem)] max-w-lg flex-col overflow-hidden rounded-xl border border-line bg-raised outline-none",
            className,
          )}
        >
          <header
            className={cn(
              "flex items-center justify-between gap-3 px-4 pt-3 pb-2",
              bare && "sr-only",
            )}
          >
            <div>
              <Dialog.Title className="text-[14px] font-semibold">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="text-[12px] text-soft">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close className="gn-icon-button" aria-label="Fermer">
              <X size={15} />
            </Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          {footer && (
            <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">
              {footer}
            </footer>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
