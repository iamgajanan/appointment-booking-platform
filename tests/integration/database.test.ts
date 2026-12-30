import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, queryAs } from "../support/database.mjs";
import {
  BUSINESS, INACTIVE_SERVICE, indiaDate, indiaTime, OTHER_BUSINESS, OTHER_OWNER, OTHER_SERVICE, OWNER, seed, SERVICE,
} from "../support/fixtures.mjs";

let db: PGlite;
const day = indiaDate(3);

beforeAll(async () => { db = await createTestDatabase(); });
beforeEach(() => seed(db));
afterAll(() => db.close());

type Booking = { start?: string; end?: string; date?: string; service?: string | null; status?: string };
function book({ start = "10:00", end = "10:30", date = day, service = SERVICE.id, status = "confirmed" }: Booking = {}) {
  return db.query<{ id: string }>(
    "insert into appointments (business_id, service_id, customer_name, start_at, end_at, status) values ($1, $2, 'Asha', $3, $4, $5) returning id",
    [BUSINESS.id, service, indiaTime(date, start), indiaTime(date, end), status],
  );
}

describe("booking rules enforced by the database", () => {
  it("accepts a valid booking", async () => {
    expect((await book()).rows).toHaveLength(1);
  });

  it("rejects overlaps but allows back-to-back bookings", async () => {
    await book();
    await expect(book({ start: "10:15", end: "10:45" })).rejects.toThrow(/appointments_no_overlapping_active/);
    await expect(book({ start: "10:30", end: "11:00" })).resolves.toBeDefined();
  });

  it("frees the slot when a booking is cancelled", async () => {
    const { rows } = await book();
    await db.query("update appointments set status = 'cancelled' where id = $1", [rows[0].id]);
    await expect(book()).resolves.toBeDefined();
  });

  it.each([
    ["before opening", { start: "08:30", end: "09:00" }, /outside business hours/],
    ["past closing", { start: "16:45", end: "17:15" }, /outside business hours/],
    ["the wrong duration", { end: "11:00" }, /duration does not match/],
    ["the past", { date: indiaDate(-1) }, /in the future/],
    ["beyond the booking window", { date: indiaDate(40) }, /booking window/],
    ["an inactive service", { service: INACTIVE_SERVICE.id }, /not available/],
    ["another business's service", { service: OTHER_SERVICE.id }, /not available/],
  ])("rejects %s", async (_name, booking, message) => {
    await expect(book(booking)).rejects.toThrow(message);
  });

  it("rejects bookings on closed dates, including both ends", async () => {
    await db.query("insert into business_closures (business_id, starts_on, ends_on) values ($1, $2, $3)", [BUSINESS.id, indiaDate(3), indiaDate(4)]);
    await expect(book({ date: indiaDate(3) })).rejects.toThrow(/closed on this date/);
    await expect(book({ date: indiaDate(4) })).rejects.toThrow(/closed on this date/);
    await expect(book({ date: indiaDate(5) })).resolves.toBeDefined();
  });

  it("rejects bookings during a break", async () => {
    await db.query("delete from business_hours where business_id = $1", [BUSINESS.id]);
    await db.query(
      "insert into business_hours (business_id, day_of_week, start_time, end_time) select $1, day, t.s::time, t.e::time from generate_series(0, 6) day, (values ('09:00', '13:00'), ('14:00', '17:00')) t(s, e)",
      [BUSINESS.id],
    );
    await expect(book({ start: "13:00", end: "13:30" })).rejects.toThrow(/outside business hours/);
    await expect(book({ start: "12:45", end: "13:15" })).rejects.toThrow(/outside business hours/);
    await expect(book({ start: "14:00", end: "14:30" })).resolves.toBeDefined();
  });

  describe("past appointments", () => {
    async function insertPast(status = "confirmed") {
      await db.exec("alter table appointments disable trigger validate_appointment_booking_trigger");
      try {
        const { rows } = await db.query<{ id: string }>(
          "insert into appointments (business_id, service_id, customer_name, start_at, end_at, status) values ($1, $2, 'Asha', now() - interval '2 hours', now() - interval '90 minutes', $3) returning id",
          [BUSINESS.id, SERVICE.id, status],
        );
        return rows[0].id;
      } finally {
        await db.exec("alter table appointments enable trigger validate_appointment_booking_trigger");
      }
    }

    it("can be marked completed", async () => {
      const id = await insertPast();
      await expect(db.query("update appointments set status = 'completed' where id = $1", [id])).resolves.toBeDefined();
    });

    it("do not stop their service being deleted", async () => {
      const id = await insertPast();
      await db.query("delete from services where id = $1", [SERVICE.id]);
      const { rows } = await db.query("select service_id from appointments where id = $1", [id]);
      expect(rows).toEqual([{ service_id: null }]);
    });

    it("cannot be reinstated after cancellation or moved to another past time", async () => {
      const cancelled = await insertPast("cancelled");
      await expect(db.query("update appointments set status = 'confirmed' where id = $1", [cancelled])).rejects.toThrow(/in the future/);
      const confirmed = await insertPast();
      await expect(
        db.query("update appointments set start_at = start_at - interval '1 day', end_at = end_at - interval '1 day' where id = $1", [confirmed]),
      ).rejects.toThrow(/in the future/);
    });
  });

  it("allows only one reminder claim per appointment", async () => {
    const { rows } = await book();
    const claim = () => db.query("insert into notification_logs (appointment_id, notification_type) values ($1, '24_hour_reminder')", [rows[0].id]);
    await claim();
    await expect(claim()).rejects.toThrow(/unique/);
  });
});

