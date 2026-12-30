import type { SupabaseClient } from "@supabase/supabase-js";
import type { BusinessType } from "@/lib/booking/business-type";

/** Someone customers can book with. */
export type StaffMember = { id: string; name: string; role: string | null; is_owner?: boolean };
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

/**
 * Tells the WhatsApp assistant who appointments are with, and how to write its messages. It names people
 * through the reason, which every version of the workflow sends.
 */
export function getStaffGuide(type: BusinessType, staff: StaffMember[]) {
  const layout = ' When you offer free times, put each one on its own line, starting with "• ", like this:\n• 11:00 AM\n• 11:30 AM\nWhen the tool\'s answer has "say", reply with exactly that text and nothing else, translated if the customer writes in another language.';
  if (!staff.length) return layout;
  const { word } = staffWord(type);
  const owner = staff.find((member) => member.is_owner);
  if (staff.length === 1) return ` Every appointment is with ${staff[0].name}. Say so when you ask the customer to confirm, and do not ask who they want.${layout}`;

  const [first, second] = staff.filter((member) => member !== (owner ?? staff[0]));
  const others = second ? `${first.name} or ${second.name}` : first.name;
  return [
    ` Customers can choose their ${word}: ${staff.map(({ name, role }) => (role ? `${name} (${role})` : name)).join("; ")}.`,
    `Do not ask who they want at the start. ${owner ? `If they name nobody, the appointment is with ${owner.name}.` : "If they name nobody, suggest someone who is free at their time."}`,
    `In the one message where you ask them to confirm, say who it is with and offer the others, such as "Shall I book this with ${(owner ?? staff[0]).name}, or would you prefer ${others}?"`,
    `The tool's answer lists when everyone is free. If the person is not free at the time they want, say from when that person is free, and who else is free at that time, such as "${(owner ?? staff[0]).name} is not available until 4:00 PM. You can come at your time with ${others} instead."`,
    `Once someone is chosen, end the reason with "with" and the full name, such as "check-up with ${first.name}", for "times" and "book". If the customer says anyone is fine, end it with "with anyone".`,
    `To change who an existing appointment is with, never cancel it and never ask twice: after one yes, use "move" with its appointmentId, its currentDate and currentTime from "list" (or the new ones), and the reason "with ${first.name}". The reason is needed for that, whatever its description says.${layout}`,
  ].join(" ");
}

/** Keeps the order people were added in, after the owner. */
export const ownerFirst = <T extends { is_owner: boolean }>(staff: T[]) => [...staff].sort((a, b) => Number(b.is_owner) - Number(a.is_owner));

export async function loadActiveStaff(supabase: SupabaseClient, businessId: string): Promise<StaffMember[]> {
  const { data, error } = await supabase.from("staff").select("id, name, role").eq("business_id", businessId).eq("is_active", true).order("created_at");
  if (error) throw error;
  return data.map((member) => ({ ...member, is_owner: false }));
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

/** What the assistant wrote after "with": certain people, anyone, or nobody. */
export function readChoice<T extends { name: string }>(text: string, staff: T[]): { reason: string; found: T[]; anyone: boolean } {
  const [anyone] = /(?:^|[\s,;.-]+)with\s+(?:any|whoever)[\s\S]*$/i.exec(text) ?? [];
  return staff.length && anyone !== undefined ? { reason: text.slice(0, -anyone.length), found: [], anyone: true } : { ...splitStaff(text, staff), anyone: false };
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
