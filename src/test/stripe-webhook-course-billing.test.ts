import { describe, expect, it } from "vitest";
import { loadEdgeHandler } from "./helpers/edge-handler";

/**
 * invoice.paid for a subscription that follows the course (owner, 29 Nov
 * 2026): the subscription is "trialing" while the month paid at sign-up
 * runs, which is live and paid like "active"; only an invoice that took
 * money counts; the subscription is found in either Stripe API shape.
 * The real handler, with Stripe and the database stubbed.
 */
type Write = {
  table: string;
  patch: Record<string, unknown>;
  filters: string[];
};
type Recorded = { registrationId: string; refs: string[]; covers: string };
type RecordedPayment = { ref: string; months?: number; startsAtMonth?: number };

function run(
  event: Record<string, unknown>,
  stripeApi: Record<string, unknown>,
  opts: {
    /** The registration rows the update returns (else none). */
    updated?: Array<{ id: string; form_type: string }>;
  } = {},
) {
  const writes: Write[] = [];
  const deletes: string[] = [];
  const recorded: Recorded[] = [];
  const paid: RecordedPayment[] = [];
  const db = {
    from: (table: string) => {
      const filters: string[] = [];
      let patch: Record<string, unknown> | null = null;
      let deleting = false;
      const returned = () =>
        table === "registrations" && patch ? (opts.updated ?? null) : null;
      const q: Record<string, unknown> = {
        upsert: () => ({
          select: async () => ({ data: [{ id: event["id"] }], error: null }),
        }),
        update: (p: Record<string, unknown>) => ((patch = p), q),
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push(`${k}=${v}`), q),
        neq: () => q,
        not: () => q,
        delete: () => ((deleting = true), q),
        maybeSingle: async () => {
          if (patch) writes.push({ table, patch, filters });
          return { data: returned()?.[0] ?? null, error: null };
        },
        then: (resolve: (v: unknown) => void) => {
          if (patch) writes.push({ table, patch, filters });
          if (deleting) deletes.push(`${table}:${filters.join(",")}`);
          resolve({ data: returned(), error: null });
        },
      };
      return q;
    },
  };
  class FakeStripe {
    webhooks = { constructEventAsync: async () => event };
    invoices = stripeApi["invoices"] ?? {};
    paymentIntents = {};
    checkout = { sessions: {} };
    setupIntents = {};
    subscriptions = stripeApi["subscriptions"] ?? {};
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
        sendTemplateEmail: async () => ({ sent: true }),
      },
      "../_shared/private-series.ts": { privateLessonStarts: () => [] },
      "../_shared/group-holds.ts": { flagOverCapacity: async () => false },
      "../_shared/group-online-months.ts": {
        recordOnlineGroupMonths: async (
          _db: unknown,
          registrationId: string,
          payments: Array<RecordedPayment>,
          covers: string,
        ) => {
          paid.push(...payments);
          recorded.push({
            registrationId,
            refs: payments.map((p) => p.ref),
            covers,
          });
        },
      },
    },
    { STRIPE_SECRET_KEY: "sk_test", STRIPE_WEBHOOK_SECRET: "whsec" },
  );
  return handler(
    new Request("https://example.test/stripe-webhook", {
      method: "POST",
      headers: { "stripe-signature": "sig" },
      body: "{}",
    }),
  ).then((res) => ({ status: res.status, writes, deletes, recorded, paid }));
}

const signupInvoice = (over: Record<string, unknown> = {}) => ({
  id: "in_signup",
  amount_paid: 50000,
  billing_reason: "subscription_create",
  created: 1795815000,
  status_transitions: { paid_at: 1795815000 },
  parent: {
    subscription_details: {
      subscription: "sub_1",
      metadata: {
        billing: "course_start",
        first_month: "1",
        signup_months: "1",
      },
    },
  },
  ...over,
});
const stripe = (status: string, invoices: unknown[]) => ({
  subscriptions: { retrieve: async () => ({ id: "sub_1", status }) },
  invoices: { list: async () => ({ data: invoices }) },
});
const paidPatch = (writes: Write[]) =>
  writes.find((w) => w.table === "registrations")?.patch;

