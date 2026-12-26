import { formatAppointmentTime } from "@/lib/booking/change-rules";
import { reportFailure } from "@/lib/monitoring/report-failure";

const DEFAULT_TIMEZONE = "Asia/Kolkata";
/** Emails about an appointment that is still ahead offer a way to change it. */
const CHANGEABLE_STATUSES = new Set(["pending", "confirmed", "rescheduled", "reminder"]);

type AppointmentEmailInput = {
  customerName: string;
  customerEmail?: string | null;
  businessName: string;
  serviceName?: string | null;
  startAt: string;
  endAt: string;
  status: string;
  timezone?: string | null;
  manageUrl?: string;
};

type OwnerEmailInput = {
  ownerEmail?: string | null;
  businessName: string;
  customerName: string;
  serviceName?: string | null;
  change: "cancelled" | "rescheduled";
  startAt: string;
  previousStartAt?: string;
  timezone?: string | null;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function deliver(to: string | null | undefined, subject: string, content: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;

  if (!apiKey || !from || !to) {
    return { sent: false, skipped: true };
  }

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#17211b">
      <h2>${escapeHtml(subject)}</h2>
      ${content}
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      console.error("Appointment email failed", response.status);
      await reportFailure("Send appointment email", { code: response.status });
      return { sent: false, skipped: false };
    }

    return { sent: true, skipped: false };
  } catch (error) {
    console.error("Appointment email request failed", error instanceof Error ? error.message : "Unknown error");
    await reportFailure("Send appointment email", { error });
    return { sent: false, skipped: false };
  }
}

export async function sendAppointmentEmail(input: AppointmentEmailInput) {
  const timezone = input.timezone || DEFAULT_TIMEZONE;
  const customerName = escapeHtml(input.customerName);
  const businessName = escapeHtml(input.businessName);
  const serviceName = escapeHtml(input.serviceName || "Appointment");
  const subject = `${input.businessName}: Appointment ${input.status.charAt(0).toUpperCase() + input.status.slice(1)}`;
  const intro = input.status === "reminder"
    ? `This is a reminder of your upcoming appointment with <strong>${businessName}</strong>.`
    : input.status === "rescheduled"
      ? `Your appointment with <strong>${businessName}</strong> has been <strong>rescheduled</strong>. The new time is below.`
      : `Your appointment with <strong>${businessName}</strong> is <strong>${escapeHtml(input.status)}</strong>.`;
  const manageLink = input.manageUrl && CHANGEABLE_STATUSES.has(input.status)
    ? `<p>Need to change it? <a href="${escapeHtml(input.manageUrl)}">Cancel or reschedule</a>. Anyone with this link can change your appointment, so don't forward it.</p>`
    : "";

  return deliver(input.customerEmail, subject, `
      <p>Hi ${customerName},</p>
      <p>${intro}</p>
      <p><strong>Service:</strong> ${serviceName}<br/>
      <strong>Date & time:</strong> ${formatAppointmentTime(input.startAt, timezone)}<br/>
      <strong>End time:</strong> ${formatAppointmentTime(input.endAt, timezone)}</p>
      ${manageLink}
      <p>Thank you for choosing ${businessName}.</p>`);
}

/** Tells the business that a customer cancelled or moved an appointment themselves. */
export async function sendOwnerChangeEmail(input: OwnerEmailInput) {
  const timezone = input.timezone || DEFAULT_TIMEZONE;
  const subject = `${input.businessName}: ${input.customerName} ${input.change} an appointment`;
  const times = input.change === "rescheduled" && input.previousStartAt
    ? `<strong>New time:</strong> ${formatAppointmentTime(input.startAt, timezone)}<br/>
      <strong>Previous time:</strong> ${formatAppointmentTime(input.previousStartAt, timezone)}`
    : `<strong>Time:</strong> ${formatAppointmentTime(input.startAt, timezone)}`;

  return deliver(input.ownerEmail, subject, `
      <p><strong>${escapeHtml(input.customerName)}</strong> ${input.change} their appointment using the link in their email.</p>
      <p><strong>Service:</strong> ${escapeHtml(input.serviceName || "Appointment")}<br/>
      ${times}</p>
      <p>Your calendar is already up to date.</p>`);
}
