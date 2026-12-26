import { beforeEach, describe, expect, it, vi } from "vitest";
import { getChangeBlock } from "@/lib/booking/change-rules";
import { createManageToken, getManageUrl, readManageToken } from "@/lib/booking/manage-link";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
beforeEach(() => vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "secret"));

describe("manage tokens", () => {
  it("round-trips a genuine token", () => {
    expect(readManageToken(createManageToken(id))).toBe(id);
  });

  it("rejects forged, swapped and malformed tokens", () => {
    const [, signature] = createManageToken(id).split(".");
    for (const token of [id, `${id}.`, `${id}.${"A".repeat(43)}`, `${otherId}.${signature}`, `${id}.${signature}.x`, `nope.${signature}`, ""]) {
      expect(readManageToken(token), token).toBeNull();
    }
  });

  it("rejects tokens signed with another key", () => {
    const token = createManageToken(id);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "different");
    expect(readManageToken(token)).toBeNull();
  });

  it("uses the production address in emails, whichever address was called", () => {
    const request = new Request("https://preview.example.com/api");
    expect(getManageUrl(id, request)).toMatch(/^https:\/\/preview\.example\.com\/manage\//);
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "appointly.example.com");
    expect(getManageUrl(id, request)).toMatch(/^https:\/\/appointly\.example\.com\/manage\//);
  });
});

describe("getChangeBlock", () => {
  const now = Date.parse("2027-03-10T10:00:00Z");
  const at = (start_at: string, status = "confirmed") => getChangeBlock({ start_at, status }, 2, now);

  it("follows the business's notice period exactly", () => {
    expect(at("2027-03-10T12:00:00Z")).toBeNull();
    expect(at("2027-03-10T11:59:59Z")).toBe("too-late");
    expect(getChangeBlock({ start_at: "2027-03-10T10:01:00Z", status: "pending" }, 0, now)).toBeNull();
  });

  it("blocks finished appointments", () => {
    expect(at("2027-03-10T10:00:00Z")).toBe("started");
    expect(at("2027-03-12T10:00:00Z", "cancelled")).toBe("cancelled");
    expect(at("2027-03-12T10:00:00Z", "completed")).toBe("completed");
  });
});
