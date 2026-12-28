import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

/** What the button after a website booking types for the customer. Sending it asks for updates. */
export const UPDATES_REQUEST = "Hi, please send me WhatsApp updates about my appointment.";

const words = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const STOP = new Set(["stop", "stop all", "stop messages", "stop updates", "unsubscribe"]);
const START = new Set(["start", words(UPDATES_REQUEST)]);

/** Only whole messages count: "please stop by at 5" is not a request to stop. */
export function readCommand(message: string) {
  const text = words(message);
  return STOP.has(text) ? "stop" : START.has(text) ? "start" : null;
}

/** Remembers that this person wrote to the business. We never message anyone who has not. */
export async function recordContact(supabase: AdminClient, businessId: string, phone: string, change: { opted_out_at?: string | null } = {}) {
  const { error } = await supabase.from("whatsapp_contacts").upsert({ business_id: businessId, phone, last_message_at: new Date().toISOString(), ...change }, { onConflict: "business_id,phone" });
  if (error) throw error;
}

/** Whether we may send this person automatic messages: they wrote first, and have not said STOP. */
export async function mayMessage(supabase: AdminClient, businessId: string, phone: string) {
  const { data, error } = await supabase.from("whatsapp_contacts").select("opted_out_at").eq("business_id", businessId).eq("phone", phone).maybeSingle();
  if (error) throw error;
  return data !== null && data.opted_out_at === null;
}
