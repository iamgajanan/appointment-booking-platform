"use client";

import { useState } from "react";
import { failure, type NoticeState, primaryButton, sendJson } from "@/components/dashboard/ui";

/**
 * Saves a booking or a move. When only the business's own timing rules stand in the way,
 * `refusal` offers the owner a button to go ahead anyway.
 */
export function useOwnerRequest<Result>(url: string, method: string, onSaved: (result: Result) => void) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ notice: NoticeState; body: object | null } | null>(null);

  async function save(body: object) {
    setSaving(true);
    setProblem(null);
    try {
      onSaved(await sendJson(url, method, body));
    } catch (error) {
      setSaving(false);
      setProblem({ notice: failure(error), body: (error as { canOverride?: boolean }).canOverride ? { ...body, override: true } : null });
    }
  }

  const refusal = problem?.notice && (
    <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm text-destructive">
      <p>{problem.notice.text.replace(/\.?$/, ".")}</p>
      {problem.body && <button type="button" disabled={saving} onClick={() => save(problem.body!)} className={`mt-3 ${primaryButton}`}>Do it anyway</button>}
    </div>
  );
  /** Call when the form changes, so an old "Do it anyway" cannot save the old values. */
  return { saving, save, refusal, reset: () => setProblem(null), fail: (text: string) => setProblem({ notice: { text, failed: true }, body: null }) };
}
