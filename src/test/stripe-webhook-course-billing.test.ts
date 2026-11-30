import { describe, expect, it } from "vitest";
import { loadEdgeHandler } from "./helpers/edge-handler";

/**
 * invoice.paid for a subscription that follows the course (owner, 29 Nov
 * 2026): the subscription is "trialing" while the month paid at sign-up
 * runs, which is live and paid like "active"; only an invoice that took
 * money counts; the subscription is found in either Stripe API shape.
 * The real handler, with Stripe and the database stubbed.
 */
type Write = { table: string; patch: Record<string, unknown>; filters: string[] };

function run(event: Record<string, unknown>, stripeApi: Record<string, unknown>) {
  const writes: Write[] = [];
  const db = {
    from: (table: string) => {
      const filters: string[] = [];
      let patch: Record<string, unknown> | null = null;
      const q: Record<string, unknown> = {
        upsert: () => ({
          select: async () => ({ data: [{ id: event["id"] }], error: null }),
        }),
        update: (p: Record<string, unknown>) => ((patch = p), q),
        select: () => q,
        eq: (k: string, v: unknown) => (filters.push(`${k}=${v}`), q),
        neq: () => q,
        not: () => q,
        delete: () => q,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (v: unknown) => void) => {
          if (patch) writes.push({ table, patch, filters });
          resolve({ data: null, error: null });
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

const signupInvoice = (over: Record<string, unknown> = {}) => ({
  id: "in_signup",
  amount_paid: 50000,
  billing_reason: "subscription_create",
  created: 1795815000,
  status_transitions: { paid_at: 1795815000 },
  parent: {
    subscription_details: {
      subscription: "sub_1",
      metadata: { billing: "course_start", first_month: "1", signup_months: "1" },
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
          metadata: { billing: "course_start", first_month: "1", signup_months: "2" },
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

  it("a paid invoice whose subscription Stripe has not moved on yet is recorded as active, as before", async () => {
    // customer.subscription.updated then writes Stripe's own word.
    const inv = signupInvoice();
    const out = await run(
      { id: "evt5", type: "invoice.paid", data: { object: inv } },
      stripe("incomplete", [inv]),
    );
    expect(paidPatch(out.writes)).toMatchObject({ subscription_status: "active" });
  });
});
