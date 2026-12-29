import { NextResponse } from "next/server";
import { parseEnquiry } from "@/lib/enquiry";
import { announceEnquiry } from "@/lib/notifications/enquiry";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { CONTACT_EMAIL } from "@/lib/site";

/** The "Get started" form on the website. */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.enquiry);
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  // People never see this field, so only a bot fills it in. It gets the usual answer and nothing happens.
  if (body?.website) return NextResponse.json({ received: true }, { status: 201 });

  const { enquiry, error } = parseEnquiry(body);
  if (error !== undefined) return NextResponse.json({ error }, { status: 400 });
  if (await announceEnquiry(enquiry)) return NextResponse.json({ received: true }, { status: 201 });
  return NextResponse.json({ error: `We couldn't receive your details just now. Please write to ${CONTACT_EMAIL}` }, { status: 502 });
}