describe("blocked time and owner overrides", () => {
  const owner = { role: "authenticated", userId: OWNER.id };
  const insertAs = (identity: { role: string; userId?: string }, start: string, override: boolean, date = day) => queryAs(db, identity,
    "insert into appointments (business_id, service_id, customer_name, start_at, end_at, overrides_rules) values ($1, $2, 'Asha', $3::timestamptz, $3::timestamptz + interval '30 minutes', $4) returning id",
    [BUSINESS.id, SERVICE.id, indiaTime(date, start), override]);
  const block = (start: string, end: string) =>
    db.query("insert into business_time_blocks (business_id, start_at, end_at) values ($1, $2, $3)", [BUSINESS.id, indiaTime(day, start), indiaTime(day, end)]);

  it("refuses bookings that touch a block, but not ones beside it", async () => {
    await block("11:00", "12:00");
    await expect(book({ start: "10:45", end: "11:15" })).rejects.toThrow(/time is blocked/);
    await expect(book({ start: "11:30", end: "12:00" })).rejects.toThrow(/time is blocked/);
    await expect(book({ start: "10:30", end: "11:00" })).resolves.toBeDefined();
    await expect(book({ start: "12:00", end: "12:30" })).resolves.toBeDefined();
  });

  it("lets only the signed-in owner override the timing rules", async () => {
    await block("11:00", "12:00");
    for (const start of ["11:00", "20:00"]) {
      await expect(insertAs(owner, start, false)).rejects.toThrow();
      // The server books for customers, so the flag must do nothing there.
      await expect(insertAs({ role: "service_role" }, start, true)).rejects.toThrow(/blocked|outside business hours/);
      await expect(insertAs({ role: "authenticated", userId: OTHER_OWNER.id }, start, true)).rejects.toThrow();
      expect((await insertAs(owner, start, true)).rows).toHaveLength(1);
    }
    expect((await insertAs(owner, "10:00", true, indiaDate(-1))).rows).toHaveLength(1);
  });

  it("never lets anyone double-book or book into a paused business", async () => {
    await book();
    await expect(insertAs(owner, "10:15", true)).rejects.toThrow(/appointments_no_overlapping_active/);
    await db.query("update businesses set is_active = false where id = $1", [BUSINESS.id]);
    await expect(insertAs(owner, "14:00", true)).rejects.toThrow(/not accepting/);
  });

  it("keeps blocks private to their owner", async () => {
    await block("11:00", "12:00");
    expect((await queryAs(db, owner, "select * from business_time_blocks")).rows).toHaveLength(1);
    expect((await queryAs(db, { role: "authenticated", userId: OTHER_OWNER.id }, "select * from business_time_blocks")).rows).toEqual([]);
    await expect(queryAs(db, { role: "anon" }, "select * from business_time_blocks")).rejects.toThrow(/permission denied/);
  });
});

