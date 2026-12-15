import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { loadEdgeHandler, loadEdgeModule } from "./helpers/edge-handler";
import {
  buildEnrolment,
  type AccountCohortRow,
  type AccountRegistrationRow,
} from "@/lib/myAccount";
import { forceDeleteWarnings } from "@/components/admin/ForceDeleteDialog";
import { catchUpFeeSummary } from "@/components/admin/CatchUpFee";
import {
  CATCH_UP_FEE_BANI,
  CATCH_UP_FEE_LEI,
} from "../../supabase/functions/_shared/prices";
import {
  CATCH_UP_FEE_LABELS,
  catchUpActionError,
  catchUpFromFilter,
  catchUpPaymentCheck,
} from "../../supabase/functions/_shared/catch-up-fee";
import { moneyReceived } from "../../supabase/functions/_shared/money-received";
import { groupMonths } from "../../supabase/functions/_shared/group-months";

/**
 * The catch-up fee (owner, 2 Dec 2026): a group student who misses lessons
 * without a good reason pays 200 lei once, by card in "Contul meu" or in
 * cash / by transfer to the owner; absences with a good reason are made up
 * free. It is not a payment_status value and never changes payment_status or
 * the months.
 *
 * The handlers run for real here, with Stripe and the database stubbed; the
 * ownership check is the real one.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-02-20T10:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

type Row = Record<string, unknown>;
type Write = { table: string; op: string; value?: Row; filters: string[] };

/** PostgREST's or=(a.is.null,a.eq.x,a.neq.y), for the filters the code uses. */
function orFilter(expr: string) {
  const parts = expr.split(",").map((p) => {
    const [col, op, ...rest] = p.split(".");
    return { col: col!, op: op!, val: rest.join(".") };
  });
  return (r: Row) =>
    parts.some(({ col, op, val }) => {
      const v = r[col] ?? null;
      if (op === "is") return val === "null" ? v === null : String(v) === val;
      if (op === "eq") return v !== null && String(v) === val;
      if (op === "neq") return v !== null && String(v) !== val;
      return false;
    });
}

/** A small in-memory database with the calls these handlers make. */
function fakeDb(
  tables: Record<string, Row[]>,
  opts: {
    failInsert?: string;
    user?: { email: string; confirmed?: boolean } | null;
  } = {},
) {
  const writes: Write[] = [];
  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    const tags: string[] = [];
    let op = "select";
    let value: Row | undefined;
    const rows = () =>
      (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
    const result = async () => {
      if (op === "insert") {
        if (opts.failInsert === table)
          return { data: null, error: { code: "XX000", message: "down" } };
        const list = (tables[table] ??= []);
        if (
          value!["stripe_ref"] &&
          list.some((r) => r["stripe_ref"] === value!["stripe_ref"])
        )
          return { data: null, error: { code: "23505" } };
        list.push({ ...value! });
        writes.push({ table, op, value: value!, filters: tags });
        return { data: null, error: null };
      }
      if (op === "update") {
        const hit = rows();
        for (const r of hit) Object.assign(r, value);
        writes.push({ table, op, value: value!, filters: [...tags] });
        return { data: hit.map((r) => ({ id: r["id"] })), error: null };
      }
      if (op === "delete") {
        writes.push({ table, op, filters: [...tags] });
        return { data: null, error: null };
      }
      // A copy, as a real read is: a later update does not change it.
      return { data: rows().map((r) => ({ ...r })), error: null };
    };
    const q: any = {
      select: () => q,
      insert: (v: Row) => ((op = "insert"), (value = v), q),
      update: (v: Row) => ((op = "update"), (value = v), q),
      delete: () => ((op = "delete"), q),
      upsert: (v: Row) => ({
        select: async () => ({ data: [{ id: v["id"] }], error: null }),
      }),
      eq: (k: string, v: unknown) => (
        filters.push((r) => r[k] === v),
        tags.push(`${k}=${v}`),
        q
      ),
      in: (k: string, vs: unknown[]) => (
        filters.push((r) => vs.includes(r[k])),
        tags.push(`${k} in`),
        q
      ),
      or: (expr: string) => (
        filters.push(orFilter(expr)),
        tags.push(`or(${expr})`),
        q
      ),
      is: (k: string, v: unknown) => (
        filters.push((r) => (r[k] ?? null) === v),
        q
      ),
      not: () => q,
      limit: () => q,
      order: () => q,
      maybeSingle: async () => {
        const r = await result();
        return {
          data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
          error: r.error,
        };
      },
      then: (ok: (v: unknown) => void, bad: (e: unknown) => void) =>
        result().then(ok, bad),
    };
    return q;
  };
  const auth = {
    getUser: async () => ({
      data: {
        user: opts.user
          ? {
              email: opts.user.email,
              email_confirmed_at:
                opts.user.confirmed === false ? null : "2026-11-01T00:00:00Z",
              is_anonymous: false,
            }
          : null,
      },
      error: opts.user ? null : { message: "no session" },
    }),
  };
  return { db: { from, auth }, writes, tables };
}

const REG = "11111111-2222-4333-8444-555555555555";
const baseTables = (over: Row = {}): Record<string, Row[]> => ({
  registrations: [
    {
      id: REG,
      name: "Ana Exemplu",
      form_type: "group",
      payment_status: "paid",
      email: "student@example.test",
      canceled_at: null,
      anonymized_at: null,
      months_total: 4,
      months_paid: 2,
      catch_up_fee_status: "owed",
      ...over,
    },
  ],
  registration_payments: [
    {
      registration_id: REG,
      kind: "month",
      method: "card_online",
      amount_lei: 1000,
      paid_at: "2027-02-01T10:00:00Z",
      month_from: 1,
      month_to: 2,
      stripe_ref: "in_signup",
    },
  ],
  cancellation_requests: [],
  audit_logs: [],
});

