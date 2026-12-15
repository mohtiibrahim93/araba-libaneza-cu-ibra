import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  DUPLICATE_CLOSED_STATUS,
  isOpenDuplicate,
  pickReusable,
  type DedupeRow,
} from "../../supabase/functions/_shared/trial-dedupe";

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
        row({
          id: "x",
          lead_status: "new",
          created_at: "2026-12-12T12:00:00Z",
        }),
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
    expect(
      isOpenDuplicate(row({ form_type: "level_check" }), e, "trial", []),
    ).toBe(false);
    expect(
      isOpenDuplicate(row({ lead_status: "contacted" }), e, "trial", []),
    ).toBe(false);
    expect(
      isOpenDuplicate(row({ payment_status: "paid" }), e, "trial", []),
    ).toBe(false);
    expect(
      isOpenDuplicate(row({ email: "other@example.test" }), e, "trial", []),
    ).toBe(false);
  });

  it("the trial hook goes through the trial-registration edge function, not a browser insert", () => {
    const hook = readFileSync("src/hooks/useTrialRegistration.ts", "utf8");
    expect(hook).toContain('invoke<{ id?: string }>("trial-registration"');
    expect(hook).not.toContain('from("registrations")');
    expect(hook).toContain(
      "if (registrationIdRef.current?.email === emailKey)",
    );
  });
});

describe("auto-close older duplicates after a booking", () => {
  const src = readFileSync(
    "supabase/functions/booking-create/index.ts",
    "utf8",
  );
  const block = src.slice(src.indexOf("One person, one trial lead"));

  it("uses the one shared copy of the rules, no second copy", () => {
    expect(src).toContain('from "../_shared/trial-dedupe.ts"');
    expect(block).toContain(
      "isOpenDuplicate(r, reg.email, reg.form_type, bookings)",
    );
    expect(block).toContain('.eq("form_type", reg.form_type)');
    expect(block).toContain('.lt("created_at", reg.created_at)');
    expect(block).not.toContain('r.payment_status !== "paid"');
  });

  it("uses the closest closed status with the duplicate note", () => {
    expect(DUPLICATE_CLOSED_STATUS).toBe("not_suitable");
    expect(block).toContain("lead_status: DUPLICATE_CLOSED_STATUS");
    expect(block).toContain(
      "Închis automat: duplicat al înscrierii ${body.registration_id} din ${day}",
    );
  });
});

describe("the duplicate-trial rules exist in one place only", () => {
  const SHARED = "supabase/functions/_shared/trial-dedupe.ts";
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = join(dir, e.name);
      if (e.isDirectory()) return e.name === "node_modules" ? [] : files(p);
      return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)
        ? [p]
        : [];
    });

  it("no other source file defines them", () => {
    const offenders = [...files("src"), ...files("supabase/functions")]
      .filter((f) => f.replaceAll("\\", "/") !== SHARED)
      .filter((f) =>
        /function\s+(isOpenDuplicate|pickReusable|ilikeExact)\b|OPEN_LEAD_STATUSES\s*=/.test(
          readFileSync(f, "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("both users import the shared file", () => {
    for (const f of [
      "supabase/functions/booking-create/index.ts",
      "supabase/functions/trial-registration/index.ts",
    ])
      expect(readFileSync(f, "utf8"), f).toContain(
        'from "../_shared/trial-dedupe.ts"',
      );
  });

  it("the old website copies are gone", () => {
    for (const f of [
      "src/lib/trialDedupe.ts",
      "src/lib/trialRegistration.server.ts",
      "src/lib/trialRegistration.functions.ts",
    ])
      expect(existsSync(f), f).toBe(false);
  });
});

describe("trial-registration never overwrites someone else's lead", () => {
  const fn = readFileSync(
    "supabase/functions/trial-registration/index.ts",
    "utf8",
  );
  it("returns the reused id without changing even an empty contact field", () => {
    const reuse = fn.slice(
      fn.indexOf("if (reuse)"),
      fn.indexOf("const id = crypto.randomUUID()", fn.indexOf("if (reuse)")),
    );
    expect(reuse).toContain("return json({ id: reuse.id })");
    expect(reuse).not.toContain(".update(");
    expect(reuse).not.toContain("fill.name");
    expect(reuse).not.toContain("fill.phone");
  });
});

describe("service-role inserts skip the per-IP registration trigger", () => {
  it("the latest trigger definition lets service_role through", () => {
    const m = readFileSync(
      "supabase/migrations/20261214223000_registration_rate_limit_skip_service_role.sql",
      "utf8",
    );
    expect(m).toContain("IF auth.role() = 'service_role' THEN");
    expect(m).toContain("'registration_insert:' || v_ip, 10, 3600");
  });
});
