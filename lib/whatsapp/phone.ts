/** WhatsApp numbers are the full international number, digits only. */
export function isWhatsAppNumber(value: string) {
  return /^\d{8,15}$/.test(value);
}

/**
 * Whether a saved phone number belongs to this WhatsApp user. A number saved with its country code must
 * match exactly. Ten digits without one, as people in India type them, match the end of the WhatsApp number.
 */
export function isSamePhone(whatsAppNumber: string, saved: string | null) {
  const value = (saved ?? "").trim();
  const digits = value.replace(/\D/g, "");
  if (digits === whatsAppNumber) return true;
  const national = digits.replace(/^0/, "");
  return !value.startsWith("+") && national.length === 10 && whatsAppNumber.endsWith(national);
}
