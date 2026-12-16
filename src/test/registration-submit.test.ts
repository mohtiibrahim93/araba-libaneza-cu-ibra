import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadEdgeHandler, loadEdgeModule } from "./helpers/edge-handler";

/**
 * Audit F9: the registration form (group, private, kids) inserted into
 * `registrations` from the browser and checked reCAPTCHA only in the browser.
 * It now posts to the edge function registration-submit, which verifies the
 * token server-side, rate-limits per IP, takes only the columns a browser
 * insert may write, applies the checks the database skips for the service
 * role, inserts and returns only the id.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const COHORT = "11111111-2222-4333-8444-555555555555";
const valid = {
  form_type: "group",
  name: "Ana Pop",
  phone: "+40 712 345 678",
  email: "ana@example.test",
  center: null,
  format: "online",
  plan: "monthly",
  notes: "Nivel: A1 | Plată: abonament lunar",
  child_age: null,
  level: "A1",
  is_waitlist_deposit: false,
  referral_code: null,
  cohort_id: COHORT,
  kids_slot_id: null,
  quantity: 1,
  language: "ro",
  teaching_language: "ro",
  recaptchaToken: "tok",
};

type Cohort = Record<string, unknown> | null;

function setup(
  opts: {
    human?: boolean;
    allowed?: boolean;
    cohort?: Cohort;
    taken?: number;
    insertError?: unknown;
  } = {},
) {
  const inserts: Record<string, unknown>[] = [];
  const rateCalls: unknown[][] = [];
  const recaptcha = vi.fn(async (_o: { token: unknown; minScore: number }) =>
    opts.human === false
      ? { ok: false, status: 403, reason: "verification_failed" }
      : { ok: true, score: 0.9 },
  );
  const cohort: Cohort =
    opts.cohort === undefined
      ? {
          id: COHORT,
          is_active: true,
          form_type: "group",
          level: "A1",
          format: "online",
          status: "forming",
          max_seats: 6,
          start_date: "2099-01-01",
        }
      : opts.cohort;
  const db = {
    from: (table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data: table === "group_cohorts" ? cohort : null,
          error: null,
        }),
        insert: async (row: Record<string, unknown>) => {
          inserts.push({ table, ...row });
          return { error: opts.insertError ?? null };
        },
      };
      return q;
    },
    rpc: async (fn: string) => ({
      data: fn === "cohort_seats_taken" ? (opts.taken ?? 0) : null,
      error: null,
    }),
  };
  const handler = loadEdgeHandler(
    "supabase/functions/registration-submit/index.ts",
    {
      "https://esm.sh/@supabase/supabase-js@2.57.2": { createClient: () => db },
      "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
      "../_shared/rate-limit.ts": {
        getClientIp: () => "203.0.113.9",
        checkRateLimit: async (...a: unknown[]) => {
          rateCalls.push(a.slice(1));
          return opts.allowed ?? true;
        },
      },
      "../_shared/recaptcha-verify.ts": { verifyRecaptchaToken: recaptcha },
    },
    { RECAPTCHA_SECRET_KEY: "secret", SUPABASE_URL: "https://x.test" },
  );
  const call = (body: unknown) =>
    handler(
      new Request("https://x.test/functions/v1/registration-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  return { call, inserts, rateCalls, recaptcha };
}

describe("registration-submit", () => {
  it("verifies reCAPTCHA server-side, rate-limits per IP, inserts and returns only the id", async () => {
    const s = setup();
    const res = await s.call(valid);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["id"]);
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(s.recaptcha).toHaveBeenCalledWith(
      expect.objectContaining({
        secret: "secret",
        token: "tok",
        minScore: 0.5,
      }),
    );
    expect(s.rateCalls).toEqual([
      ["registration_insert:203.0.113.9", 10, 3600],
    ]);
    expect(s.inserts).toHaveLength(1);
    expect(s.inserts[0]).toMatchObject({
      table: "registrations",
      id: body.id,
      name: "Ana Pop",
      lead_status: "new",
      is_waitlist_deposit: false,
    });
    expect(s.inserts[0]).not.toHaveProperty("recaptchaToken");
  });

  it("refuses a missing or rejected reCAPTCHA token before touching the database", async () => {
    const s = setup({ human: false });
    const res = await s.call({ ...valid, recaptchaToken: undefined });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "recaptcha_failed" });
    expect(s.inserts).toHaveLength(0);
    expect(s.rateCalls).toHaveLength(0);
  });

  it("answers 429 over the limit", async () => {
    const s = setup({ allowed: false });
    const res = await s.call(valid);
    expect(res.status).toBe(429);
    expect(s.inserts).toHaveLength(0);
  });

  it("drops internal columns and a client id; never writes them", async () => {
    const s = setup();
    const res = await s.call({
      ...valid,
      id: "00000000-0000-4000-8000-000000000000",
      payment_status: "paid",
      seat_hold_until: "2099-01-01T00:00:00Z",
      student_id: "x",
      lead_status: "converted",
    });
    expect(res.status).toBe(400);
    const ok = await s.call({
      ...valid,
      id: "00000000-0000-4000-8000-000000000000",
      payment_status: "paid",
      seat_hold_until: "2099-01-01T00:00:00Z",
      student_id: "x",
    });
    expect(ok.status).toBe(200);
    const row = s.inserts[0]!;
    expect(row["id"]).not.toBe("00000000-0000-4000-8000-000000000000");
    for (const k of ["payment_status", "seat_hold_until", "student_id"])
      expect(row).not.toHaveProperty(k);
  });

  it.each([
    ["no letter in the name", { name: "1234" }],
    ["a bad phone", { phone: "12" }],
    ["a bad email", { email: "ana@" }],
    ["no format", { format: "" }],
    ["a long note", { notes: "x".repeat(2001) }],
    ["a quantity over 100", { quantity: 101 }],
    ["a deposit row outside the kids form", { is_waitlist_deposit: true }],
    ["another form type", { form_type: "trial" }],
    ["a bad cohort id", { cohort_id: "x" }],
  ])("refuses %s, as the row policy does", async (_label, patch) => {
    const s = setup();
    expect((await s.call({ ...valid, ...patch })).status).toBe(400);
    expect(s.inserts).toHaveLength(0);
  });

  it("accepts the waiting-list deposit choice on the kids form (owner, 16 Dec)", async () => {
    const s = setup();
    const res = await s.call({
      ...valid,
      form_type: "kids",
      level: null,
      cohort_id: null,
      child_age: "8",
      is_waitlist_deposit: true,
    });
    expect(res.status).toBe(200);
    expect(s.inserts[0]).toMatchObject({
      form_type: "kids",
      is_waitlist_deposit: true,
    });
  });

  it("refuses a non-boolean deposit flag", async () => {
    const s = setup();
    const res = await s.call({
      ...valid,
      form_type: "kids",
      level: null,
      cohort_id: null,
      is_waitlist_deposit: "yes",
    });
    expect(res.status).toBe(400);
  });

  it("keeps a private purchase incomplete and needs no group", async () => {
    const s = setup();
    const res = await s.call({
      ...valid,
      form_type: "private",
      level: null,
      cohort_id: null,
      quantity: 20,
      lead_status: "incomplete",
    });
    expect(res.status).toBe(200);
    expect(s.inserts[0]).toMatchObject({
      lead_status: "incomplete",
      quantity: 20,
    });
  });

  it("refuses a full, closed or mismatched group with the database's words", async () => {
    let s = setup({ taken: 6 });
    let res = await s.call(valid);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("group_full");

    s = setup({
      cohort: {
        id: COHORT,
        is_active: false,
        form_type: "group",
        level: "A1",
        format: "online",
        status: "forming",
        max_seats: 6,
        start_date: "2099-01-01",
      },
    });
    res = await s.call(valid);
    expect((await res.json()).error).toContain("selected group is unavailable");

    s = setup();
    res = await s.call({ ...valid, level: "A2" });
    expect((await res.json()).error).toContain("selected group is unavailable");
    expect(s.inserts).toHaveLength(0);
  });

  it("needs the early-start request for a group starting inside 14 days", async () => {
    const soon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const cohort = {
      id: COHORT,
      is_active: true,
      form_type: "group",
      level: "A1",
      format: "online",
      status: "forming",
      max_seats: 6,
      start_date: soon,
    };
    let s = setup({ cohort });
    let res = await s.call(valid);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("early_start_required");

    s = setup({ cohort });
    res = await s.call({
      ...valid,
      early_start_requested_at: "2000-01-01T00:00:00Z",
    });
    expect(res.status).toBe(200);
    expect(s.inserts[0]!["early_start_requested_at"]).not.toBe(
      "2000-01-01T00:00:00Z",
    );
  });

  it("hides the database's error text", async () => {
    const s = setup({ insertError: { message: "secret detail" } });
    const res = await s.call(valid);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "registration_failed" });
  });
});

describe("the allow-list matches the database trigger", () => {
  it("PUBLIC_REGISTRATION_COLUMNS is public_columns of 20261215020000", () => {
    const sql = read(
      "supabase/migrations/20261215020000_registrations_public_insert_columns.sql",
    );
    const sqlList = [
      ...sql
        .match(/public_columns constant text\[\] := array\[([^\]]*)\]/)![1]!
        .matchAll(/'(\w+)'/g),
    ].map((m) => m[1]);
    const mod = loadEdgeModule(
      "supabase/functions/_shared/public-registration.ts",
      {},
    ) as { PUBLIC_REGISTRATION_COLUMNS: string[] };
    expect([...mod.PUBLIC_REGISTRATION_COLUMNS]).toEqual(sqlList);
  });
});

describe("the form uses it", () => {
  const form = read("src/components/RegistrationFormSection.tsx");
  it("no longer inserts or verifies reCAPTCHA in the browser", () => {
    expect(form).not.toContain('from("registrations").insert(');
    expect(form).not.toContain('"verify-recaptcha"');
    expect(form).toContain('"registration-submit"');
    expect(form).toContain("{ ...registration, recaptchaToken }");
    expect(form).toContain('reason === "recaptcha_failed"');
  });
  it("still tells notify-registration with the id the server returned", () => {
    expect(form).toContain("const id = submitted.id;");
    expect(form).toContain(
      'supabase.functions.invoke("notify-registration", {\n        body: { registrationId: id, email: email || "" },',
    );
  });
});
