import { NextResponse } from "next/server";
import { getAppOrigin } from "@/lib/app-origin";
import { inviteUser } from "@/lib/auth/access-link";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAccountEmail } from "@/lib/notifications/account-email";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

type Context = { params: Promise<{ id: string; staffId: string }> };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The owner's business and one of its people, or null. Only the server may link logins, so this uses the admin client. */
async function findMember({ params }: Context) {
  const { id, staffId } = await params;
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user || !isUuid(id) || !isUuid(staffId)) return null;
  const supabase = createAdminClient();
  const { data: business } = await supabase.from("businesses").select("id, name").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return null;
  const { data: member } = await supabase.from("staff").select("id, name, is_owner").eq("id", staffId).eq("business_id", id).maybeSingle();
  return member && { supabase, user, business, member };
}

/** Gives someone their own login, or sends the link again. They see only their own day. */
export async function POST(request: Request, context: Context) {
  try {
    const found = await findMember(context);
    if (!found) return fail("Person not found", 404);
    const { supabase, user, business, member } = found;
    if (member.is_owner) return fail("The owner already has a login", 409);

    const email = String((await request.json().catch(() => null))?.email ?? "").trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email address", 400);
    if (email === user.email?.toLowerCase()) return fail("That is your own login. Use this person's email address", 409);
    if (!(await checkRateLimit(request, RATE_LIMITS.staffInvite, user.id)).allowed) return fail("Too many invitations in the last hour. Please wait a little", 429);

    const origin = getAppOrigin(request);
    const login = await inviteUser(supabase, email, member.name, origin);
    const { error } = await supabase.from("staff").update({ user_id: login.userId, login_email: email }).eq("id", member.id);
    if (error?.code === "23505") return fail("Someone else in your team uses this email address", 409);
    if (error) throw error;

    const { sent } = await sendAccountEmail(email, login.url ? { kind: "staff-invite", url: login.url, businessName: business.name } : { kind: "staff-added", url: `${origin}/login`, businessName: business.name });
    return NextResponse.json({ loginEmail: email, emailSent: sent });
  } catch (error) {
    await reportFailure("Give staff a login", { error });
    return fail("Unable to give this person a login", 500);
  }
}

/** Takes away access to this business. The login itself stays, since they may use it elsewhere. */
export async function DELETE(_request: Request, context: Context) {
  try {
    const found = await findMember(context);
    if (!found) return fail("Person not found", 404);
    const { error } = await found.supabase.from("staff").update({ user_id: null, login_email: null }).eq("id", found.member.id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    await reportFailure("Remove staff login", { error });
    return fail("Unable to remove the login", 500);
  }
}
