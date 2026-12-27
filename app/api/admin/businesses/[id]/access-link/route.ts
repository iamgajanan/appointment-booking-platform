import { NextResponse } from "next/server";
import { getAppOrigin } from "@/lib/app-origin";
import { createResetLink, inviteUser } from "@/lib/auth/access-link";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAccountEmail } from "@/lib/notifications/account-email";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";

/** Emails the owner: the invitation again if they have never signed in, otherwise a password reset. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!(await getPlatformAdmin()) || !isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const supabase = createAdminClient();
    const { data: business, error } = await supabase.from("businesses").select("name, owner_id").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!business) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const { data: owner, error: ownerError } = await supabase.auth.admin.getUserById(business.owner_id);
    if (ownerError) throw ownerError;
    const email = owner.user.email;
    if (!email) return NextResponse.json({ error: "This owner has no email address" }, { status: 409 });

    const origin = getAppOrigin(request);
    const invite = owner.user.last_sign_in_at ? null : await inviteUser(supabase, email, owner.user.user_metadata?.full_name ?? "", origin);
    let result;
    if (invite?.url) {
      result = await sendAccountEmail(email, { kind: "invite", url: invite.url, businessName: business.name });
    } else {
      const link = await createResetLink(supabase, email, origin);
      if (!link) throw new Error("The owner's login is missing");
      result = await sendAccountEmail(email, { kind: "reset", url: link.url });
    }
    if (!result.sent) return NextResponse.json({ error: "The email could not be sent. Please try again" }, { status: 502 });
    return NextResponse.json({ email });
  } catch (error) {
    await reportFailure("Send owner login link", { error });
    return NextResponse.json({ error: "Unable to send the login link" }, { status: 500 });
  }
}
