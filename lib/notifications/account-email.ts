import { deliverEmail, escapeHtml } from "@/lib/notifications/email";

type AccountEmail =
  | { kind: "reset"; url: string }
  | { kind: "invite"; url: string; businessName: string }
  | { kind: "business-added"; url: string; businessName: string };

function describe(email: AccountEmail) {
  switch (email.kind) {
    case "reset":
      return {
        subject: "Choose a new Appointly password",
        intro: "Someone asked for a new password for your Appointly login. If it wasn't you, ignore this email and your password stays the same.",
        button: "Choose a new password",
      };
    case "invite":
      return {
        subject: `${email.businessName}: your Appointly login is ready`,
        intro: `Appointly will handle online bookings for <strong>${escapeHtml(email.businessName)}</strong>. Choose a password to open your dashboard.`,
        button: "Choose your password",
      };
    case "business-added":
      return {
        subject: `${email.businessName} has been added to your Appointly login`,
        intro: `<strong>${escapeHtml(email.businessName)}</strong> is now in your dashboard. Sign in with the password you already use.`,
        button: "Open your dashboard",
      };
  }
}

export async function sendAccountEmail(to: string, email: AccountEmail) {
  const { subject, intro, button } = describe(email);
  const expiry = email.kind === "business-added"
    ? ""
    : "<p>This link works once and for a limited time. If it has expired, choose \"Forgot password?\" on the login page to get a new one. Don't forward this email.</p>";
  return deliverEmail(to, subject, `
      <p>${intro}</p>
      <p><a href="${escapeHtml(email.url)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#17211b;color:#ffffff;text-decoration:none"><strong>${button}</strong></a></p>
      ${expiry}`);
}