describe("row-level security", () => {
  const owner = { role: "authenticated", userId: OWNER.id };
  const other = { role: "authenticated", userId: OTHER_OWNER.id };
  const anon = { role: "anon" };
  beforeEach(async () => {
    await book();
    await db.query("insert into business_closures (business_id, starts_on, ends_on) values ($1, $2, $2)", [BUSINESS.id, indiaDate(9)]);
  });

  it("stops owners changing what only the platform controls, but lets them edit their profile", async () => {
    const owner = { role: "authenticated", userId: OWNER.id };
    for (const change of ["is_active = true", "whatsapp_enabled = true", "plan = 'ai'", "whatsapp_instance = 'x'", "slug = 'taken'", `owner_id = '${OTHER_OWNER.id}'`]) {
      await expect(queryAs(db, owner, `update businesses set ${change} where id = $1`, [BUSINESS.id]), change).rejects.toThrow(/permission denied/);
    }
    await expect(queryAs(db, owner, "insert into businesses (owner_id, name, slug) values ($1, 'Mine', 'mine')", [OWNER.id])).rejects.toThrow(/permission denied/);
    await expect(queryAs(db, owner, "delete from businesses where id = $1", [BUSINESS.id])).rejects.toThrow(/permission denied/);
    await expect(queryAs(db, owner, "insert into platform_admins (user_id) values ($1)", [OWNER.id])).rejects.toThrow(/permission denied/);
    await expect(queryAs(db, owner, "select * from platform_admins")).rejects.toThrow(/permission denied/);
    await expect(queryAs(db, owner, "select * from platform_secrets")).rejects.toThrow(/permission denied/);
    expect((await queryAs(db, owner, "update businesses set name = 'Asha Clinic', address = 'Pune' where id = $1 returning id", [BUSINESS.id])).rows).toHaveLength(1);
  });

  it.each(["businesses", "appointments", "services", "business_booking_settings", "business_hours", "business_closures"])("hides %s from visitors", async (table) => {
    // Either no rows or no access at all, never data.
    const rows = await queryAs(db, anon, `select * from ${table}`).then((result: { rows: unknown[] }) => result.rows, (error: Error) => {
      expect(error.message).toMatch(/permission denied/);
      return [];
    });
    expect(rows).toEqual([]);
  });

  it("shows owners only their own appointments", async () => {
    expect((await queryAs(db, owner, "select * from appointments")).rows).toHaveLength(1);
    expect((await queryAs(db, other, "select * from appointments")).rows).toEqual([]);
  });

  it("keeps the reminder functions away from visitors and owners", async () => {
    for (const identity of [anon, owner]) {
      await expect(queryAs(db, identity, "select public.is_valid_reminder_secret('x')")).rejects.toThrow(/permission denied/);
      await expect(queryAs(db, identity, "select public.call_due_appointment_reminders()")).rejects.toThrow(/permission denied/);
    }
  });

  it("stops owners changing another business", async () => {
    const update = await queryAs(db, other, "update businesses set name = 'Taken' where id = $1 returning id", [BUSINESS.id]);
    expect(update.rows).toEqual([]);
    await expect(
      queryAs(db, other, "insert into business_closures (business_id, starts_on, ends_on) values ($1, '2030-01-01', '2030-01-01')", [BUSINESS.id]),
    ).rejects.toThrow(/row-level security/);
    await expect(
      queryAs(db, owner, "insert into services (business_id, name) values ($1, 'Injected')", [OTHER_BUSINESS.id]),
    ).rejects.toThrow(/row-level security/);
  });
});

