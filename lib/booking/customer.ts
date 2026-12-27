export const MAX_NAME_LENGTH = 120;
export const MAX_PHONE_LENGTH = 32;
export const MAX_EMAIL_LENGTH = 254;

export function isValidEmail(value: string): boolean {
  return value.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function isValidPhone(value: string): boolean {
  return value.length <= MAX_PHONE_LENGTH && /^[+()\-\s\d.]+$/.test(value);
}