describe("invoice.paid, billing that follows the course", () => {
  it("records the sign-up month and keeps Stripe's 'trialing' (basil invoice shape)", async () => {
    const inv = signupInvoice();
    const out = await run(
      { id: "evt1", type: "invoice.paid", data: { object: inv } },
      stripe("trialing", [inv]),
    );
    expect(out.status).toBe(200);
    const w = out.writes.find((x) => x.table === "registrations")!;
    expect(w.filters).toContain("stripe_subscription_id=sub_1");
    expect(w.patch).toMatchObject({
      payment_status: "paid",
      lead_status: "converted",
      months_paid: 1,
      subscription_status: "trialing",
    });
  });

  it("still reads the older shape (invoice.subscription)", async () => {
    const inv = signupInvoice({ parent: null, subscription: "sub_1" });
    const out = await run(
      { id: "evt2", type: "invoice.paid", data: { object: inv } },
      stripe("active", [inv]),
    );
    const w = out.writes.find((x) => x.table === "registrations")!;
    expect(w.filters).toContain("stripe_subscription_id=sub_1");
    expect(w.patch).toMatchObject({ subscription_status: "active" });
  });

  it("a 0-lei invoice pays no month and marks nothing paid", async () => {
    const inv = signupInvoice({ amount_paid: 0 });
    const out = await run(
      { id: "evt3", type: "invoice.paid", data: { object: inv } },
      stripe("trialing", [inv]),
    );
    expect(out.status).toBe(200);
    expect(out.writes.filter((w) => w.table === "registrations")).toEqual([]);
  });

  it("counts months from the invoices that took money, two for a two-month sign-up", async () => {
    const inv = signupInvoice({
      amount_paid: 100000,
      parent: {
        subscription_details: {
          subscription: "sub_1",
          metadata: {
            billing: "course_start",
            first_month: "1",
            signup_months: "2",
          },
        },
      },
    });
    const zero = { id: "in_zero", amount_paid: 0, billing_reason: "manual" };
    const out = await run(
      { id: "evt4", type: "invoice.paid", data: { object: inv } },
      stripe("trialing", [inv, zero]),
    );
    expect(paidPatch(out.writes)).toMatchObject({ months_paid: 2 });
  });

  it("writes Stripe's own status, even an ended one; 'active' only when Stripe cannot be read", async () => {
    const inv = signupInvoice();
    const ended = await run(
      { id: "evt5", type: "invoice.paid", data: { object: inv } },
      stripe("canceled", [inv]),
    );
    expect(paidPatch(ended.writes)).toMatchObject({
      subscription_status: "canceled",
    });
    const unread = await run(
      { id: "evt6", type: "invoice.paid", data: { object: inv } },
      {
        subscriptions: {
          retrieve: async () => {
            throw new Error("Stripe is down");
          },
        },
        invoices: { list: async () => ({ data: [inv] }) },
      },
    );
    expect(paidPatch(unread.writes)).toMatchObject({
      subscription_status: "active",
    });
  });
});

describe("a late joiner pays from month 1 (owner, 2 Dec 2026)", () => {
  const joined = (signupMonths: string, monthsTotal = "4") =>
    signupInvoice({
      amount_paid: 50000 * Number(signupMonths),
      parent: {
        subscription_details: {
          subscription: "sub_1",
          metadata: {
            billing: "course_start",
            first_month: "1",
            joined_month: "2",
            signup_months: signupMonths,
            months_total: monthsTotal,
          },
        },
      },
    });

  it("the sign-up invoice is months 1 to the one joined in: paid months, none granted", async () => {
    const inv = joined("2");
    const out = await run(
      { id: "evt_j1", type: "invoice.paid", data: { object: inv } },
      stripe("trialing", [inv]),
      { updated: [{ id: "r1", form_type: "group" }] },
    );
    expect(out.status).toBe(200);
    expect(paidPatch(out.writes)).toMatchObject({ months_paid: 2 });
    expect(out.paid).toEqual([
      expect.objectContaining({ ref: "in_signup", months: 2 }),
    ]);
    // first_month 1: nothing to grant.
    expect(out.paid[0]).not.toHaveProperty("startsAtMonth");
  });

  it("joining in month 3 of 9 pays three months at sign-up", async () => {
    const inv = joined("3", "9");
    const out = await run(
      { id: "evt_j2", type: "invoice.paid", data: { object: inv } },
      stripe("trialing", [inv]),
    );
    expect(paidPatch(out.writes)).toMatchObject({ months_paid: 3 });
  });

  it("more months than the course has is not believed: one month", async () => {
    const inv = joined("5", "4");
    const out = await run(
      { id: "evt_j3", type: "invoice.paid", data: { object: inv } },
      stripe("trialing", [inv]),
    );
    expect(paidPatch(out.writes)).toMatchObject({ months_paid: 1 });
  });

  it("an older sign-up (first_month above 1) is recorded as it was sold: from the month joined", async () => {
    const inv = signupInvoice({
      parent: {
        subscription_details: {
          subscription: "sub_1",
          metadata: {
            billing: "course_start",
            first_month: "3",
            signup_months: "1",
          },
        },
      },
    });
    const out = await run(
      { id: "evt_j4", type: "invoice.paid", data: { object: inv } },
      stripe("trialing", [inv]),
      { updated: [{ id: "r1", form_type: "group" }] },
    );
    expect(out.paid).toEqual([
      expect.objectContaining({
        ref: "in_signup",
        months: 1,
        startsAtMonth: 3,
      }),
    ]);
  });
});

