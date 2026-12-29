import type { SupabaseClient } from "@supabase/supabase-js";
import type { BusinessType } from "@/lib/booking/business-type";

/** Someone customers can book with. */
export type StaffMember = { id: string; name: string; role: string | null };
export type StaffHour = { staff_id: string; day_of_week: number; start_time: string; end_time: string };

export const MAX_STAFF = 100;
export const MAX_STAFF_NAME_LENGTH = 80;

const WORDS: Partial<Record<BusinessType, [string, string]>> = {
  Clinic: ["doctor", "Dr Asha Rao"],
  "Dental clinic": ["dentist", "Dr Asha Rao"],
  Hospital: ["doctor", "Dr Asha Rao"],
  Salon: ["stylist", "Riya"],
  "Real estate": ["agent", "Rahul"],
};
/** What this kind of business calls its people, and an example name. */
export function staffWord(type: BusinessType) {
  const [word, example] = WORDS[type] ?? ["team member", "Asha"];
  return { word, example };
}

/** Tells the WhatsApp assistant about the people customers can choose. It works through the reason, which every version of the workflow sends. */
export function getStaffGuide(type: BusinessType, staff: StaffMember[]) {
  if (!staff.length) return "";
  const { word } = staffWord(type);
  return ` Customers can choose their ${word}: ${staff.map(({ name, role }) => (role ? `${name} (${role})` : name)).join("; ")}. Ask which ${word} they want, or whether anyone is fine. If they choose, end the reason with "with" and the full name, such as "check-up with ${staff[0].name}", when you look up free times and when you book. If anyone is fine, name nobody. Say who the appointment is with when you confirm it.`;
}

export async function loadActiveStaff(supabase: SupabaseClient, businessId: string): Promise<StaffMember[]> {
  const { data, error } = await supabase.from("staff").select("id, name, role").eq("business_id", businessId).eq("is_active", true).order("created_at");
  if (error) throw error;
  return data;
}

export async function loadStaffName(supabase: SupabaseClient, staffId: string | null): Promise<string | null> {
  if (!staffId) return null;
  const { data } = await supabase.from("staff").select("name").eq("id", staffId).maybeSingle();
  return data?.name ?? null;
}

/** What a booking is for and who it is with, in one line for messages. */
export function describeVisit(what: string | null | undefined, staffName: string | null | undefined) {
  return staffName ? `${what || "Appointment"} with ${staffName}` : what || null;
}

const TITLES = new Set(["dr", "doctor", "mr", "mrs", "ms", "miss"]);
/** The words of a name without titles, so "Asha" and "Doctor Asha" both find "Dr Asha Rao". */
const nameWords = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().split(" ").filter((word) => word && !TITLES.has(word));

/** Everyone a name could mean. An exact name means one person, even if another's is longer. */
export function findStaff<T extends { name: string }>(name: string, staff: T[]): T[] {
  const wanted = nameWords(name);
  if (!wanted.length) return [];
  const found = staff.filter((member) => { const own = nameWords(member.name); return wanted.every((word) => own.includes(word)); });
  const exact = found.filter((member) => nameWords(member.name).length === wanted.length);
  return exact.length === 1 ? exact : found;
}

/** Splits "toothache with Dr Asha" into the reason and the people that name could mean. */
export function splitStaff<T extends { name: string }>(reason: string, staff: T[]): { reason: string; found: T[] } {
  const at = reason.toLowerCase().lastIndexOf("with ");
  if (at < 0 || (at > 0 && !/[\s,;.-]/.test(reason[at - 1]))) return { reason, found: [] };
  const name = reason.slice(at + 5);
  // The assistant may add words after the name, as in "with Dr Asha in the morning".
  const startsWith = (member: T) => `${nameWords(name).join(" ")} `.startsWith(`${nameWords(member.name).join(" ")} `);
  const found = findStaff(name, staff);
  const people = found.length ? found : staff.filter((member) => nameWords(member.name).length && startsWith(member));
  return people.length ? { reason: reason.slice(0, at).replace(/[\s,;.-]+$/, ""), found: people } : { reason, found: [] };
}

/** Checks a person's details sent by the dashboard. */
export function parseStaff(body: unknown): { staff: { name: string; role: string | null } } | { error: string } {
  const input = (body ?? {}) as Record<string, unknown>;
  const name = String(input.name ?? "").trim();
  const role = String(input.role ?? "").trim();
  if (!name || name.length > MAX_STAFF_NAME_LENGTH) return { error: "Enter a name of up to 80 characters" };
  if (role.length > MAX_STAFF_NAME_LENGTH) return { error: "Keep the role under 80 characters" };
  return { staff: { name, role: role || null } };
}
