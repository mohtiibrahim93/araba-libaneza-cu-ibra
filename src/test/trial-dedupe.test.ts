import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DUPLICATE_CLOSED_STATUS,
  isOpenDuplicate,
  pickReusable,
  type DedupeRow,
} from "@/lib/trialDedupe";

const row = (p: Partial<DedupeRow>): DedupeRow => ({
  id: "a",
  form_type: "trial",
  email: "sami@example.test",
  lead_status: "incomplete",
  payment_status: "unpaid",
  created_at: "2026-12-12T11:40:00Z",
  ...p,
});

describe("reuse instead of insert", () => {
  it("reuses an open row with the same email (trimmed, any case) and form_type", () => {
    const r = pickReusable(
      [row({ id: "old", email: "  Sami@Example.TEST " })],
      "sami@example.test",
      "trial",
      [],
    );
    expect(r?.id).toBe("old");
  });

  it("reuses a 'new' row too, and picks the newest", () => {
    const r = pickReusable(
      [
        row({ id: "x", lead_status: "new", created_at: "2026-12-12T12:00:00Z" }),
        row({ id: "y", created_at: "2026-12-12T11:00:00Z" }),
      ],
      "sami@example.test",
      "trial",
      [],
    );
    expect(r?.id).toBe("x");
  });

  it("never reuses a row with a non-cancelled booking", () => {
    expect(
      pickReusable([row({ id: "b" })], "sami@example.test", "trial", [
        { registration_id: "b", status: "confirmed" },
      ]),
    ).toBeNull();
    expect(
      pickReusable([row({ id: "b" })], "sami@example.test", "trial", [
        { registration_id: "b", status: "cancelled" },
      ])?.id,
    ).toBe("b");
  });

  it("never reuses another form_type, an admin-set status or a paid row", () => {
    const e = "sami@example.test";
    expect(isOpenDuplicate(row({ form_type: "level_check" }), e, "trial", [])).toBe(false);
    expect(isOpenDuplicate(row({ lead_status: "contacted" }), e, "trial", [])).toBe(false);
    expect(isOpenDuplicate(row({ payment_status: "paid" }), e, "trial", [])).toBe(false);
    expect(isOpenDuplicate(row({ email: "other@example.test" }), e, "trial", [])).toBe(false);
  });

  it("the trial hook goes through the server function, not a browser insert", () => {
    const hook = readFileSync("src/hooks/useTrialRegistration.ts", "utf8");
    expect(hook).toContain("ensureTrialRegistration(");
    expect(hook).not.toContain('from("registrations")');
    expect(hook).toContain("if (registrationIdRef.current) return registrationIdRef.current;");
  });
});

describe("auto-close older duplicates after a booking", () => {
  const src = readFileSync("supabase/functions/booking-create/index.ts", "utf8");
  const block = src.slice(src.indexOf("One person, one trial lead"));

  it("uses the one shared copy of the rules, no second copy", () => {
    expect(src).toContain('from "../_shared/trial-dedupe.ts"');
    expect(block).toContain("isOpenDuplicate(r, reg.email, reg.form_type, bookings)");
    expect(block).toContain('.eq("form_type", reg.form_type)');
    expect(block).toContain('.lt("created_at", reg.created_at)');
    expect(block).not.toContain('r.payment_status !== "paid"');
    expect(readFileSync("src/lib/trialDedupe.ts", "utf8")).not.toContain("function isOpenDuplicate");
  });

  it("uses the closest closed status with the duplicate note", () => {
    expect(DUPLICATE_CLOSED_STATUS).toBe("not_suitable");
    expect(block).toContain("lead_status: DUPLICATE_CLOSED_STATUS");
    expect(block).toContain(
      "Închis automat: duplicat al înscrierii ${body.registration_id} din ${day}",
    );
  });
});
