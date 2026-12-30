import { NextResponse } from "next/server";
import { MAX_STAFF_NAME_LENGTH } from "@/lib/booking/staff";
import { getAppOrigin } from "@/lib/app-origin";
import { inviteUser } from "@/lib/auth/access-link";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAccountEmail } from "@/lib/notifications/account-email";
import { includesWhatsApp, isPlan } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";
import { newInstanceName } from "@/lib/whatsapp/evolution";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function isTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function createSlug(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "business";
  return `${base}-${crypto.randomUUID().slice(0, 5)}`;
}

/** Adds a business and gives its owner a login. */
export async function POST(request: Request) {
  try {
    if (!(await getPlatformAdmin())) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const body = await request.json().catch(() => null);
    const name = text(body?.name);
    const ownerName = text(body?.ownerName);
    const ownerEmail = text(body?.ownerEmail).toLowerCase();
    const phone = text(body?.phone);
    const timezone = text(body?.timezone) || "Asia/Kolkata";
    if (!name || name.length > 120) return NextResponse.json({ error: "Enter a business name of up to 120 characters" }, { status: 400 });
    if (!ownerName || ownerName.length > MAX_STAFF_NAME_LENGTH) return NextResponse.json({ error: "Enter the owner's name" }, { status: 400 });
    if (ownerEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) return NextResponse.json({ error: "Enter a valid owner email" }, { status: 400 });
    if (text(body?.category).length > 120) return NextResponse.json({ error: "Type of business is too long" }, { status: 400 });
    if (phone.length > 32) return NextResponse.json({ error: "Phone number is too long" }, { status: 400 });
    const plan = body?.plan ?? "basic";
    if (!isPlan(plan)) return NextResponse.json({ error: "Choose a valid plan" }, { status: 400 });
    if (!isTimezone(timezone)) return NextResponse.json({ error: "Choose a valid timezone" }, { status: 400 });

    const supabase = createAdminClient();
    const enquiryId = body?.enquiryId ?? null;
    if (enquiryId !== null) {
      const { data: enquiry, error } = isUuid(enquiryId) ? await supabase.from("enquiries").select("status").eq("id", enquiryId).maybeSingle() : { data: null, error: null };
      if (error) throw error;
      if (!enquiry) return NextResponse.json({ error: "This client was not found" }, { status: 404 });
      if (enquiry.status === "activated") return NextResponse.json({ error: "This client is already active" }, { status: 409 });
    }
    const origin = getAppOrigin(request);
    const owner = await inviteUser(supabase, ownerEmail, ownerName, origin);
    const slug = createSlug(name);

    const { data: business, error } = await supabase
      .from("businesses")
      .insert({
        owner_id: owner.userId,
        name,
        owner_name: ownerName,
        slug,
        category: text(body?.category) || null,
        timezone,
        plan,
        whatsapp_enabled: includesWhatsApp(plan),
        whatsapp_instance: includesWhatsApp(plan) ? newInstanceName() : null,
        phone: phone || null,
        business_id: slug,
        business_name: name,
      })
      .select("id, name, slug")
      .single();
    if (error) throw error;

    const { error: settingsError } = await supabase.from("business_booking_settings").insert({ business_id: business.id });
    if (settingsError) {
      // A business without settings cannot take bookings, so do not leave half of one behind.
      await supabase.from("businesses").delete().eq("id", business.id);
      throw settingsError;
    }

    if (enquiryId !== null) {
      const { error: enquiryError } = await supabase.from("enquiries").update({ status: "activated", business_id: business.id }).eq("id", enquiryId);
      if (enquiryError) await reportFailure("Mark enquiry as activated", { code: enquiryError.code });
    }

    const email = owner.url
      ? await sendAccountEmail(ownerEmail, { kind: "invite", url: owner.url, businessName: name })
      : await sendAccountEmail(ownerEmail, { kind: "business-added", url: `${origin}/login`, businessName: name });

    return NextResponse.json({ business, emailSent: email.sent }, { status: 201 });
  } catch (error) {
    await reportFailure("Add business", { error });
    return NextResponse.json({ error: "Unable to add the business" }, { status: 500 });
  }
}