// ---------------------------------------------------------------------------
// Review, 30 Nov 2026
// ---------------------------------------------------------------------------
const monthInvoice = (id: string, created: number) => ({
  id,
  amount_paid: 50000,
  billing_reason: "subscription_cycle",
  created,
  status_transitions: { paid_at: created },
  parent: {
    subscription_details: {
      subscription: "sub_1",
      metadata: {
        billing: "course_start",
        first_month: "3",
        signup_months: "1",
      },
    },
  },
});
// A late joiner (month 3), then month 4: Stripe lists the newest first.
const lateSignup = signupInvoice({
  id: "in_signup",
  created: 1795815000,
  parent: {
    subscription_details: {
      subscription: "sub_1",
      metadata: {
        billing: "course_start",
        first_month: "3",
        signup_months: "1",
      },
    },
  },
});
const month4 = monthInvoice("in_month4", 1798493400);

describe("every paid invoice is recorded, oldest first", () => {
  it("invoice.paid records the sign-up invoice it missed, before its own month", async () => {
    const out = await run(
      { id: "evt7", type: "invoice.paid", data: { object: month4 } },
      stripe("active", [month4, lateSignup]),
      { updated: [{ id: "r1", form_type: "group" }] },
    );
    expect(out.status).toBe(200);
    expect(out.recorded).toEqual([
      {
        registrationId: "r1",
        refs: ["in_signup", "in_month4"],
        covers: "one_month_each",
      },
    ]);
  });

  it("its own invoice is recorded even when Stripe's list does not have it yet", async () => {
    const out = await run(
      { id: "evt8", type: "invoice.paid", data: { object: month4 } },
      stripe("active", [lateSignup]),
      { updated: [{ id: "r1", form_type: "group" }] },
    );
    expect(out.recorded[0]?.refs).toEqual(["in_signup", "in_month4"]);
  });

  it("the hosted Checkout fallback records them oldest first too", async () => {
    const out = await run(
      {
        id: "evt9",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_1",
            mode: "subscription",
            payment_status: "paid",
            subscription: "sub_1",
            metadata: { registration_id: "r1", months_total: "4" },
          },
        },
      },
      {
        subscriptions: {
          retrieve: async () => ({
            id: "sub_1",
            status: "trialing",
            cancel_at: 1800000000,
            metadata: {},
          }),
        },
        invoices: { list: async () => ({ data: [month4, lateSignup] }) },
      },
      { updated: [{ id: "r1", form_type: "group" }] },
    );
    expect(out.status).toBe(200);
    expect(out.recorded[0]?.refs).toEqual(["in_signup", "in_month4"]);
  });
});

describe("hosted Checkout: the subscription's end date", () => {
  const completed = (id: string) => ({
    id,
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_1",
        mode: "subscription",
        payment_status: "paid",
        subscription: "sub_1",
        metadata: { registration_id: "r1", months_total: "4" },
      },
    },
  });
  const sub = (over: Record<string, unknown> = {}) => ({
    id: "sub_1",
    status: "trialing",
    cancel_at: null,
    start_date: 1795815000,
    metadata: { cancel_at: "1802070000" },
    ...over,
  });

  it("is set from the planned cancel_at, and Stripe's own status is written", async () => {
    const updates: unknown[][] = [];
    const out = await run(completed("evt10"), {
      subscriptions: {
        retrieve: async () => sub(),
        update: async (...a: unknown[]) => (updates.push(a), {}),
      },
      invoices: { list: async () => ({ data: [] }) },
    });
    expect(out.status).toBe(200);
    expect(updates).toEqual([
      ["sub_1", { cancel_at: 1802070000, proration_behavior: "none" }],
    ]);
    expect(paidPatch(out.writes)).toMatchObject({
      payment_status: "paid",
      stripe_subscription_id: "sub_1",
      subscription_status: "trialing",
    });
    expect(out.deletes).toEqual([]);
  });

  it("a failure to read the subscription or to set its end fails the event, so Stripe sends it again", async () => {
    for (const subscriptions of [
      {
        retrieve: async () => {
          throw new Error("Stripe is down");
        },
      },
      {
        retrieve: async () => sub(),
        update: async () => {
          throw new Error("Stripe is down");
        },
      },
    ]) {
      const out = await run(completed("evt11"), {
        subscriptions,
        invoices: { list: async () => ({ data: [] }) },
      });
      expect(out.status).toBe(500);
      // The claim is released: the retry is processed, not skipped.
      expect(out.deletes).toEqual(["stripe_events:id=evt11"]);
      // Nothing half-recorded: the retry does it all.
      expect(out.writes.filter((w) => w.table === "registrations")).toEqual([]);
    }
  });

  it("an end already set is left alone on a retry; an ended subscription gets none", async () => {
    for (const s of [
      sub({ cancel_at: 1802070000 }),
      sub({ status: "canceled" }),
    ]) {
      const updates: unknown[][] = [];
      const out = await run(completed("evt12"), {
        subscriptions: {
          retrieve: async () => s,
          update: async (...a: unknown[]) => (updates.push(a), {}),
        },
        invoices: { list: async () => ({ data: [] }) },
      });
      expect(out.status).toBe(200);
      expect(updates).toEqual([]);
      expect(paidPatch(out.writes)).toMatchObject({
        subscription_status: s.status,
      });
    }
  });
});
