import { cn } from "@/lib/cn";

/** The mark: a ghost whose eyes are two text carets. */
export function Ghost({
  awake,
  className,
}: {
  awake: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="92 84 328 348"
      className={cn("gn-ghost", className)}
      data-awake={awake}
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        d="M256 96c-88 0-152 66-152 156v148c0 18 20 27 34 16l26-21a24 24 0 0 1 31 1l38 33a35 35 0 0 0 46 0l38-33a24 24 0 0 1 31-1l26 21c14 11 34 2 34-16V252c0-90-64-156-152-156z"
      />
      <rect className="gn-eye" x="199" y="204" width="28" height="86" rx="14" />
      <rect className="gn-eye" x="285" y="204" width="28" height="86" rx="14" />
    </svg>
  );
}