// ---------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------
describe("the fee and its rules", () => {
  it("is 200 lei, a named price beside the others", () => {
    expect(CATCH_UP_FEE_LEI).toBe(200);
    expect(CATCH_UP_FEE_BANI).toBe(20000);
    expect(read("supabase/functions/_shared/prices.ts")).toContain(
      "export const CATCH_UP_FEE_LEI = 200;",
    );
    expect(CATCH_UP_FEE_LABELS.owed).toBe("Recuperare 200 lei de plătit");
  });

  it("can be paid by card only while owed, on a group course, by a student still in it", () => {
    const reg = {
      form_type: "group",
      payment_status: "paid",
      catch_up_fee_status: "owed",
    };
    expect(catchUpPaymentCheck(reg)).toEqual({ ok: true, amountBani: 20000 });
    for (const status of [null, "paid", "waived", "refunded"])
      expect(
        catchUpPaymentCheck({ ...reg, catch_up_fee_status: status }),
      ).toEqual({ ok: false, reason: "not_owed" });
    expect(catchUpPaymentCheck({ ...reg, form_type: "private" })).toEqual({
      ok: false,
      reason: "not_group",
    });
    for (const out of [
      { canceled_at: "2027-02-01T10:00:00Z" },
      { payment_status: "refunded" },
      { anonymized_at: "2027-02-01T10:00:00Z" },
    ])
      expect(catchUpPaymentCheck({ ...reg, ...out })).toEqual({
        ok: false,
        reason: "withdrawn",
      });
  });

  it("the owner's actions start only from the right states", () => {
    expect(catchUpActionError("mark", null)).toBeNull();
    expect(catchUpActionError("mark", "waived")).toBeNull();
    expect(catchUpActionError("mark", "refunded")).toBeNull();
    expect(catchUpActionError("mark", "owed")).toMatch(/deja marcată/);
    expect(catchUpActionError("mark", "paid")).toMatch(/deja plătită/);
    for (const action of ["cancel", "record"] as const) {
      expect(catchUpActionError(action, "owed")).toBeNull();
      expect(catchUpActionError(action, null)).toMatch(/nu e marcată/);
      expect(catchUpActionError(action, "paid")).toMatch(/deja plătită/);
    }
    expect(catchUpFromFilter("mark")).toBe(
      "catch_up_fee_status.is.null,catch_up_fee_status.eq.waived,catch_up_fee_status.eq.refunded",
    );
    expect(catchUpFromFilter("record")).toBe("catch_up_fee_status.eq.owed");
  });

  it("counts as money received: its row, or a paid status without one", () => {
    const row = { kind: "catch_up", method: "cash", amount_lei: 200 };
    expect(moneyReceived({ payment_status: "unpaid" }, [row])).toMatchObject({
      blocked: true,
      receivedLei: 200,
      reasons: ["payments"],
    });
    expect(
      moneyReceived(
        { payment_status: "unpaid", catch_up_fee_status: "paid" },
        [],
      ).reasons,
    ).toEqual(["catch_up_fee"]);
    for (const catch_up_fee_status of ["owed", "waived", null])
      expect(
        moneyReceived({ payment_status: "unpaid", catch_up_fee_status }, [])
          .blocked,
      ).toBe(false);
    expect(
      forceDeleteWarnings([
        {
          id: "r",
          name: "x",
          blocked: true,
          block_reasons: ["catch_up_fee"],
        } as never,
      ]),
    ).toContain("A plătit taxa de recuperare.");
  });

  it("covers no month: the months and their verdict are the same with or without it", () => {
    const months = [
      {
        kind: "month",
        method: "cash",
        amount_lei: 500,
        paid_at: "2027-01-09T10:00:00Z",
        month_from: 1,
        month_to: 1,
      },
    ];
    const fee = {
      kind: "catch_up",
      method: "card_online",
      amount_lei: 200,
      paid_at: "2027-02-10T10:00:00Z",
      month_from: null,
      month_to: null,
    };
    const without = groupMonths({
      total: 4,
      startDate: "2027-01-09",
      rows: months,
      today: "2027-02-20",
    });
    const withFee = groupMonths({
      total: 4,
      startDate: "2027-01-09",
      rows: [...months, fee],
      today: "2027-02-20",
    });
    expect(withFee).toEqual(without);
  });
});

// ---------------------------------------------------------------------------
// The database
// ---------------------------------------------------------------------------
describe("the migration", () => {
  const name = readdirSync(resolve(process.cwd(), "supabase/migrations")).find(
    (f) => f.endsWith("_catch_up_fee.sql"),
  );

  it("lives in supabase/migrations, named by its time, after the ones before it", () => {
    expect(name).toBe("20261202120000_catch_up_fee.sql");
    if (!name) throw new Error("Catch-up fee migration is missing");
    const all = readdirSync(resolve(process.cwd(), "supabase/migrations"))
      .filter((f) => /^\d{14}_[a-z0-9_]+\.sql$/.test(f))
      .sort();
    // It came after every migration that existed when it was written; later
    // migrations may follow it.
    expect(all).toContain(name);
    expect(all.indexOf(name)).toBeGreaterThan(
      all.indexOf("20261130120000_rename_january_2027_group_slug.sql"),
    );
    expect(existsSync(resolve(process.cwd(), "drizzle/migrations"))).toBe(
      false,
    );
  });

  it("adds the fee's own state and allows a payment row of kind catch_up with no months", () => {
    const sql = read(`supabase/migrations/${name}`);
    expect(sql).toContain("add column if not exists catch_up_fee_status text");
    expect(sql).toMatch(
      /catch_up_fee_status in \('owed', 'paid', 'waived', 'refunded'\)/,
    );
    expect(sql).toContain(
      "check (kind in ('month', 'full', 'credit', 'catch_up'))",
    );
    expect(sql).toMatch(/kind <> 'catch_up'[\s\S]*month_from is null/);
    // payment_status keeps its own vocabulary: no constraint on it here.
    expect(sql).not.toMatch(/alter[^;]*payment_status/i);
  });
});

// ---------------------------------------------------------------------------
// create-catch-up-payment
// ---------------------------------------------------------------------------
type Intent = Row & { id: string; status: string; metadata?: Row };