describe("staff", () => {
  const addStaff = async (businessId = BUSINESS.id) =>
    (await db.query<{ id: string }>("insert into staff (business_id, name) values ($1, 'Dr Asha') returning id", [businessId])).rows[0].id;
  const bookWith = (staffId: string | null, start = "10:00", end = "10:30") => db.query<{ id: string }>(
    "insert into appointments (business_id, service_id, staff_id, customer_name, start_at, end_at, status) values ($1, $2, $3, 'Asha', $4, $5, 'confirmed') returning id",
    [BUSINESS.id, SERVICE.id, staffId, indiaTime(day, start), indiaTime(day, end)],
  );

  it("needs a person from this business once it has staff", async () => {
    const [asha, stranger] = [await addStaff(), await addStaff(OTHER_BUSINESS.id)];
    await expect(book()).rejects.toThrow(/Choose who/);
    await expect(bookWith(stranger)).rejects.toThrow(/appointments_staff_fkey/);
    await expect(bookWith(asha)).resolves.toBeDefined();
    await db.query("update staff set is_active = false where id = $1", [asha]);
    await expect(bookWith(asha, "11:00", "11:30")).rejects.toThrow(/staff member is not available/);
  });

  it("allows one booking at a time per person, and none beside a booking with nobody named", async () => {
    await book({ start: "12:00", end: "12:30" });
    const [asha, ravi] = [await addStaff(), await addStaff()];
    await bookWith(asha);
    await expect(bookWith(asha, "10:15", "10:45")).rejects.toThrow(/appointments_no_overlapping_active/);
    await expect(bookWith(ravi, "10:15", "10:45")).resolves.toBeDefined();
    await expect(bookWith(ravi, "12:15", "12:45")).rejects.toThrow(/overlaps another/);
  });

  it("is private to its owner, and goes with the business", async () => {
    const asha = await addStaff();
    await bookWith(asha);
    await db.query("insert into staff_hours (business_id, staff_id, day_of_week, start_time, end_time) values ($1, $2, 1, '09:00', '12:00')", [BUSINESS.id, asha]);
    for (const table of ["staff", "staff_hours"]) {
      expect((await queryAs(db, { role: "authenticated", userId: OWNER.id }, `select * from ${table}`)).rows).toHaveLength(1);
      expect((await queryAs(db, { role: "authenticated", userId: OTHER_OWNER.id }, `select * from ${table}`)).rows).toHaveLength(0);
      await expect(queryAs(db, { role: "anon" }, `select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
    await db.query("delete from businesses where id = $1", [BUSINESS.id]);
    expect((await db.query("select * from staff")).rows).toHaveLength(0);
  });
});

describe("the owner's name", () => {
  it("puts the owner in the team and gives them bookings without a name", async () => {
    const { rows } = await book();
    await db.query("update businesses set owner_name = 'Dr Meera' where id = $1", [BUSINESS.id]);
    const staff = await db.query("select name, is_owner, a.id from staff s left join appointments a on a.staff_id = s.id");
    expect(staff.rows).toEqual([{ name: "Dr Meera", is_owner: true, id: rows[0].id }]);
  });

  it("recognises an owner who is already in the team, and only their own business", async () => {
    await db.query("insert into staff (business_id, name) values ($1, 'dr meera'), ($1, 'Ravi')", [BUSINESS.id]);
    await queryAs(db, { role: "authenticated", userId: OWNER.id }, "update businesses set owner_name = 'Dr Meera'");
    expect((await db.query("select name, is_owner from staff order by is_owner desc")).rows).toEqual([{ name: "dr meera", is_owner: true }, { name: "Ravi", is_owner: false }]);
  });
});
