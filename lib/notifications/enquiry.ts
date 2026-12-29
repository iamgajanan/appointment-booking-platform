import type { Enquiry } from "@/lib/enquiry";
import { deliverEmail, escapeHtml } from "@/lib/notifications/email";
import { sendAdminSms } from "@/lib/notifications/sms";
import { PLANS } from "@/lib/plans";
import { CONTACT_EMAIL } from "@/lib/site";

/** Tells us about a new enquiry by email and SMS. True if at least one arrived. */
export async function announceEnquiry(enquiry: Enquiry) {
  const plan = enquiry.plan ? PLANS[enquiry.plan].name : "Not sure yet";
  const rows = [["Name", enquiry.name], ["Phone", enquiry.phone], ["Email", enquiry.email], ["Business", enquiry.businessName], ["Type", enquiry.businessType], ["City", enquiry.city], ["Plan", plan]];
  const [email, texted] = await Promise.all([
    deliverEmail(CONTACT_EMAIL, `New client: ${enquiry.businessName}, ${enquiry.businessType} in ${enquiry.city}`, `
      <p>Someone asked for Appointly on the website. They are waiting in Admin, under New clients. Activate them there when everything is ready.</p>
      ${rows.map(([label, value]) => `<p><strong>${label}:</strong> ${escapeHtml(value)}</p>`).join("")}`),
    sendAdminSms(`New Appointly client: ${enquiry.businessName}, ${enquiry.name}, ${enquiry.businessType}, ${enquiry.city}. Call ${enquiry.phone}. Plan: ${plan}.`),
  ]);
  return email.sent || texted;
}
