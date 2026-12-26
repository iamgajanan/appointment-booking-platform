import { createHmac, timingSafeEqual } from "node:crypto";

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function sign(appointmentId: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Supabase server configuration is missing");
  // The label keeps this signature from ever being valid for another purpose.
  return createHmac("sha256", secret).update(`manage-appointment:v1:${appointmentId}`).digest("base64url");
}

/** A link token that lets whoever holds it change this one appointment, and nothing else. */
export function createManageToken(appointmentId: string) {
  return `${appointmentId}.${sign(appointmentId)}`;
}

/** Returns the appointment id when the token is genuine, otherwise null. */
export function readManageToken(token: string): string | null {
  const [appointmentId, signature, ...rest] = token.split(".");
  if (rest.length || !signature || !UUID_PATTERN.test(appointmentId)) return null;
  const expected = Buffer.from(sign(appointmentId));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received) ? appointmentId : null;
}

export function getManagePath(appointmentId: string) {
  return `/manage/${createManageToken(appointmentId)}`;
}

/** The full address, for emails. */
export function getManageUrl(appointmentId: string, request: Request) {
  const productionHost = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined;
  const origin = productionHost ? `https://${productionHost}` : new URL(request.url).origin;
  return `${origin}${getManagePath(appointmentId)}`;
}
