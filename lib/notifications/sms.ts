import { reportFailure } from "@/lib/monitoring/report-failure";

/** Sends through the SMS Gateway app on our own Android phone, so the messages count against that SIM. */
const URL = "https://api.sms-gate.app/3rdparty/v1/message";

export function isSmsConfigured() {
  return Boolean(process.env.SMS_GATE_USERNAME && process.env.SMS_GATE_PASSWORD);
}

/** `number` is digits with the country code. Never throws, and never logs the number or the text. */
export async function sendSms(number: string, text: string) {
  try {
    const response = await fetch(URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${process.env.SMS_GATE_USERNAME}:${process.env.SMS_GATE_PASSWORD}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ textMessage: { text }, phoneNumbers: [`+${number}`] }),
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) return true;
    await reportFailure("Send SMS", { code: response.status });
  } catch (error) {
    await reportFailure("Send SMS", { error });
  }
  return false;
}
