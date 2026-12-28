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

/**
 * The WhatsApp number for a phone number someone typed, or null when its country is unclear.
 * Numbers without a country code are taken as Indian only for a business in India.
 */
export function toWhatsAppNumber(saved: string | null | undefined, timezone: string) {
  const value = (saved ?? "").trim();
  const digits = value.replace(/\D/g, "").replace(/^00/, "");
  const international = value.startsWith("+") || /^\D*00/.test(value);
  const national = digits.replace(/^0/, "");
  if (!international && (national.length <= 10 || digits.startsWith("0"))) {
    return /^Asia\/(Kolkata|Calcutta)$/.test(timezone) && /^[6-9]\d{9}$/.test(national) ? `91${national}` : null;
  }
  return isWhatsAppNumber(digits) ? digits : null;
}
