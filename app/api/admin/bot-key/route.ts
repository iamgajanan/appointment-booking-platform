import { NextResponse } from "next/server";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { createAdminClient } from "@/lib/supabase/admin";
import { createBotKey } from "@/lib/whatsapp/bot-key";

/** Creates a new key for the WhatsApp assistant. The previous key stops working at once. */
export async function POST() {
  try {
    if (!(await getPlatformAdmin())) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ key: await createBotKey(createAdminClient()) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await reportFailure("Create bot key", { error });
    return NextResponse.json({ error: "Unable to create the key" }, { status: 500 });
  }
}
