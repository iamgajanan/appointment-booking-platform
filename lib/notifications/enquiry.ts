import type { Enquiry } from "@/lib/enquiry";
import { deliverEmail, escapeHtml } from "@/lib/notifications/email";
import { sendAdminSms } from "@/lib/notifications/sms";
import { PLANS } from "@/lib/plans";
import { CONTACT_EMAIL } from "@/lib/site";

/** Tells us about a new enquiry by email and SMS. True if at least one arrived. */
export async function announceEnquiry(enquiry: Enquiry) {
  const plan = enquiry.plan ? PLANS[enquiry.plan].name : "Not sure yet";
  const rows = [["Name", enquiry.name], ["Phone", enquiry.phone], ["Business", enquiry.businessType], ["City", enquiry.city], ["Plan", plan]];
  const [email, texted] = await Promise.all([
    deliverEmail(CONTACT_EMAIL, `New enquiry: ${enquiry.name}, ${enquiry.businessType} in ${enquiry.city}`, `
      <p>Someone asked about Appointly on the website.</p>
      ${rows.map(([label, value]) => `<p><strong>${label}:</strong> ${escapeHtml(value)}</p>`).join("")}`),
    sendAdminSms(`New Appointly enquiry: ${enquiry.name}, ${enquiry.businessType}, ${enquiry.city}. Call ${enquiry.phone}. Plan: ${plan}.`),
  ]);
  return email.sent || texted;
}