function prepare(
  tables: Record<string, Row[]>,
  opts: Parameters<typeof fakeDb>[1] = {},
  existing: Intent[] = [],
) {
  const { db, writes } = fakeDb(tables, opts);
  const created: Array<{ params: Row; options: Row }> = [];
  const cancelled: string[] = [];
  const stripeCalls: string[] = [];
  class FakeStripe {
    customers = {
      list: async () => (
        stripeCalls.push("customers.list"),
        { data: [{ id: "cus_1" }] }
      ),
      create: async () => ({ id: "cus_new" }),
    };
    paymentIntents = {
      list: async () => (stripeCalls.push("pi.list"), { data: existing }),
      cancel: async (id: string) => (cancelled.push(id), {}),
      create: async (params: Row, options: Row) => {
        created.push({ params, options });
        return {
          id: "pi_new",
          client_secret: "pi_new_secret",
          status: "requires_payment_method",
          ...params,
        };
      },
    };
  }
  let handler!: (req: Request) => Promise<Response>;
  loadEdgeHandler(
    "supabase/functions/create-catch-up-payment/index.ts",
    {
      "https://deno.land/std@0.190.0/http/server.ts": {
        serve: (fn: typeof handler) => {
          handler = fn;
        },
      },
      "https://esm.sh/stripe@18.5.0": { default: FakeStripe },
      "https://esm.sh/@supabase/supabase-js@2.57.2": { createClient: () => db },
      "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
      // The real withdrawal check and the real ownership check.
      "../_shared/group-enrolment.ts": loadEdgeModule(
        "supabase/functions/_shared/group-enrolment.ts",
        {},
      ),
      "../_shared/verified-registration-owner.ts": loadEdgeModule(
        "supabase/functions/_shared/verified-registration-owner.ts",
        {},
      ),
    },
    { STRIPE_SECRET_KEY: "sk_test", STRIPE_PUBLISHABLE_KEY: "pk_test_x" },
  );
  const call = async (body: unknown, signedIn = true) => {
    const res = await handler(
      new Request("https://example.test/create-catch-up-payment", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(signedIn ? { authorization: "Bearer token" } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, body: (await res.json()) as Row };
  };
  return { call, created, cancelled, stripeCalls, writes };
}

const student = { user: { email: "Student@Example.test" } };

describe("paying the fee by card (create-catch-up-payment)", () => {
  it("prepares one payment of 200 lei, marked as the catch-up fee, in the page's language", async () => {
    const t = prepare(baseTables(), student);
    const out = await t.call({ registrationId: REG, lang: "en" });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({
      clientSecret: "pi_new_secret",
      amount: 20000,
      currency: "ron",
      publishableKey: "pk_test_x",
    });
    expect(t.created).toHaveLength(1);
    expect(t.created[0]!.params).toMatchObject({
      amount: 20000,
      currency: "ron",
      customer: "cus_1",
      receipt_email: "student@example.test",
      description: "Catch-up for missed lessons",
      metadata: {
        purpose: "catch_up_fee",
        course_type: "group",
        registration_id: REG,
      },
    });
    expect(String(t.created[0]!.options["idempotencyKey"])).toMatch(
      new RegExp(`^cu_${REG}_20000_\\d+$`),
    );
    const ro = prepare(baseTables(), student);
    await ro.call({ registrationId: REG });
    expect(ro.created[0]!.params["description"]).toBe(
      "Recuperarea lecțiilor pierdute",
    );
  });

  it("writes nothing: payment_status, the months and the fee's state are the webhook's", async () => {
    const t = prepare(baseTables(), student);
    await t.call({ registrationId: REG });
    expect(t.writes).toEqual([]);
    const src = read("supabase/functions/create-catch-up-payment/index.ts");
    expect(src).not.toMatch(/\.update\(|\.insert\(|\.upsert\(|\.delete\(/);
  });

  it("is only for the student, signed in with the sign-up's own confirmed address", async () => {
    for (const t of [
      prepare(baseTables(), { user: null }),
      prepare(baseTables(), { user: { email: "other@example.test" } }),
      prepare(baseTables(), {
        user: { email: "student@example.test", confirmed: false },
      }),
    ]) {
      const out = await t.call({ registrationId: REG });
      expect(out.status).toBe(404);
      expect(t.stripeCalls).toEqual([]);
      expect(t.created).toEqual([]);
    }
    const noHeader = prepare(baseTables(), student);
    expect((await noHeader.call({ registrationId: REG }, false)).status).toBe(
      404,
    );
  });

  it("says why when there is nothing to pay, and charges nothing", async () => {
    const cases: Array<[string, Row]> = [
      ["not_owed", { catch_up_fee_status: null }],
      ["not_owed", { catch_up_fee_status: "paid" }],
      ["not_owed", { catch_up_fee_status: "waived" }],
      ["withdrawn", { canceled_at: "2027-02-01T10:00:00Z" }],
      ["withdrawn", { payment_status: "refunded" }],
      ["not_group", { form_type: "private" }],
    ];
    for (const [code, over] of cases) {
      const t = prepare(baseTables(over), student);
      const out = await t.call({ registrationId: REG });
      expect([code, out.status, out.body["code"]]).toEqual([code, 409, code]);
      expect(t.created).toEqual([]);
    }
  });

  it("a sign-up withdrawn from 'Contul meu' cannot pay it", async () => {
    for (const kind of ["withdrawal", "cancellation"]) {
      const tables = baseTables();
      tables["cancellation_requests"] = [{ registration_id: REG, kind }];
      const t = prepare(tables, student);
      const out = await t.call({ registrationId: REG });
      expect(out.status).toBe(409);
      expect(out.body["code"]).toBe("withdrawn");
      expect(String(out.body["error"])).toContain("Ai cerut retragerea");
      expect(t.created).toEqual([]);
      expect(t.stripeCalls).toEqual([]);
    }
  });

  it("never a second open payment: hands back the open one and closes others", async () => {
    const meta = { purpose: "catch_up_fee", registration_id: REG };
    const t = prepare(baseTables(), student, [
      {
        id: "pi_open",
        status: "requires_payment_method",
        amount: 20000,
        currency: "ron",
        client_secret: "pi_open_secret",
        created: 1800000000,
        metadata: meta,
      },
      {
        id: "pi_open_twice",
        status: "requires_action",
        amount: 20000,
        currency: "ron",
        client_secret: "x",
        created: 1799000000,
        metadata: meta,
      },
      {
        id: "pi_month",
        status: "requires_payment_method",
        amount: 50000,
        currency: "ron",
        client_secret: "y",
        created: 1799000000,
        metadata: { purpose: "group_month", registration_id: REG, month: "3" },
      },
      {
        id: "pi_someone_else",
        status: "requires_payment_method",
        amount: 20000,
        currency: "ron",
        client_secret: "z",
        created: 1799000000,
        metadata: { purpose: "catch_up_fee", registration_id: "another" },
      },
    ]);
    const out = await t.call({ registrationId: REG });
    expect(out.body).toMatchObject({
      clientSecret: "pi_open_secret",
      paymentIntentId: "pi_open",
    });
    expect(t.created).toEqual([]);
    // Only this fee's own duplicate is closed; a month payment and another
    // student's fee are left alone.
    expect(t.cancelled).toEqual(["pi_open_twice"]);
  });

  it("does not charge twice while a payment that went through is being recorded", async () => {
    const now = Math.floor(Date.now() / 1000);
    const paid: Intent = {
      id: "pi_paid",
      status: "succeeded",
      amount: 20000,
      currency: "ron",
      created: now - 60,
      metadata: { purpose: "catch_up_fee", registration_id: REG },
    };
    const t = prepare(baseTables(), student, [paid]);
    const out = await t.call({ registrationId: REG });
    expect([out.status, out.body["code"]]).toEqual([409, "processing"]);
    expect(t.created).toEqual([]);
  });

  it("refuses anything that is not a sign-up id", async () => {
    const t = prepare(baseTables(), student);
    for (const body of [{}, { registrationId: 7 }, { registrationId: "abc" }])
      expect((await t.call(body)).status).toBe(400);
  });

  it("checks the caller itself, like the other payment functions", () => {
    expect(read("supabase/config.toml")).toMatch(
      /\[functions\.create-catch-up-payment\][^[]*verify_jwt = false/,
    );
  });
});

// ---------------------------------------------------------------------------
// stripe-webhook
// ---------------------------------------------------------------------------
function webhook(
  event: Row,
  tables: Record<string, Row[]>,
  opts: Parameters<typeof fakeDb>[1] = {},
  intents: Record<string, Row | Error> = {},
) {
  const { db, writes } = fakeDb(tables, opts);
  class FakeStripe {
    webhooks = { constructEventAsync: async () => event };
    paymentIntents = {
      retrieve: async (id: string) => {
        const found = intents[id];
        if (found instanceof Error) throw found;
        return found ?? { id };
      },
    };
    checkout = { sessions: { list: async () => ({ data: [] }) } };
    invoices = {};
    setupIntents = {};
    subscriptions = {};
  }
  let handler!: (req: Request) => Promise<Response>;
  loadEdgeHandler(
    "supabase/functions/stripe-webhook/index.ts",
    {
      "https://deno.land/std@0.190.0/http/server.ts": {
        serve: (fn: typeof handler) => {
          handler = fn;
        },
      },
      "https://esm.sh/stripe@18.5.0": { default: FakeStripe },
      "https://esm.sh/@supabase/supabase-js@2.57.2": { createClient: () => db },
      "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
      "../_shared/managed-email.ts": {
        sendTemplateEmail: async () => {
          throw new Error("the catch-up fee emails no one");
        },
      },
      "../_shared/private-series.ts": { privateLessonStarts: () => [] },
      "../_shared/group-holds.ts": { flagOverCapacity: async () => false },
    },
    { STRIPE_SECRET_KEY: "sk_test", STRIPE_WEBHOOK_SECRET: "whsec" },
  );
  return handler(
    new Request("https://example.test/stripe-webhook", {
      method: "POST",
      headers: { "stripe-signature": "sig" },
      body: "{}",
    }),
  ).then((res) => ({ status: res.status, writes }));
}

const feeIntent = {
  id: "pi_fee",
  amount: 20000,
  amount_received: 20000,
  metadata: { purpose: "catch_up_fee", registration_id: REG },
};
const succeeded = {
  id: "evt_fee",
  type: "payment_intent.succeeded",
  created: 1802426400, // 2027-02-12T10:00:00Z
  data: { object: feeIntent },
};

describe("the webhook records a card payment of the fee, and nothing else", () => {
  it("one 'catch_up' row, Card online, no months; the fee is paid; payment_status and the months untouched", async () => {
    const tables = baseTables();
    const out = await webhook(succeeded, tables);
    expect(out.status).toBe(200);
    const inserted = out.writes.filter((w) => w.op === "insert");
    expect(inserted).toEqual([
      {
        table: "registration_payments",
        op: "insert",
        filters: [],
        value: {
          registration_id: REG,
          kind: "catch_up",
          method: "card_online",
          amount_lei: 200,
          recorded_by: "stripe",
          paid_at: "2027-02-12T10:00:00.000Z",
          month_from: null,
          month_to: null,
          stripe_ref: "pi_fee",
        },
      },
    ]);
    const onSignUp = out.writes.filter((w) => w.table === "registrations");
    expect(onSignUp.map((w) => w.value)).toEqual([
      {
        catch_up_fee_status: "paid",
        catch_up_fee_paid_at: "2027-02-12T10:00:00.000Z",
      },
    ]);
    const reg = tables["registrations"]![0]!;
    expect(reg).toMatchObject({
      payment_status: "paid",
      months_paid: 2,
      catch_up_fee_status: "paid",
    });
  });

  it("records nothing twice when Stripe sends the event again", async () => {
    const tables = baseTables();
    await webhook(succeeded, tables);
    const again = await webhook({ ...succeeded, id: "evt_again" }, tables);
    expect(again.status).toBe(200);
    expect(again.writes.filter((w) => w.op === "insert")).toEqual([]);
    expect(
      tables["registration_payments"]!.filter((r) => r["kind"] === "catch_up"),
    ).toHaveLength(1);
  });

  it("money that came after the owner cancelled the mark is still recorded", async () => {
    const tables = baseTables({ catch_up_fee_status: "waived" });
    await webhook(succeeded, tables);
    expect(tables["registrations"]![0]!["catch_up_fee_status"]).toBe("paid");
    expect(
      tables["registration_payments"]!.some(
        (r) => r["stripe_ref"] === "pi_fee",
      ),
    ).toBe(true);
  });

  it("asks Stripe to send it again when the payment could not be written", async () => {
    const out = await webhook(succeeded, baseTables(), {
      failInsert: "registration_payments",
    });
    expect(out.status).toBe(500);
    expect(
      out.writes.some((w) => w.table === "stripe_events" && w.op === "delete"),
    ).toBe(true);
    expect(out.writes.filter((w) => w.table === "registrations")).toEqual([]);
  });

  it("a declined fee payment leaves the sign-up as it is", async () => {
    const out = await webhook(
      {
        id: "evt_f",
        type: "payment_intent.payment_failed",
        data: { object: feeIntent },
      },
      baseTables(),
    );
    expect(out.status).toBe(200);
    expect(out.writes.filter((w) => w.table === "registrations")).toEqual([]);
  });

  it("a refunded fee reads 'refunded'; the sign-up stays paid, its refund columns untouched", async () => {
    const tables = baseTables({
      catch_up_fee_status: "paid",
      catch_up_fee_paid_at: "2027-02-12T10:00:00.000Z",
    });
    tables["registration_payments"]!.push({
      registration_id: REG,
      kind: "catch_up",
      method: "card_online",
      amount_lei: 200,
      paid_at: "2027-02-12T10:00:00.000Z",
      month_from: null,
      month_to: null,
      stripe_ref: "pi_fee",
    });
    const out = await webhook(
      {
        id: "evt_r",
        type: "charge.refunded",
        created: 1802426400,
        data: {
          object: {
            id: "ch_1",
            payment_intent: "pi_fee",
            amount: 20000,
            amount_refunded: 20000,
          },
        },
      },
      tables,
      {},
      { pi_fee: feeIntent },
    );
    expect(out.status).toBe(200);
    const w = out.writes.filter((x) => x.table === "registrations");
    expect(w.map((x) => x.value)).toEqual([
      { catch_up_fee_status: "refunded" },
    ]);
    expect(tables["registrations"]![0]!["payment_status"]).toBe("paid");
  });
});

/**
 * Stripe does not keep events in order, and a fee can be paid twice (cash
 * and card, or two cards): review of 2 Dec 2026.
 */
describe("the webhook and the order of events", () => {
  const refundedIntent = {
    ...feeIntent,
    latest_charge: {
      id: "ch_1",
      amount: 20000,
      amount_refunded: 20000,
      refunded: true,
    },
  };

  it("refunded before the payment was recorded: recorded, and the fee reads 'refunded', not 'paid'", async () => {
    const tables = baseTables();
    // The refund arrives first: the fee is not paid yet, nothing to undo.
    const refund = await webhook(
      {
        id: "evt_r_first",
        type: "charge.refunded",
        created: 1802426500,
        data: {
          object: {
            id: "ch_1",
            payment_intent: "pi_fee",
            amount: 20000,
            amount_refunded: 20000,
          },
        },
      },
      tables,
      {},
      { pi_fee: refundedIntent },
    );
    expect(refund.status).toBe(200);
    expect(tables["registrations"]![0]!["catch_up_fee_status"]).toBe("owed");
    // Then the payment: the money is recorded, the fee is refunded.
    const out = await webhook(
      succeeded,
      tables,
      {},
      { pi_fee: refundedIntent },
    );
    expect(out.status).toBe(200);
    expect(
      tables["registration_payments"]!.filter(
        (r) => r["stripe_ref"] === "pi_fee",
      ),
    ).toHaveLength(1);
    expect(tables["registrations"]![0]!["catch_up_fee_status"]).toBe(
      "refunded",
    );
    expect(tables["registrations"]![0]!["payment_status"]).toBe("paid");
  });

  it("a late or repeated event for a payment made before the owner's last mark does not settle the new one", async () => {
    // Paid on 12 Feb, refunded, marked owed again on 15 Feb.
    const tables = baseTables({
      catch_up_fee_status: "owed",
      catch_up_fee_owed_at: "2027-02-15T09:00:00.000Z",
    });
    const out = await webhook(succeeded, tables);
    expect(out.status).toBe(200);
    expect(tables["registrations"]![0]!["catch_up_fee_status"]).toBe("owed");
    // The money itself is still recorded once.
    expect(
      tables["registration_payments"]!.filter(
        (r) => r["stripe_ref"] === "pi_fee",
      ),
    ).toHaveLength(1);
    // Paid after the mark: settles it.
    const later = baseTables({
      catch_up_fee_status: "owed",
      catch_up_fee_owed_at: "2027-02-10T09:00:00.000Z",
    });
    await webhook(succeeded, later);
    expect(later["registrations"]![0]!["catch_up_fee_status"]).toBe("paid");
  });

  it("the payment cannot be read again: the event fails, so Stripe sends it again", async () => {
    const tables = baseTables();
    const out = await webhook(
      succeeded,
      tables,
      {},
      {
        pi_fee: new Error("Stripe is down"),
      },
    );
    expect(out.status).toBe(500);
    expect(
      out.writes.some((w) => w.table === "stripe_events" && w.op === "delete"),
    ).toBe(true);
    expect(tables["registrations"]![0]!["catch_up_fee_status"]).toBe("owed");
  });

  it("paid by card after it was paid in cash: the money is recorded, the fee stays paid, the owner is told", async () => {
    const tables = baseTables({
      catch_up_fee_status: "paid",
      catch_up_fee_paid_at: "2027-02-11T12:00:00.000Z",
    });
    tables["registration_payments"]!.push({
      registration_id: REG,
      kind: "catch_up",
      method: "cash",
      amount_lei: 200,
      paid_at: "2027-02-11T12:00:00.000Z",
      month_from: null,
      month_to: null,
      stripe_ref: null,
    });
    const out = await webhook(succeeded, tables);
    expect(out.status).toBe(200);
    expect(
      tables["registration_payments"]!.filter((r) => r["kind"] === "catch_up"),
    ).toHaveLength(2);
    expect(tables["registrations"]![0]).toMatchObject({
      catch_up_fee_status: "paid",
      catch_up_fee_paid_at: "2027-02-11T12:00:00.000Z",
      payment_status: "paid",
    });
    const alerts = tables["audit_logs"]!;
    expect(alerts).toEqual([
      expect.objectContaining({
        actor: "system",
        action: "catch_up_paid_twice",
        registration_id: REG,
        details: expect.objectContaining({
          card_payment: "pi_fee",
          amount_lei: 200,
        }),
      }),
    ]);
    // Sent again: recorded once, told once.
    await webhook({ ...succeeded, id: "evt_again" }, tables);
    expect(tables["audit_logs"]).toHaveLength(1);
    // Refunding that second card payment leaves the cash payment standing.
    const refund = await webhook(
      {
        id: "evt_r2",
        type: "charge.refunded",
        created: 1802426900,
        data: {
          object: {
            id: "ch_2",
            payment_intent: "pi_fee",
            amount: 20000,
            amount_refunded: 20000,
          },
        },
      },
      tables,
      {},
      { pi_fee: feeIntent },
    );
    expect(refund.status).toBe(200);
    expect(tables["registrations"]![0]!["catch_up_fee_status"]).toBe("paid");
  });

  it("a refund whose payment cannot be read fails the event, so Stripe sends it again", async () => {
    const tables = baseTables({ catch_up_fee_status: "paid" });
    const out = await webhook(
      {
        id: "evt_r3",
        type: "charge.refunded",
        created: 1802426400,
        data: {
          object: {
            id: "ch_1",
            payment_intent: "pi_fee",
            amount: 20000,
            amount_refunded: 20000,
          },
        },
      },
      tables,
      {},
      { pi_fee: new Error("Stripe is down") },
    );
    expect(out.status).toBe(500);
    expect(
      out.writes.some((w) => w.table === "stripe_events" && w.op === "delete"),
    ).toBe(true);
    expect(out.writes.filter((w) => w.table === "registrations")).toEqual([]);
  });

  it("the state the fee moves to, case by case", () => {
    const { catchUpStatusAfterCardPayment } = loadEdgeModule(
      "supabase/functions/_shared/catch-up-fee.ts",
      {},
    ) as {
      catchUpStatusAfterCardPayment: (
        now: { status: string | null; owedAt: string | null },
        p: { paidAt: string; refunded: boolean },
      ) => string | null;
    };
    const paidAt = "2027-02-12T10:00:00.000Z";
    const owed = (owedAt: string | null) => ({ status: "owed", owedAt });
    expect(
      catchUpStatusAfterCardPayment(owed(null), { paidAt, refunded: false }),
    ).toBe("paid");
    expect(
      catchUpStatusAfterCardPayment(owed("2027-02-12T09:00:00Z"), {
        paidAt,
        refunded: true,
      }),
    ).toBe("refunded");
    expect(
      catchUpStatusAfterCardPayment(owed("2027-02-13T09:00:00Z"), {
        paidAt,
        refunded: false,
      }),
    ).toBeNull();
    expect(
      catchUpStatusAfterCardPayment(
        { status: "waived", owedAt: "2027-02-01T09:00:00Z" },
        { paidAt, refunded: false },
      ),
    ).toBe("paid");
    expect(
      catchUpStatusAfterCardPayment(
        { status: "paid", owedAt: null },
        { paidAt, refunded: false },
      ),
    ).toBeNull();
    expect(
      catchUpStatusAfterCardPayment(
        { status: "refunded", owedAt: null },
        { paidAt, refunded: true },
      ),
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The admin
// ---------------------------------------------------------------------------
function admin(
  tables: Record<string, Row[]>,
  opts: {
    isAdmin?: boolean;
    failInsert?: string;
    openIntents?: Intent[];
    /** These PaymentIntents cannot be cancelled. */
    failCancel?: string[];
    /** Stripe cannot be read. */
    stripeDown?: boolean;
  } = {},
) {
  const { db, writes } = fakeDb(tables, {
    user: {
      email:
        opts.isAdmin === false ? "someone@example.test" : "owner@example.test",
    },
    ...(opts.failInsert ? { failInsert: opts.failInsert } : {}),
  });
  const cancelled: string[] = [];
  class FakeStripe {
    customers = { list: async () => ({ data: [{ id: "cus_1" }] }) };
    paymentIntents = {
      list: async () => {
        if (opts.stripeDown) throw new Error("Stripe is down");
        return { data: opts.openIntents ?? [] };
      },
      cancel: async (id: string) => {
        if (opts.failCancel?.includes(id))
          throw new Error("This PaymentIntent cannot be cancelled");
        cancelled.push(id);
        return {};
      },
    };
  }
  const handler = loadEdgeHandler(
    "supabase/functions/admin-registrations/index.ts",
    {
      "https://esm.sh/@supabase/supabase-js@2.57.2": { createClient: () => db },
      "https://esm.sh/stripe@18.5.0": { default: FakeStripe },
      "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
      "../_shared/booking.ts": {},
      "../_shared/calendar-reconciliation.ts": {},
      "../_shared/cohort-sessions.ts": {},
      "../_shared/refund.ts": loadEdgeModule(
        "supabase/functions/_shared/refund.ts",
        {},
      ),
      "../_shared/prices.ts": loadEdgeModule(
        "supabase/functions/_shared/prices.ts",
        {},
      ),
      "../_shared/managed-email.ts": {
        sendTemplateEmail: async () => {
          throw new Error("the catch-up fee emails no one");
        },
      },
      "../_shared/registration-access.ts": {},
    },
    { ADMIN_EMAILS: "owner@example.test", STRIPE_SECRET_KEY: "sk_test" },
  );
  const call = async (body: unknown) => {
    const res = await handler(
      new Request("https://example.test/admin", {
        method: "POST",
        headers: {
          Authorization: "Bearer test-admin",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );
    return { status: res.status, body: (await res.json()) as Row };
  };
  return { call, writes, cancelled, tables };
}
const audits = (writes: Write[]) =>
  writes
    .filter((w) => w.table === "audit_logs" && w.op === "insert")
    .map((w) => w.value!);

describe("the owner marks, cancels and records the fee", () => {
  it("marks it owed, audited; payment_status and the months are not touched", async () => {
    const t = admin(baseTables({ catch_up_fee_status: null }));
    const out = await t.call({ action: "mark_catch_up_fee", id: REG });
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ success: true, catch_up_fee_status: "owed" });
    const reg = t.tables["registrations"]![0]!;
    expect(reg).toMatchObject({
      catch_up_fee_status: "owed",
      payment_status: "paid",
      months_paid: 2,
    });
    expect(reg["catch_up_fee_owed_at"]).toBe("2027-02-20T10:00:00.000Z");
    const update = t.writes.find((w) => w.table === "registrations")!;
    expect(Object.keys(update.value!).sort()).toEqual([
      "catch_up_fee_owed_at",
      "catch_up_fee_status",
    ]);
    expect(audits(t.writes)).toEqual([
      expect.objectContaining({
        actor: "owner@example.test",
        action: "mark_catch_up_fee",
        registration_id: REG,
        details: { fee_before: "none", fee_after: "owed" },
      }),
    ]);
  });

  it("cancels the mark: nothing owed, an open card payment closed, audited", async () => {
    const t = admin(baseTables(), {
      openIntents: [
        {
          id: "pi_open",
          status: "requires_payment_method",
          metadata: { purpose: "catch_up_fee", registration_id: REG },
        },
        {
          id: "pi_month",
          status: "requires_payment_method",
          metadata: { purpose: "group_month", registration_id: REG },
        },
      ],
    });
    const out = await t.call({ action: "cancel_catch_up_fee", id: REG });
    expect(out.body).toEqual({ success: true, catch_up_fee_status: "waived" });
    expect(t.tables["registrations"]![0]!["catch_up_fee_status"]).toBe(
      "waived",
    );
    expect(t.cancelled).toEqual(["pi_open"]);
    expect(audits(t.writes)[0]).toMatchObject({
      action: "cancel_catch_up_fee",
      details: {
        fee_before: "owed",
        fee_after: "waived",
        card_payments_closed: 1,
      },
    });
    // Marked again later: owed again.
    const again = await t.call({ action: "mark_catch_up_fee", id: REG });
    expect(again.body["catch_up_fee_status"]).toBe("owed");
  });

  it("records it paid in cash or by transfer: one catch_up row of 200 lei, no months, audited", async () => {
    const t = admin(baseTables());
    const out = await t.call({
      action: "record_catch_up_payment",
      id: REG,
      method: "transfer",
      paid_on: "2027-02-18",
      note: "Revolut",
      provider: "Revolut",
    });
    expect(out.body).toEqual({ success: true, catch_up_fee_status: "paid" });
    const row = t.tables["registration_payments"]!.find(
      (r) => r["kind"] === "catch_up",
    );
    expect(row).toEqual({
      registration_id: REG,
      kind: "catch_up",
      method: "transfer",
      amount_lei: 200,
      recorded_by: "owner@example.test",
      paid_at: "2027-02-18T12:00:00.000Z",
      month_from: null,
      month_to: null,
      note: "Revolut",
      provider: "Revolut",
    });
    expect(t.tables["registrations"]![0]).toMatchObject({
      catch_up_fee_status: "paid",
      catch_up_fee_paid_at: "2027-02-18T12:00:00.000Z",
      payment_status: "paid",
      months_paid: 2,
    });
    expect(audits(t.writes)[0]).toMatchObject({
      action: "record_catch_up_payment",
      details: {
        fee_before: "owed",
        fee_after: "paid",
        method: "transfer",
        amount_lei: 200,
        paid_on: "2027-02-18",
      },
    });
    // Once paid, nothing more: not marked again, not paid twice.
    for (const action of [
      "mark_catch_up_fee",
      "cancel_catch_up_fee",
      "record_catch_up_payment",
    ]) {
      const again = await t.call({
        action,
        id: REG,
        method: "cash",
        paid_on: "2027-02-19",
      });
      expect([action, again.status]).toEqual([action, 409]);
    }
    expect(
      t.tables["registration_payments"]!.filter(
        (r) => r["kind"] === "catch_up",
      ),
    ).toHaveLength(1);
  });

  it("only cash or transfer, on a day that has come", async () => {
    for (const body of [
      { method: "card_online", paid_on: "2027-02-18" },
      { method: "credit", paid_on: "2027-02-18" },
      { method: "cash", paid_on: "2027-03-01" },
      { method: "cash" },
    ]) {
      const t = admin(baseTables());
      const out = await t.call({
        action: "record_catch_up_payment",
        id: REG,
        ...body,
      });
      expect(out.status).toBe(400);
      expect(t.writes.filter((w) => w.op !== "select")).toEqual([]);
    }
  });

  it("puts the mark back when the payment row cannot be written", async () => {
    const t = admin(baseTables(), { failInsert: "registration_payments" });
    const out = await t.call({
      action: "record_catch_up_payment",
      id: REG,
      method: "cash",
      paid_on: "2027-02-18",
    });
    expect(out.status).toBe(500);
    expect(t.tables["registrations"]![0]!["catch_up_fee_status"]).toBe("owed");
    expect(audits(t.writes)).toEqual([]);
  });

  it("refuses a sign-up that is not a group, was erased, or whose student left", async () => {
    for (const [over, status] of [
      [{ form_type: "private" }, 400],
      [{ anonymized_at: "2027-01-01T00:00:00Z" }, 400],
      [{ canceled_at: "2027-02-01T00:00:00Z", catch_up_fee_status: null }, 409],
    ] as const) {
      const t = admin(baseTables(over as Row));
      const out = await t.call({ action: "mark_catch_up_fee", id: REG });
      expect(out.status).toBe(status);
      expect(t.writes.filter((w) => w.table === "registrations")).toEqual([]);
    }
  });

  it("is for admins only", async () => {
    const t = admin(baseTables({ catch_up_fee_status: null }), {
      isAdmin: false,
    });
    const out = await t.call({ action: "mark_catch_up_fee", id: REG });
    expect(out.body["error"]).toBe("Neautorizat");
    expect(t.tables["registrations"]![0]!["catch_up_fee_status"]).toBeNull();
  });

  it("never writes payment_status anywhere in the fee's code", () => {
    const admin = read("supabase/functions/admin-registrations/index.ts");
    const block = admin.slice(
      admin.indexOf("// ============ The catch-up fee (owner, 2 Dec 2026)"),
      admin.indexOf('// ============ Requests from "Contul meu"'),
    );
    expect(block.length).toBeGreaterThan(1000);
    for (const src of [
      block,
      read("supabase/functions/_shared/catch-up-fee.ts"),
      read("supabase/functions/create-catch-up-payment/index.ts"),
    ])
      expect(src).not.toMatch(/payment_status:\s/);
  });

  it("the sheet shows the state and says excused absences are free", () => {
    expect(catchUpFeeSummary({ id: REG, name: "x" })).toBe(
      "Fără taxă de recuperare.",
    );
    expect(
      catchUpFeeSummary({
        id: REG,
        name: "x",
        catch_up_fee_status: "owed",
        catch_up_fee_owed_at: "2027-02-20T10:00:00Z",
      }),
    ).toBe("Recuperare 200 lei de plătit · marcată pe 20 feb. 2027");
    expect(
      catchUpFeeSummary({
        id: REG,
        name: "x",
        catch_up_fee_status: "paid",
        payment_rows: [
          {
            kind: "catch_up",
            method: "cash",
            amount_lei: 200,
            paid_at: "2027-02-18T12:00:00Z",
          },
        ],
      }),
    ).toBe("Recuperare 200 lei plătită · Cash · 18 feb. 2027");
    const ui = read("src/components/admin/CatchUpFee.tsx");
    expect(ui).toContain("Absențele motivate");
    expect(ui).toContain("se recuperează");
    expect(ui).toContain("gratuit");
    expect(ui).toContain("absențele nemotivate");
    expect(ui).toContain('"mark_catch_up_fee"');
    expect(ui).toContain('"cancel_catch_up_fee"');
    expect(ui).toContain('"record_catch_up_payment"');
    const sheet = read("src/components/admin/PersonSheet.tsx");
    expect(sheet).toContain("<CatchUpFee row={person} onDone={onChanged} />");
    const log = read("src/components/admin/AuditLogAdmin.tsx");
    for (const a of [
      "mark_catch_up_fee",
      "cancel_catch_up_fee",
      "record_catch_up_payment",
    ])
      expect(log).toContain(`${a}:`);
  });
});

// ---------------------------------------------------------------------------
// Contul meu
// ---------------------------------------------------------------------------
const cohort: AccountCohortRow = {
  id: "c1",
  status: "in_progress",
  level: "A1",
  format: "online",
  start_date: "2027-01-09",
  price_lei: null,
  title_ro: null,
  title_en: null,
  schedule_label_ro: null,
  schedule_label_en: null,
};
const accountReg = (
  over: Partial<AccountRegistrationRow> = {},
): AccountRegistrationRow => ({
  id: "r1",
  form_type: "group",
  level: "A1",
  format: "online",
  created_at: "2027-01-05T10:00:00Z",
  payment_status: "paid",
  months_total: 4,
  subscription_status: "active",
  canceled_at: null,
  refunded_amount: null,
  quantity: 1,
  cohort_id: "c1",
  plan: "monthly",
  catch_up_fee_status: "owed",
  registration_payments: [
    {
      kind: "month",
      method: "card_online",
      amount_lei: 500,
      paid_at: "2027-01-05T10:00:00Z",
      month_from: 1,
      month_to: 1,
    },
    {
      kind: "month",
      method: "card_online",
      amount_lei: 500,
      paid_at: "2027-02-09T07:00:00Z",
      month_from: 2,
      month_to: 2,
    },
  ],
  ...over,
});

describe("Contul meu", () => {
  it("owed: 200 lei to pay, by card or in cash / by transfer", () => {
    const e = buildEnrolment(accountReg(), cohort, "2027-02-20");
    expect(e.catchUp).toEqual({ amountLei: 200 });
    // The months and the subscription are as they were.
    expect(e.subscription).toBe(true);
    expect(e.monthsStatus).toBe("up_to_date");
  });

  it("nothing to pay once paid, cancelled, never marked, or after leaving", () => {
    for (const catch_up_fee_status of [null, "paid", "waived", "refunded"])
      expect(
        buildEnrolment(
          accountReg({ catch_up_fee_status }),
          cohort,
          "2027-02-20",
        ).catchUp,
      ).toBeNull();
    expect(
      buildEnrolment(
        accountReg({ canceled_at: "2027-02-15T10:00:00Z" }),
        cohort,
        "2027-02-20",
      ).catchUp,
    ).toBeNull();
    for (const kind of ["withdrawal", "cancellation"] as const)
      expect(
        buildEnrolment(accountReg(), cohort, "2027-02-20", {
          kind,
          requestedAt: "2027-02-19T10:00:00Z",
        }).catchUp,
      ).toBeNull();
    // A move request is not a withdrawal.
    expect(
      buildEnrolment(accountReg(), cohort, "2027-02-20", {
        kind: "transfer",
        requestedAt: "2027-02-19T10:00:00Z",
      }).catchUp,
    ).toEqual({ amountLei: 200 });
  });

  it("a paid fee is a payment of its own, money but no month", () => {
    const e = buildEnrolment(
      accountReg({
        catch_up_fee_status: "paid",
        registration_payments: [
          ...accountReg().registration_payments!,
          {
            kind: "catch_up",
            method: "card_online",
            amount_lei: 200,
            paid_at: "2027-02-12T08:00:00Z",
            month_from: null,
            month_to: null,
          },
        ],
      }),
      cohort,
      "2027-02-20",
    );
    expect(e.paidLei).toBe(1200);
    expect(e.payments.find((p) => p.catchUp)).toEqual({
      paidAt: "2027-02-12T08:00:00Z",
      amountLei: 200,
      granted: false,
      catchUp: true,
      monthFrom: null,
      monthTo: null,
    });
    expect(e.months!.map((m) => m.state)).toEqual([
      "paid",
      "paid",
      "unpaid",
      "unpaid",
    ]);
  });

  it("the page: the amount, the card button, the cash / transfer line, both languages", () => {
    const page = read("src/pages/MyAccount.tsx");
    expect(page).toContain(
      "catchUpDue: (amount: string) => `Recuperare: ${amount} de plătit`",
    );
    expect(page).toContain(
      "catchUpDue: (amount: string) => `Catch-up: ${amount} to pay`",
    );
    expect(page).toContain('catchUpPay: "Plătește cu cardul"');
    expect(page).toContain('catchUpPay: "Pay by card"');
    expect(page).toContain(
      'catchUpOffline: "Sau plătește cash ori prin transfer — spune-i lui Ibra."',
    );
    expect(page).toContain(
      'catchUpOffline: "Or pay in cash or by bank transfer — just tell Ibra."',
    );
    expect(page).toContain('"create-catch-up-payment"');
    expect(page).toContain("body: { registrationId: enrolment.id, lang }");
    expect(page).toContain(
      "loadStripe(data.publishableKey as string, { locale: lang })",
    );
    expect(page).toContain("{e.catchUp && (");
    const route = read("src/routes/api/public/my-account.ts");
    expect(route).toContain(",catch_up_fee_status,");
  });
});

/**
 * Recorded in cash only when no card payment of it is going through or
 * went through unrecorded; each open card payment is closed on its own; the
 * date is Bucharest's (review of 2 Dec 2026).
 */
describe("recording the fee in cash next to a card payment", () => {
  const fee = (id: string, status: string, created = 1802426400): Intent => ({
    id,
    status,
    created,
    metadata: { purpose: "catch_up_fee", registration_id: REG },
  });
  const record = {
    action: "record_catch_up_payment",
    id: REG,
    method: "cash",
    paid_on: "2027-02-18",
  };

  it("refused while a card payment is processing, or went through and is not recorded", async () => {
    for (const [intent, words] of [
      [fee("pi_proc", "processing"), "chiar acum"],
      // Days old and still not recorded: looked at first, at any age.
      [fee("pi_paid", "succeeded", 1801000000), "deja plătită cu cardul"],
    ] as const) {
      const t = admin(baseTables(), { openIntents: [intent] });
      const out = await t.call(record);
      expect(out.status).toBe(409);
      expect(out.body["code"]).toBe("card_payment_in_flight");
      expect(String(out.body["error"])).toContain(words);
      expect(String(out.body["error"])).toContain("Nu o înregistra și cash");
      expect(t.tables["registrations"]![0]!["catch_up_fee_status"]).toBe(
        "owed",
      );
      expect(
        t.tables["registration_payments"]!.filter(
          (r) => r["kind"] === "catch_up",
        ),
      ).toEqual([]);
      expect(t.cancelled).toEqual([]);
    }
  });

  it("a card payment already recorded, or another sign-up's, does not stand in the way", async () => {
    const tables = baseTables();
    tables["registration_payments"]!.push({
      registration_id: REG,
      kind: "catch_up",
      method: "card_online",
      amount_lei: 200,
      paid_at: "2027-01-12T10:00:00.000Z",
      month_from: null,
      month_to: null,
      stripe_ref: "pi_old_paid",
    });
    const t = admin(tables, {
      openIntents: [
        fee("pi_old_paid", "succeeded"),
        {
          id: "pi_other",
          status: "succeeded",
          created: 1802426400,
          metadata: { purpose: "catch_up_fee", registration_id: "other" },
        },
      ],
    });
    const out = await t.call(record);
    expect(out.status).toBe(200);
    expect(t.tables["registrations"]![0]!["catch_up_fee_status"]).toBe("paid");
  });

  it("Stripe cannot be read: nothing recorded, try again", async () => {
    const t = admin(baseTables(), { stripeDown: true });
    const out = await t.call(record);
    expect(out.status).toBe(502);
    expect(t.tables["registrations"]![0]!["catch_up_fee_status"]).toBe("owed");
  });

  it("each open card payment is closed on its own; one that cannot be is reported", async () => {
    const t = admin(baseTables(), {
      openIntents: [
        fee("pi_a", "requires_payment_method"),
        fee("pi_b", "requires_action"),
        fee("pi_c", "requires_confirmation"),
      ],
      failCancel: ["pi_a"],
    });
    const out = await t.call({ action: "cancel_catch_up_fee", id: REG });
    expect(out.status).toBe(200);
    expect(t.cancelled).toEqual(["pi_b", "pi_c"]);
    expect(out.body).toMatchObject({
      success: true,
      catch_up_fee_status: "waived",
      card_payments_not_closed: ["pi_a"],
    });
    expect(String(out.body["warning"])).toContain("Închide-o din Stripe");
    expect(audits(t.writes)[0]).toMatchObject({
      details: { card_payments_closed: 2, card_payments_not_closed: ["pi_a"] },
    });
  });

  it("'not in the future' is Bucharest's today: just after midnight there, today's date is accepted", async () => {
    vi.setSystemTime(new Date("2027-02-20T23:30:00Z")); // 21 Feb, 01:30 in Bucharest
    try {
      const t = admin(baseTables());
      const out = await t.call({ ...record, paid_on: "2027-02-21" });
      expect(out.status).toBe(200);
      const tomorrow = admin(baseTables());
      const refused = await tomorrow.call({ ...record, paid_on: "2027-02-22" });
      expect(refused.status).toBe(400);
    } finally {
      vi.setSystemTime(new Date("2027-02-20T10:00:00Z"));
    }
  });

  it("the month payment form follows the same day", () => {
    const fn = read("supabase/functions/admin-registrations/index.ts");
    const block = fn.slice(
      fn.indexOf('if (action === "record_group_payment")'),
      fn.indexOf('if (action === "mark_paid_offline")'),
    );
    expect(block).toContain("const todayStr = bucharestToday();");
    expect(fn).not.toMatch(/const todayStr = new Date\(\)\.toISOString\(\)/);
  });

  it("the admin panel shows the server's own refusal and the warning", () => {
    const panel = read("src/components/admin/CatchUpFee.tsx");
    expect(panel).toContain("await adminErrorText(error)");
    expect(panel).toContain("data.warning");
  });
});
