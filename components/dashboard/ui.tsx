import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const inputClass = "min-h-11 w-full rounded-lg border border-input bg-card px-3.5 py-2 text-base font-normal text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus:border-ring focus:ring-3 focus:ring-ring/18 sm:text-sm";
export const labelClass = "grid content-start gap-1.5 text-sm font-medium text-foreground";
export const cardClass = "rounded-xl border border-border bg-card p-5 sm:p-6";
export const primaryButton = buttonVariants();
export const secondaryButton = buttonVariants({ variant: "outline" });
export const dangerButton = buttonVariants({ variant: "destructive" });
export const smallButton = buttonVariants({ variant: "outline", size: "sm" });
export const smallDangerButton = buttonVariants({ variant: "destructive", size: "sm" });
export const mutedText = "text-muted-foreground";
/** One choice in a row of filters. */
export const chipClass = (active: boolean) => cn("inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors", active ? "border-foreground bg-foreground text-white" : "border-border bg-card text-muted-foreground hover:border-input hover:text-foreground");

export type NoticeState = { text: string; failed: boolean } | null;

export function PageHeader({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-8 md:flex-row md:items-end">
      <div>
        <h1 className="text-3xl font-bold tracking-[-0.02em] sm:text-4xl text-foreground">{title}</h1>
        <p className={`mt-1.5 text-sm ${mutedText}`}>{description}</p>
      </div>
      {children && <div className="flex flex-wrap gap-2 max-md:*:flex-1">{children}</div>}
    </div>
  );
}

export function Notice({ notice }: { notice: NoticeState }) {
  if (!notice) return null;
  return (
    <p role={notice.failed ? "alert" : "status"} className={`mb-5 rounded-lg border px-4 py-3 text-sm ${notice.failed ? "border-destructive/30 bg-destructive/8 text-destructive" : "border-border bg-accent text-primary"}`}>
      {notice.text}
    </p>
  );
}

const STATUS_VARIANTS: Record<string, "destructive" | "success"> = { cancelled: "destructive", completed: "success" };

export function StatusBadge({ status, noShow = false }: { status: string; noShow?: boolean }) {
  if (noShow && status === "completed") return <Badge variant="warning">Didn&apos;t come</Badge>;
  return <Badge variant={STATUS_VARIANTS[status] ?? "info"} className="capitalize">{status}</Badge>;
}

export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className={`mt-1.5 text-sm ${mutedText}`}>{children}</p>
    </div>
  );
}

/** Sends JSON to one of our APIs and returns its answer, or throws its error message. */
export async function sendJson(url: string, method: string, body?: object) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error ?? "Something went wrong. Please try again"), { canOverride: result.canOverride === true });
  return result;
}

export function failure(error: unknown): NoticeState {
  // fetch reports a lost connection as a TypeError with a message that means nothing to people.
  const text = error instanceof Error && !(error instanceof TypeError) ? error.message : "Something went wrong. Check your connection and try again.";
  return { text, failed: true };
}
