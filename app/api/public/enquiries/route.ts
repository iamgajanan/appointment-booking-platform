import { NextResponse } from "next/server";
import { parseEnquiry } from "@/lib/enquiry";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { announceEnquiry } from "@/lib/notifications/enquiry";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { CONTACT_EMAIL } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

/** The "Get started" form on the website. */
export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.enquiry);
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  // People never see this field, so only a bot fills it in. It gets the usual answer and nothing happens.
  if (body?.website) return NextResponse.json({ received: true }, { status: 201 });

  const { enquiry, error } = parseEnquiry(body);
  if (error !== undefined) return NextResponse.json({ error }, { status: 400 });
  const { error: saveError } = await createAdminClient().from("enquiries").insert({
    name: enquiry.name, business_name: enquiry.businessName, email: enquiry.email, phone: enquiry.phone, city: enquiry.city, business_type: enquiry.businessType, plan: enquiry.plan,
  });
  if (saveError) await reportFailure("Save enquiry", { code: saveError.code });
  // Saved or announced: either way we have it.
  if ((await announceEnquiry(enquiry)) || !saveError) return NextResponse.json({ received: true }, { status: 201 });
  return NextResponse.json({ error: `We couldn't receive your details just now. Please write to ${CONTACT_EMAIL}` }, { status: 502 });
}
