export const inputClass = "w-full rounded-xl border border-[#d5dfd0] bg-white px-4 py-3 text-base font-normal text-[#17221d] outline-none focus:border-[#5d8a60] focus:ring-2 focus:ring-[#dcebdc] sm:text-sm";
export const labelClass = "grid gap-2 text-xs font-bold text-[#4a5a4f]";
export const cardClass = "rounded-3xl border border-[#e2e9df] bg-white p-5 sm:p-6";
export const primaryButton = "rounded-full bg-[#17221d] px-5 py-3 text-center text-sm font-semibold text-white hover:bg-[#2b4035] disabled:opacity-50";
export const secondaryButton = "rounded-full border border-[#d5dfd0] bg-white px-5 py-3 text-center text-sm font-semibold text-[#17221d] hover:bg-[#f3f8f0] disabled:opacity-50";
export const mutedText = "text-[#5f6d63]";

export type NoticeState = { text: string; failed: boolean } | null;

export function PageHeader({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-8 md:flex-row md:items-end">
      <div>
        <h1 className="text-3xl font-semibold tracking-[-1px] text-[#17221d]">{title}</h1>
        <p className={`mt-2 text-sm ${mutedText}`}>{description}</p>
      </div>
      {children}
    </div>
  );
}

export function Notice({ notice }: { notice: NoticeState }) {
  if (!notice) return null;
  return (
    <p role={notice.failed ? "alert" : "status"} className={`mb-5 rounded-2xl border px-5 py-4 text-sm ${notice.failed ? "border-[#f1c8c8] bg-[#fff0f0] text-[#9b3232]" : "border-[#cfe3c9] bg-[#eef8ea] text-[#315c39]"}`}>
      {notice.text}
    </p>
  );
}

const STATUS_COLORS: Record<string, string> = {
  cancelled: "bg-[#fff0f0] text-[#9b3232]",
  completed: "bg-[#e8f1e4] text-[#315c39]",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`w-fit rounded-full px-3 py-1 text-xs font-bold capitalize ${STATUS_COLORS[status] ?? "bg-[#eaf2fb] text-[#2f5a85]"}`}>{status}</span>;
}

export function EmptyState({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-[#c3d1be] bg-white px-6 py-12 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className={`mt-2 text-sm ${mutedText}`}>{children}</p>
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
