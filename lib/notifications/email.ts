import { formatAppointmentTime } from "@/lib/booking/change-rules";
import { reportFailure } from "@/lib/monitoring/report-failure";

const DEFAULT_TIMEZONE = "Asia/Kolkata";
/** Emails about an appointment that is still ahead offer a way to change it. */
const CHANGEABLE_STATUSES = new Set(["pending", "confirmed", "rescheduled", "updated", "reminder", "delayed", "asking", "late"]);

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
  /** Shown for new bookings, so the business can get in touch. */
  customerPhone?: string | null;
  customerEmail?: string | null;
  serviceName?: string | null;
  change: "booked" | "cancelled" | "rescheduled" | "updated";
  /** WhatsApp bookings carry the customer's own reason in `serviceName`. */
  via?: "website" | "whatsapp";
  startAt: string;
  previousStartAt?: string;
  timezone?: string | null;
};

/** Goes in subjects: Gmail stacks emails with the same subject and hides text they repeat, such as the change link. */
function shortTime(value: string, timezone: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: timezone }).format(new Date(value));
}

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function deliverEmail(to: string | null | undefined, subject: string, content: string) {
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
  const label = { delayed: "Moved A Little", asking: "Needs A New Time", late: "Running Late" }[input.status] ?? input.status.charAt(0).toUpperCase() + input.status.slice(1);
  const subject = `${input.businessName}: Appointment ${label} – ${shortTime(input.startAt, timezone)}`;
  const intro = input.status === "delayed"
    ? `Your appointment with <strong>${businessName}</strong> is <strong>a little later than planned</strong>. The new time is below.`
    : input.status === "asking"
    ? `Your appointment with <strong>${businessName}</strong> <strong>needs a new time</strong>. We are holding the time below for you. Please tell us if it suits you.`
    : input.status === "late"
    ? `<strong>${businessName}</strong> is <strong>running a little late</strong> today. Please come at the time below.`
    : input.status === "reminder"
    ? `This is a reminder of your upcoming appointment with <strong>${businessName}</strong>.`
    : input.status === "rescheduled"
      ? `Your appointment with <strong>${businessName}</strong> has been <strong>rescheduled</strong>. The new time is below.`
      : input.status === "updated"
        ? `Your appointment with <strong>${businessName}</strong> has been <strong>updated</strong>. The time stays the same.`
        : `Your appointment with <strong>${businessName}</strong> is <strong>${escapeHtml(input.status)}</strong>.`;
  const manageLabel = input.status === "asking" ? "Keep this time or choose another" : "Cancel or reschedule";
  const manageLink = input.manageUrl && CHANGEABLE_STATUSES.has(input.status)
    ? `<p><a href="${escapeHtml(input.manageUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#17211b;color:#ffffff;text-decoration:none"><strong>${manageLabel}</strong></a></p>
      <p>Anyone with this link can change your appointment, so don't forward it.</p>`
    : "";

  return deliverEmail(input.customerEmail, subject, `
      <p>Hi ${customerName},</p>
      <p>${intro}</p>
      <p><strong>Service:</strong> ${serviceName}<br/>
      <strong>Date & time:</strong> ${formatAppointmentTime(input.startAt, timezone)}<br/>
      <strong>End time:</strong> ${formatAppointmentTime(input.endAt, timezone)}</p>
      ${manageLink}
      <p>Thank you for choosing ${businessName}.</p>`);
}

/** Tells the business that a customer booked, cancelled or moved an appointment themselves. */
export async function sendOwnerChangeEmail(input: OwnerEmailInput) {
  const timezone = input.timezone || DEFAULT_TIMEZONE;
  const subject = `${input.businessName}: ${input.customerName} ${input.change} an appointment – ${shortTime(input.startAt, timezone)}`;
  const times = input.change === "rescheduled" && input.previousStartAt
    ? `<strong>New time:</strong> ${formatAppointmentTime(input.startAt, timezone)}<br/>
      <strong>Previous time:</strong> ${formatAppointmentTime(input.previousStartAt, timezone)}`
    : `<strong>Time:</strong> ${formatAppointmentTime(input.startAt, timezone)}`;
  const intro = input.change === "booked"
    ? `booked an appointment on ${input.via === "whatsapp" ? "WhatsApp" : "your booking page"}.`
    : `${input.change} their appointment ${input.via === "whatsapp" ? "on WhatsApp" : "using the link in their email"}.`;
  const contact = input.change === "booked"
    ? `<p><strong>Phone:</strong> ${escapeHtml(input.customerPhone || "Not given")}<br/>
      <strong>Email:</strong> ${escapeHtml(input.customerEmail || "Not given")}</p>`
    : "";

  return deliverEmail(input.ownerEmail, subject, `
      <p><strong>${escapeHtml(input.customerName)}</strong> ${intro}</p>
      <p><strong>${input.via === "whatsapp" ? "Reason" : "Service"}:</strong> ${escapeHtml(input.serviceName || "Appointment")}<br/>
      ${times}</p>
      ${contact}
      <p>Your calendar is already up to date.</p>`);
}
