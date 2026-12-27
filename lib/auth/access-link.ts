import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;
type LinkKind = "invite" | "recovery";

/** The one-time code goes after "#", which browsers never send to servers, so it stays out of logs. */
function buildUrl(origin: string, token: string, kind: LinkKind) {
  return `${origin}/reset-password#${new URLSearchParams({ token, kind })}`;
}

/** A link for choosing a new password. Returns null when no one has this email address. */
export async function createResetLink(supabase: AdminClient, email: string, origin: string) {
  const { data, error } = await supabase.auth.admin.generateLink({ type: "recovery", email });
  if (error?.code === "user_not_found") return null;
  if (error) throw error;
  return { userId: data.user.id, url: buildUrl(origin, data.properties.hashed_token, "recovery") };
}

/**
 * Creates a login for this email address if there isn't one, with a link for choosing its password.
 * `url` is null when the person already has a working login.
 */
export async function inviteUser(supabase: AdminClient, email: string, fullName: string, origin: string) {
  const { data, error } = await supabase.auth.admin.generateLink({ type: "invite", email, options: { data: { full_name: fullName } } });
  if (!error) return { userId: data.user.id, url: buildUrl(origin, data.properties.hashed_token, "invite") };
  if (error.code !== "email_exists" && error.code !== "user_already_exists") throw error;

  const existing = await createResetLink(supabase, email, origin);
  if (!existing) throw error;
  return { userId: existing.userId, url: null };
}
