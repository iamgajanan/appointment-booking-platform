import { after, NextResponse } from "next/server";
import { getAppOrigin } from "@/lib/app-origin";
import { createResetLink } from "@/lib/auth/access-link";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAccountEmail } from "@/lib/notifications/account-email";
import { checkRateLimit, enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.passwordReset);
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }

  // The work happens after the reply, so neither the answer nor its speed reveals who has a login.
  after(async () => {
    try {
      if (!(await checkRateLimit(request, RATE_LIMITS.passwordResetPerEmail, email)).allowed) return;
      const link = await createResetLink(createAdminClient(), email, getAppOrigin(request));
      if (link) await sendAccountEmail(email, { kind: "reset", url: link.url });
    } catch (error) {
      await reportFailure("Send password reset", { error });
    }
  });

  return NextResponse.json({ ok: true });
}
