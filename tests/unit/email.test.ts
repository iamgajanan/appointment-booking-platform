import { beforeEach, expect, it, vi } from "vitest";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAppointmentEmail, sendOwnerChangeEmail } from "@/lib/notifications/email";

vi.mock("@/lib/monitoring/report-failure", () => ({ reportFailure: vi.fn() }));

const input = {
  customerName: "<script>alert(1)</script>",
  customerEmail: "asha@example.com",
  businessName: "Asha & Sons",
  serviceName: "Consultation",
  startAt: "2027-03-10T03:30:00Z",
  endAt: "2027-03-10T04:00:00Z",
  status: "confirmed",
};

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "test-key");
  vi.stubEnv("RESEND_FROM_EMAIL", "bookings@example.com");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("sends an escaped email with the time in India", async () => {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  expect(await sendAppointmentEmail(input)).toEqual({ sent: true, skipped: false });

  const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
  expect(body).toMatchObject({ to: ["asha@example.com"], subject: expect.stringMatching(/^Asha & Sons: Appointment Confirmed – 10 Mar, 9:00\sam$/i) });
  expect(body.html).not.toContain("<script>");
  expect(body.html).toContain("Asha &amp; Sons");
  expect(body.html).toMatch(/9:00\sam/i);
});

it.each([
  ["confirmed", "Your appointment with <strong>Asha &amp; Sons</strong> is <strong>confirmed</strong>."],
  ["reminder", "This is a reminder of your upcoming appointment with <strong>Asha &amp; Sons</strong>."],
])("words a %s email correctly", async (status, sentence) => {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  await sendAppointmentEmail({ ...input, status });
  expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string).html).toContain(sentence);
});

async function getSentHtml(send: () => Promise<unknown>) {
  const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  await send();
  return JSON.parse(fetchMock.mock.calls[0][1]?.body as string).html as string;
}

it("shows the time in the business's timezone", async () => {
  expect(await getSentHtml(() => sendAppointmentEmail({ ...input, timezone: "Asia/Dubai" }))).toMatch(/7:30\sam/i);
});

it("offers the change link only while the appointment is ahead", async () => {
  const manageUrl = "https://app.example.com/manage/token";
  expect(await getSentHtml(() => sendAppointmentEmail({ ...input, manageUrl, status: "reminder" }))).toContain(manageUrl);
  expect(await getSentHtml(() => sendAppointmentEmail({ ...input, manageUrl, status: "cancelled" }))).not.toContain(manageUrl);
});

it("tells the owner both times when a customer reschedules, with the name escaped", async () => {
  const html = await getSentHtml(() => sendOwnerChangeEmail({
    ownerEmail: "owner@example.com", businessName: "Asha", customerName: "<b>Eve</b>", change: "rescheduled",
    startAt: "2027-03-11T03:30:00Z", previousStartAt: "2027-03-10T03:30:00Z",
  }));
  expect(html).not.toContain("<b>Eve</b>");
  expect(html).toContain("11 March 2027");
  expect(html).toContain("10 March 2027");
});

it("tells the owner about a new booking, with the customer's contact details escaped", async () => {
  const html = await getSentHtml(() => sendOwnerChangeEmail({
    ownerEmail: "owner@example.com", businessName: "Asha", customerName: "Eve", change: "booked",
    startAt: "2027-03-11T03:30:00Z", customerPhone: "+91 98765 43210", customerEmail: "<i>eve</i>@example.com",
  }));
  expect(html).toContain("booked an appointment on your booking page");
  expect(html).toContain("+91 98765 43210");
  expect(html).not.toContain("<i>");
});

it("skips when there is no recipient or no configuration", async () => {
  expect(await sendAppointmentEmail({ ...input, customerEmail: null })).toEqual({ sent: false, skipped: true });
  vi.stubEnv("RESEND_API_KEY", "");
  expect(await sendAppointmentEmail(input)).toEqual({ sent: false, skipped: true });
});

it("reports provider and network failures without throwing", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
  expect(await sendAppointmentEmail(input)).toEqual({ sent: false, skipped: false });
  expect(reportFailure).toHaveBeenLastCalledWith("Send appointment email", { code: 500 });
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
  expect(await sendAppointmentEmail(input)).toEqual({ sent: false, skipped: false });
  expect(reportFailure).toHaveBeenLastCalledWith("Send appointment email", { error: expect.any(Error) });
});
