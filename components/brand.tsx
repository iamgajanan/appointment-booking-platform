import { cn } from "@/lib/utils";

/** A day sheet with one time filled in. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <rect x="8" y="8" width="16" height="3" rx="1.5" fill="#fff" opacity=".45" />
      <rect x="8" y="14" width="16" height="6" rx="2" fill="var(--marigold)" />
      <rect x="8" y="23" width="10" height="3" rx="1.5" fill="#fff" opacity=".45" />
    </svg>
  );
}
