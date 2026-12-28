import { randomUUID } from "node:crypto";

/**
 * Evolution connects WhatsApp numbers. Each business gets its own "instance" there, and all of them
 * send messages to the same n8n workflow, which tells businesses apart by the instance's name.
 */
const MANAGED_PREFIX = "appointly-";
const TIMEOUT_MS = 25_000;
/** Shorter for messages, because someone is waiting for their booking to finish. */
const SEND_TIMEOUT_MS = 8_000;

export type WhatsAppStatus =
  | { state: "disconnected" }
  | { state: "connecting"; qr: string | null; pairingCode: string | null }
  | { state: "connected"; number: string | null };

export class EvolutionError extends Error {
  /** The person written to has no WhatsApp. */
  readonly noAccount: boolean;
  constructor(readonly status: number, answer: unknown) {
    // Only the status: Evolution's messages can contain phone numbers.
    super(`Evolution returned HTTP ${status}`);
    const detail = (answer as { response?: { message?: unknown } } | null)?.response?.message;
    this.noAccount = status === 400 && Array.isArray(detail) && detail.some((item) => item?.exists === false);
  }
}

function getConfig() {
  const url = process.env.EVOLUTION_API_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.EVOLUTION_API_KEY?.trim();
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  return url && apiKey && webhookUrl ? { url, apiKey, webhookUrl } : null;
}

export const isEvolutionConfigured = () => getConfig() !== null;

/** Instances we create get a fresh name each time, so an old connection can never answer for a new one. */
export const newInstanceName = () => `${MANAGED_PREFIX}${randomUUID()}`;
export const isManagedInstance = (name: string | null) => Boolean(name?.startsWith(MANAGED_PREFIX));

async function call(path: string, method = "GET", body?: object, timeout = TIMEOUT_MS) {
  const config = getConfig();
  if (!config) throw new Error("Evolution is not configured");
  const response = await fetch(`${config.url}${path}`, {
    method,
    headers: { apikey: config.apiKey, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new EvolutionError(response.status, await response.json().catch(() => null));
  return response.json();
}

type QrCode = { base64?: string | null; pairingCode?: string | null };

function toConnecting(code: QrCode | undefined): WhatsAppStatus {
  // Only ever an inline image: this goes straight into the page.
  const qr = code?.base64?.startsWith("data:image/") ? code.base64 : null;
  return { state: "connecting", qr, pairingCode: code?.pairingCode ?? null };
}

export async function getWhatsAppStatus(instance: string, timeout = TIMEOUT_MS): Promise<WhatsAppStatus> {
  const name = encodeURIComponent(instance);
  try {
    const { instance: current } = await call(`/instance/connectionState/${name}`, "GET", undefined, timeout);
    if (current?.state === "connecting") return toConnecting(await call(`/instance/connect/${name}`));
    if (current?.state !== "open") return { state: "disconnected" };
    const [details] = await call(`/instance/fetchInstances?instanceName=${name}`, "GET", undefined, timeout);
    const digits = String(details?.ownerJid ?? "").split(/[@:]/)[0];
    return { state: "connected", number: /^\d+$/.test(digits) ? `+${digits}` : null };
  } catch (error) {
    if (error instanceof EvolutionError && error.status === 404) return { state: "disconnected" };
    throw error;
  }
}

/** Creates a connection that sends messages to the booking workflow. With a phone number, WhatsApp also gives a code to type. */
export async function createWhatsAppInstance(instance: string, phone: string | null) {
  const result = await call("/instance/create", "POST", {
    instanceName: instance,
    integration: "WHATSAPP-BAILEYS",
    qrcode: true,
    ...(phone ? { number: phone } : {}),
    groupsIgnore: true,
    webhook: { enabled: true, url: getConfig()!.webhookUrl, byEvents: false, base64: false, events: ["MESSAGES_UPSERT"] },
  });
  return toConnecting(result.qrcode);
}

/** Reconnects an instance that was set up by hand in Evolution. */
export async function connectExistingInstance(instance: string, phone: string | null) {
  const query = phone ? `?number=${phone}` : "";
  return toConnecting(await call(`/instance/connect/${encodeURIComponent(instance)}${query}`));
}

/** Unlinks the number. Instances we created are removed; ones set up by hand are only signed out. */
export async function disconnectWhatsApp(instance: string) {
  const action = isManagedInstance(instance) ? "delete" : "logout";
  try {
    await call(`/instance/${action}/${encodeURIComponent(instance)}`, "DELETE");
  } catch (error) {
    // Already gone, or already signed out.
    if (!(error instanceof EvolutionError && (error.status === 404 || error.status === 400))) throw error;
  }
}

/** Sends a message from the business's number. False means the person has no WhatsApp. */
export async function sendWhatsAppText(instance: string, number: string, text: string) {
  try {
    await call(`/message/sendText/${encodeURIComponent(instance)}`, "POST", { number, text, linkPreview: false }, SEND_TIMEOUT_MS);
    return true;
  } catch (error) {
    if (error instanceof EvolutionError && error.noAccount) return false;
    throw error;
  }
}
