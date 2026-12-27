type ServiceInput = { name: string; description: string | null; duration_minutes: number; price: number };

/** Checks a service sent by the dashboard. Returns the row to save, or what is wrong with it. */
export function parseService(body: unknown): { service: ServiceInput } | { error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Invalid JSON body" };
  const input = body as Record<string, unknown>;
  const name = String(input.name ?? "").trim();
  const description = String(input.description ?? "").trim() || null;
  const durationMinutes = Number(input.durationMinutes);
  const price = Number(input.price);

  if (!name || name.length > 120) return { error: "Service name is required and must be at most 120 characters." };
  if (description && description.length > 1000) return { error: "Service description is too long." };
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) return { error: "Duration must be between 5 and 480 minutes." };
  if (!Number.isFinite(price) || price < 0 || price > 100000000) return { error: "Price must be a valid non-negative amount." };
  return { service: { name, description, duration_minutes: durationMinutes, price } };
}
