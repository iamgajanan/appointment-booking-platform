import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;
const NAME = "whatsapp_bot";
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

/** Replaces the bot's key. The new one is returned once and cannot be read again. */
export async function createBotKey(supabase: AdminClient) {
  const key = `apw_${randomBytes(32).toString("base64url")}`;
  const { error } = await supabase.from("platform_secrets").upsert({ name: NAME, secret_hash: hash(key), created_at: new Date().toISOString(), last_used_at: null }, { onConflict: "name" });
  if (error) throw error;
  return key;
}

export async function isBotRequest(supabase: AdminClient, request: Request) {
  const key = /^Bearer (apw_[\w-]{43})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) return false;
  const { data, error } = await supabase.from("platform_secrets").select("secret_hash").eq("name", NAME).maybeSingle();
  if (error) throw error;
  return data !== null && timingSafeEqual(Buffer.from(hash(key)), Buffer.from(data.secret_hash));
}

export async function getBotKeyStatus(supabase: AdminClient) {
  const { data, error } = await supabase.from("platform_secrets").select("created_at, last_used_at").eq("name", NAME).maybeSingle();
  if (error) throw error;
  return data && { createdAt: data.created_at as string, lastUsedAt: data.last_used_at as string | null };
}

export async function recordBotUse(supabase: AdminClient) {
  await supabase.from("platform_secrets").update({ last_used_at: new Date().toISOString() }).eq("name", NAME);
}
