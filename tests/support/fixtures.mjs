export const SERVICE_ROLE_KEY = "test-service-role-key";
export const ANON_KEY = "test-anon-key";

export const OWNER = { id: "11111111-1111-4111-8111-111111111111", email: "owner@example.com", password: "owner-password" };
export const OTHER_OWNER = { id: "22222222-2222-4222-8222-222222222222", email: "other@example.com", password: "other-password" };

export const EVOLUTION_KEY = "test-evolution-key";
export const ADMIN = { id: "33333333-3333-4333-8333-333333333333", email: "admin@example.com", password: "admin-password" };

export const BUSINESS = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "Asha Dental", slug: "asha-dental" };
export const OTHER_BUSINESS = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Ravi Salon", slug: "ravi-salon" };

export const SERVICE = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "Consultation" };
export const INACTIVE_SERVICE = { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", name: "Retired service" };
export const OTHER_SERVICE = { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", name: "Haircut" };

/** Two businesses in India, open 09:00-17:00 every day, with 30-minute services. */
export async function seed(db) {
  await db.exec("truncate auth.users, public.enquiries cascade");
  for (const user of [OWNER, OTHER_OWNER, ADMIN]) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
      user.id,
      user.email,
      { full_name: user.email.split("@")[0] },
    ]);
  }
  await db.query("insert into platform_admins (user_id) values ($1)", [ADMIN.id]);
  for (const [business, owner] of [[BUSINESS, OWNER], [OTHER_BUSINESS, OTHER_OWNER]]) {
    await db.query(
      "insert into businesses (id, owner_id, name, slug, category, timezone) values ($1, $2, $3, $4, 'Clinic', 'Asia/Kolkata')",
      [business.id, owner.id, business.name, business.slug],
    );
    await db.query("insert into business_booking_settings (business_id) values ($1)", [business.id]);
    await db.query(
      "insert into business_hours (business_id, day_of_week, start_time, end_time) select $1, day, '09:00', '17:00' from generate_series(0, 6) day",
      [business.id],
    );
  }
  for (const [service, business, active] of [
    [SERVICE, BUSINESS, true],
    [INACTIVE_SERVICE, BUSINESS, false],
    [OTHER_SERVICE, OTHER_BUSINESS, true],
  ]) {
    await db.query(
      "insert into services (id, business_id, name, duration_minutes, price, is_active) values ($1, $2, $3, 30, 500, $4)",
      [service.id, business.id, service.name, active],
    );
  }
}

/** A date in India the given number of days from now, as YYYY-MM-DD. */
export function indiaDate(daysFromNow) {
  return new Date(Date.now() + 5.5 * 3_600_000 + daysFromNow * 86_400_000).toISOString().slice(0, 10);
}

/** An instant for a wall-clock time in India. */
export function indiaTime(date, time) {
  return new Date(`${date}T${time}:00+05:30`).toISOString();
}
