import { describe, expect, it } from "vitest";
import { loadEdgeHandler } from "./helpers/edge-handler";

/**
 * A subscription paid that its sign-up no longer points at (review of 2 Dec
 * 2026): create-subscription replaced an unpaid one, and the old one was
 * still paid from a tab left open; or a hosted Checkout was paid while
 * another subscription was live. The money is recorded on the sign-up the
 * subscription names, never dropped, and the owner is told. The real
 * handler and the real month recording, with Stripe and the database
 * stubbed.
 */
type Row = Record<string, unknown>;

function fakeDb(tables: Record<string, Row[]>) {
  const claimed = new Set<string>();
  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op = "select";
    let value: Row | undefined;
    const rows = () =>
      (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
    const result = async () => {
      if (op === "insert") {
        const list = (tables[table] ??= []);
        if (
          value!["stripe_ref"] &&
          list.some((r) => r["stripe_ref"] === value!["stripe_ref"])
        )
          return { data: null, error: { code: "23505" } };
        list.push({ ...value! });
        return { data: null, error: null };
      }
      if (op === "update") {
        const hit = rows();
        for (const r of hit) Object.assign(r, value);
        return { data: hit.map((r) => ({ ...r })), error: null };
      }
      if (op === "delete") {
        if (table === "stripe_events") claimed.clear();
        return { data: null, error: null };
      }
      return { data: rows().map((r) => ({ ...r })), error: null };
    };
    const q: any = {
      select: () => q,
      insert: (v: Row) => ((op = "insert"), (value = v), q),
      update: (v: Row) => ((op = "update"), (value = v), q),
      delete: () => ((op = "delete"), q),
      upsert: (v: Row) => ({
        select: async () => {
          const id = String(v["id"]);
          if (claimed.has(id)) return { data: [], error: null };
          claimed.add(id);
          return { data: [{ id }], error: null };
        },
      }),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
      is: (k: string, v: unknown) => (
        filters.push((r) => (r[k] ?? null) === v),
        q
      ),
      in: (k: string, vs: unknown[]) => (
        filters.push((r) => vs.includes(r[k])),
        q
      ),
      not: () => q,
      or: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: async () => {
        const r = await result();
        return {
          data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
          error: r.error,
        };
      },
      single: async () => {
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
  return { from };
}

const REG = "11111111-2222-4333-8444-555555555555";

function run(
  event: Row,
  tables: Record<string, Row[]>,
  stripe: {
    subscriptions: Record<string, Row>;
    invoices: Row[];
  },
) {
  const db = fakeDb(tables);
  class FakeStripe {
    webhooks = { constructEventAsync: async () => event };
    invoices = { list: async () => ({ data: stripe.invoices }) };
    subscriptions = {
      retrieve: async (id: string) => {
        const sub = stripe.subscriptions[id];
        if (!sub) throw new Error(`No such subscription ${id}`);
        return sub;
      },
      update: async () => ({}),
    };
    paymentIntents = {};
    checkout = { sessions: {} };
    setupIntents = {};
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
      "../_shared/prices.ts": { GROUP_MONTHS: { A1: 4 } },
    },
    { STRIPE_SECRET_KEY: "sk_test", STRIPE_WEBHOOK_SECRET: "whsec" },
  );
  return handler(
    new Request("https://example.test/stripe-webhook", {
      method: "POST",
      headers: { "stripe-signature": "sig" },
      body: "{}",
    }),
  ).then((res) => ({ status: res.status }));
}

const tablesWith = (stored: string | null): Record<string, Row[]> => ({
  registrations: [
    {
      id: REG,
      form_type: "group",
      level: "A1",
      cohort_id: null,
      months_total: 4,
      months_paid: 0,
      payment_status: "pending",
      stripe_subscription_id: stored,
      subscription_status: "incomplete",
    },
  ],
  registration_payments: [],
  audit_logs: [],
});

/** The old subscription's sign-up invoice (months 1–2, 1,000 lei), paid. */
const oldInvoice = {
  id: "in_old",
  amount_paid: 100000,
  billing_reason: "subscription_create",
  created: 1802426400,
  status_transitions: { paid_at: 1802426400 },
  parent: {
    subscription_details: {
      subscription: "sub_old",
      metadata: {
        billing: "course_start",
        first_month: "1",
        signup_months: "2",
        months_total: "4",
        registration_id: REG,
      },
    },
  },
};
const invoicePaid = (id = "evt_paid") => ({
  id,
  type: "invoice.paid",
  data: { object: oldInvoice },
});
const subscriptions = {
  sub_old: {
    id: "sub_old",
    status: "trialing",
    metadata: { registration_id: REG },
  },
};

describe("invoice.paid on a subscription no sign-up holds", () => {
  it("the sign-up points at another one: the money is recorded on it, the owner is told", async () => {
    const tables = tablesWith("sub_new");
    const out = await run(invoicePaid(), tables, {
      subscriptions,
      invoices: [oldInvoice],
    });
    expect(out.status).toBe(200);
    const reg = tables["registrations"]![0]!;
    expect(reg).toMatchObject({
      payment_status: "paid",
      // Still pointing at the newer one: its own charges follow it.
      stripe_subscription_id: "sub_new",
      subscription_status: "incomplete",
      months_paid: 2,
    });
    expect(tables["registration_payments"]).toEqual([
      expect.objectContaining({
        registration_id: REG,
        kind: "month",
        method: "card_online",
        amount_lei: 1000,
        month_from: 1,
        month_to: 2,
        stripe_ref: "in_old",
      }),
    ]);
    expect(tables["audit_logs"]).toEqual([
      expect.objectContaining({
        actor: "system",
        action: "second_subscription_paid",
        registration_id: REG,
        details: expect.objectContaining({
          paid_subscription: "sub_old",
          registration_subscription: "sub_new",
          invoice: "in_old",
          amount_lei: 1000,
        }),
      }),
    ]);
  });

  it("recorded once, by the invoice, when another event brings it again", async () => {
    const tables = tablesWith("sub_new");
    const stripe = { subscriptions, invoices: [oldInvoice] };
    await run(invoicePaid("evt_1"), tables, stripe);
    const again = await run(invoicePaid("evt_2"), tables, stripe);
    expect(again.status).toBe(200);
    expect(tables["registration_payments"]).toHaveLength(1);
  });

  it("the sign-up has no subscription saved: it takes this one", async () => {
    const tables = tablesWith(null);
    const out = await run(invoicePaid(), tables, {
      subscriptions,
      invoices: [oldInvoice],
    });
    expect(out.status).toBe(200);
    expect(tables["registrations"]![0]).toMatchObject({
      payment_status: "paid",
      stripe_subscription_id: "sub_old",
      subscription_status: "trialing",
      months_paid: 2,
    });
    expect(tables["registration_payments"]).toHaveLength(1);
    expect(tables["audit_logs"]).toEqual([]);
  });

  it("the sign-up that holds it is recorded as before, with no alert", async () => {
    const tables = tablesWith("sub_old");
    await run(invoicePaid(), tables, { subscriptions, invoices: [oldInvoice] });
    expect(tables["registrations"]![0]).toMatchObject({
      payment_status: "paid",
      stripe_subscription_id: "sub_old",
    });
    expect(tables["audit_logs"]).toEqual([]);
  });
});

describe("hosted Checkout paid while another subscription is live", () => {
  const session = {
    id: "evt_cs",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_1",
        mode: "subscription",
        payment_status: "paid",
        subscription: "sub_checkout",
        metadata: { registration_id: REG, months_total: "4" },
      },
    },
  };
  const checkoutSub = {
    id: "sub_checkout",
    status: "trialing",
    cancel_at: 1810000000,
    metadata: { registration_id: REG },
  };

  it("the one it held is live (paid): the owner is told two were paid", async () => {
    const tables = tablesWith("sub_old");
    const out = await run(session, tables, {
      subscriptions: { ...subscriptions, sub_checkout: checkoutSub },
      invoices: [],
    });
    expect(out.status).toBe(200);
    expect(tables["registrations"]![0]!["stripe_subscription_id"]).toBe(
      "sub_checkout",
    );
    expect(tables["audit_logs"]).toEqual([
      expect.objectContaining({
        action: "second_subscription_paid",
        details: expect.objectContaining({
          paid_subscription: "sub_checkout",
          registration_subscription: "sub_old",
          registration_subscription_status: "trialing",
        }),
      }),
    ]);
  });

  it("the one it held ended unpaid: simply replaced, no alert", async () => {
    const tables = tablesWith("sub_old");
    await run(session, tables, {
      subscriptions: {
        sub_old: { id: "sub_old", status: "incomplete_expired", metadata: {} },
        sub_checkout: checkoutSub,
      },
      invoices: [],
    });
    expect(tables["audit_logs"]).toEqual([]);
  });

  it("not found by the session: the sign-up the subscription names", async () => {
    const tables = tablesWith(null);
    const noMeta = {
      ...session,
      data: {
        object: { ...session.data.object, metadata: { months_total: "4" } },
      },
    };
    const out = await run(noMeta, tables, {
      subscriptions: { sub_checkout: checkoutSub },
      invoices: [],
    });
    expect(out.status).toBe(200);
    expect(tables["registrations"]![0]).toMatchObject({
      payment_status: "paid",
      stripe_subscription_id: "sub_checkout",
    });
  });
});
