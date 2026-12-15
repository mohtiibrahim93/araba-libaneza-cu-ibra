import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEdgeHandler, loadEdgeModule } from "./helpers/edge-handler";

/**
 * create-subscription never makes a second subscription for a course whose
 * first one is live (review, 30 Nov 2026): one paid a moment ago (trialing or
 * active, before the webhook marked the row paid), or one Stripe is still
 * charging (past_due). An unpaid one is reused as before; an ended one is
 * followed by a new one. The real handler, with Stripe and the database
 * stubbed.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const REG = "11111111-2222-4333-8444-555555555555";

type RunOpts = {
  payment_status?: string;
  /** Status of the PaymentIntent behind the earlier subscription's first invoice. */
  intentStatus?: string;
  /** voidInvoice throws; the invoice then reads as this status. */
  voidFails?: string;
  /** subscriptions.cancel throws; the subscription then reads as this status. */
  cancelFails?: string;
  /** subscriptions.retrieve of the saved one throws this (else Stripe answers). */
  retrieveError?: unknown;
  /** The save of the new subscription matches no row (the sign-up changed). */
  saveMatches?: boolean;
};

function run(
  existing: Record<string, unknown> | null,
  optsOrStatus: RunOpts | string = {},
) {
  const opts: RunOpts =
    typeof optsOrStatus === "string"
      ? { payment_status: optsOrStatus }
      : optsOrStatus;
  const created: unknown[] = [];
  const cancelled: string[] = [];
  const voided: string[] = [];
  const intentsRead: string[] = [];
  const saves: Array<{ patch: Record<string, unknown>; filters: string[] }> =
    [];
  const regRow = {
    id: REG,
    form_type: "group",
    payment_status: opts.payment_status ?? "pending",
    stripe_subscription_id: existing ? "sub_old" : null,
    email: "student@example.test",
    quantity: 1,
    level: "A1",
    cohort_id: "c1",
    format: "online",
    lead_status: "new",
    plan: "monthly",
  };
  const db = {
    auth: {},
    from: (table: string) => {
      let patch: Record<string, unknown> | null = null;
      const filters: string[] = [];
      const q: Record<string, unknown> = {
        select: () => q,
        update: (p: Record<string, unknown>) => ((patch = p), q),
        eq: (k: string, v: unknown) => (filters.push(`${k}=${v}`), q),
        or: (expr: string) => (filters.push(`or(${expr})`), q),
        not: (k: string, op: string, v: string) => (
          filters.push(`not ${k} ${op} ${v}`),
          q
        ),
        is: (k: string, v: unknown) => (filters.push(`${k} is ${v}`), q),
        maybeSingle: async () => ({
          data:
            table === "registrations" ? regRow : { start_date: "2027-01-09" },
          error: null,
        }),
        then: (ok: (v: unknown) => unknown) => {
          if (patch) saves.push({ patch, filters });
          return Promise.resolve({
            data: patch && opts.saveMatches !== false ? [{ id: REG }] : [],
            error: null,
          }).then(ok);
        },
      };
      return q;
    },
  };
  const subStatus: Record<string, string> = {};
  class FakeStripe {
    subscriptions = {
      retrieve: async (id: string) => {
        if (id === "sub_old") {
          if (opts.retrieveError) throw opts.retrieveError;
          if (!existing)
            throw Object.assign(new Error("No such subscription"), {
              code: "resource_missing",
              statusCode: 404,
            });
          return subStatus[id]
            ? { ...existing, status: subStatus[id] }
            : existing;
        }
        return { id, status: subStatus[id] ?? "incomplete" };
      },
      cancel: async (id: string) => {
        if (opts.cancelFails && id === "sub_old") {
          subStatus[id] = opts.cancelFails;
          throw new Error("Stripe said no");
        }
        cancelled.push(id);
        subStatus[id] = "canceled";
        return {};
      },
      create: async (params: unknown) => (
        created.push(params),
        {
          id: "sub_new",
          status: "incomplete",
          latest_invoice: {
            id: "in_new",
            status: "open",
            amount_due: 50000,
            confirmation_secret: { client_secret: "pi_new_secret_new" },
          },
        }
      ),
    };
    invoices = {
      voidInvoice: async (id: string) => {
        if (opts.voidFails && id === "in_old")
          throw new Error("Stripe said no");
        voided.push(id);
        return { id, status: "void" };
      },
      retrieve: async (id: string) => ({
        id,
        status: id === "in_old" && opts.voidFails ? opts.voidFails : "open",
      }),
    };
    paymentIntents = {
      retrieve: async (id: string) => (
        intentsRead.push(id),
        {
          id,
          status:
            id === "pi_old"
              ? (opts.intentStatus ?? "requires_payment_method")
              : "requires_payment_method",
        }
      ),
    };
    customers = {
      list: async () => ({ data: [{ id: "cus_1" }] }),
      create: async () => ({ id: "cus_1" }),
    };
  }
  let handler!: (req: Request) => Promise<Response>;
  loadEdgeHandler(
    "supabase/functions/create-subscription/index.ts",
    {
      "https://deno.land/std@0.190.0/http/server.ts": {
        serve: (fn: typeof handler) => {
          handler = fn;
        },
      },
      "https://esm.sh/stripe@18.5.0": { default: FakeStripe },
      "https://esm.sh/@supabase/supabase-js@2.57.2": { createClient: () => db },
      "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
      "../_shared/group-enrolment.ts": {
        groupEnrolmentError: async () => null,
      },
      "../_shared/early-start.ts": { earlyStartGate: async () => null },
      "../_shared/registration-plan.ts": {
        applyPlanChange: async () => "monthly",
        groupOwnPrice: async () => null,
        planOptions: () => ({}),
      },
      "../_shared/verified-registration-owner.ts": {
        verifiedRegistrationOwner: async () => true,
      },
      "../_shared/prices.ts": loadEdgeModule(
        "supabase/functions/_shared/prices.ts",
        {},
      ),
    },
    {
      STRIPE_PUBLISHABLE_KEY: "pk_test_x",
      STRIPE_SECRET_KEY: "sk_test_x",
      STRIPE_GROUP_PRODUCT_ID: "prod_x",
    },
  );
  return handler(
    new Request("https://example.test/create-subscription", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ registrationId: REG, name: "Student" }),
    }),
  ).then(async (res) => ({
    status: res.status,
    body: (await res.json()) as Record<string, unknown>,
    created,
    cancelled,
    voided,
    intentsRead,
    saves,
  }));
}

const timingModule = loadEdgeModule(
  "supabase/functions/_shared/group-billing-timing.ts",
  {},
) as {
  groupBillingTiming: (i: Record<string, unknown>) => {
    ok: boolean;
    timing: Record<string, unknown>;
  };
  billingMetadata: (t: unknown) => Record<string, string>;
};
/** The billing metadata a subscription made at `now` carries (course from 9 Jan 2027, 4 months). */
const metaAt = (now: string) =>
  timingModule.billingMetadata(
    timingModule.groupBillingTiming({
      startDate: "2027-01-09",
      monthsTotal: 4,
      now: new Date(now),
    }).timing,
  );

/** An unpaid subscription made with the given terms, as Stripe returns it. */
const unpaid = (
  metadata: Record<string, string>,
  over: { unit_amount?: number; quantity?: number; amount_due?: number } = {},
) => ({
  id: "sub_old",
  status: "incomplete",
  metadata: { ...metadata, months_total: "4", quantity: "1" },
  items: {
    data: [
      {
        quantity: over.quantity ?? 1,
        price: { unit_amount: over.unit_amount ?? 50000 },
      },
    ],
  },
  latest_invoice: {
    id: "in_old",
    status: "open",
    amount_due: over.amount_due ?? 50000,
    confirmation_secret: { client_secret: "pi_old_secret_old" },
  },
});

const courseStart = {
  billing: "course_start",
  first_month: "1",
  signup_months: "1",
  charges: "4",
};

describe("a live subscription is never followed by a second one", () => {
  it("paid a moment ago (trialing / active), before the webhook marked the row paid", async () => {
    for (const status of ["trialing", "active"]) {
      const out = await run({ id: "sub_old", status, metadata: courseStart });
      expect(out.status).toBe(409);
      expect(out.body["code"]).toBe("subscription_live");
      expect(out.body["error"]).toBe(
        "Plata acestui curs este deja făcută sau în curs de confirmare, așa că nu mai e nimic de plătit aici. Vezi cursul în Contul meu sau scrie-ne pe WhatsApp. / This course is already paid, or the payment is being confirmed, so there is nothing more to pay here. See the course in My account or message us on WhatsApp.",
      );
      expect(out.created).toEqual([]);
    }
  });

  it("still being charged (past_due, unpaid)", async () => {
    for (const status of ["past_due", "unpaid"]) {
      const out = await run(
        { id: "sub_old", status, metadata: courseStart },
        "past_due",
      );
      expect(out.status).toBe(409);
      expect(out.body["code"]).toBe("subscription_live");
      expect(out.created).toEqual([]);
    }
  });

  it("an unpaid first payment is reused, as before, when it charges the same", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    try {
      const out = await run(unpaid(metaAt("2026-12-02T10:00:00Z")));
      expect(out.status).toBe(200);
      expect(out.body).toMatchObject({
        clientSecret: "pi_old_secret_old",
        subscriptionId: "sub_old",
        amount: 50000,
      });
      expect(out.created).toEqual([]);
      expect(out.voided).toEqual([]);
      expect(out.cancelled).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("an ended one (or none that Stripe knows) is followed by a new one", async () => {
    for (const existing of [
      { id: "sub_old", status: "incomplete_expired", metadata: courseStart },
      { id: "sub_old", status: "canceled", metadata: courseStart },
      null,
    ]) {
      const out = await run(existing);
      expect(out.status).toBe(200);
      expect(out.body["subscriptionId"]).toBe("sub_new");
      expect(out.created).toHaveLength(1);
    }
  });

  it("/checkout shows the server's message when it refuses", () => {
    const page = read("src/pages/Checkout.tsx");
    expect(page).toContain(
      '(typeof body?.error === "string" && body.error) ||',
    );
    expect(page).toContain("setError(msg);");
  });
});

describe("a late joiner pays from month 1 (owner, 2 Dec 2026)", () => {
  const at = (date: string) => Date.parse(`${date}T07:00:00Z`) / 1000;

  it("joining in month 2: months 1–2 on the first invoice, then 9 March and 9 April", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-20T10:00:00Z"));
    try {
      const out = await run(null);
      expect(out.status).toBe(200);
      const params = out.created[0] as Record<string, any>;
      expect(params["add_invoice_items"]).toEqual([
        {
          quantity: 2,
          price_data: {
            currency: "ron",
            product: "prod_x",
            unit_amount: 50000,
          },
        },
      ]);
      expect(params["items"][0]).toMatchObject({
        quantity: 1,
        price_data: { unit_amount: 50000, recurring: { interval: "month" } },
      });
      expect(params["trial_end"]).toBe(at("2027-03-09"));
      expect(params["cancel_at"]).toBe(at("2027-05-09"));
      expect(params["metadata"]).toMatchObject({
        billing: "course_start",
        first_month: "1",
        joined_month: "2",
        signup_months: "2",
        charges: "3",
        charge_dates: "2027-03-09,2027-04-09",
        months_total: "4",
      });
      // What /checkout is told: 1,000 lei now, then the two dates.
      expect(out.body).toMatchObject({
        amount: 100000,
        monthlyAmount: 50000,
        billing: {
          firstMonth: 1,
          joinedMonth: 2,
          monthsAtSignup: 2,
          charges: 3,
          chargeDates: ["2027-03-09", "2027-04-09"],
        },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("an unpaid one made before that rule (paid from the month joined) is closed and replaced", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-02-20T10:00:00Z"));
    try {
      const out = await run(
        unpaid({
          billing: "course_start",
          first_month: "2",
          signup_months: "1",
          charges: "3",
        }),
      );
      expect(out.status).toBe(200);
      expect(out.voided).toEqual(["in_old"]);
      expect(out.cancelled).toEqual(["sub_old"]);
      expect(out.body["subscriptionId"]).toBe("sub_new");
      expect(
        (out.created[0] as Record<string, any>)["add_invoice_items"][0][
          "quantity"
        ],
      ).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

/**
 * An unpaid subscription is replaced only safely (review of 2 Dec 2026):
 * reused when it charges exactly what one made now would (all the billing
 * metadata, the price, the quantity, the first invoice's amount); otherwise
 * its first invoice is voided and it is cancelled before a new one is made.
 * A payment already under way on it is refused, not cut off; a failure to
 * close it stops there; and the new one is saved only over what was read.
 */
describe("an unpaid subscription is replaced only when nothing can still pay it", () => {
  const NOW = "2027-02-20T10:00:00Z";
  const meta = () => metaAt(NOW);
  const lateJoiner = (
    over: Record<string, string> = {},
    terms: Parameters<typeof unpaid>[1] = {},
  ) => unpaid({ ...meta(), ...over }, { amount_due: 100000, ...terms });
  const at = async (fn: () => Promise<void>) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
    try {
      await fn();
    } finally {
      vi.useRealTimers();
    }
  };

  it("the same terms: reused, and the amount is months 1–2 (1,000 lei)", () =>
    at(async () => {
      const out = await run(lateJoiner());
      expect(out.status).toBe(200);
      expect(out.body).toMatchObject({
        subscriptionId: "sub_old",
        amount: 100000,
        billing: { monthsAtSignup: 2, joinedMonth: 2, charges: 3 },
      });
      expect(out.created).toEqual([]);
    }));

  it("anything different is closed (invoice voided, then cancelled) and replaced", () =>
    at(async () => {
      const variants: Array<ReturnType<typeof unpaid>> = [
        lateJoiner({ charge_dates: "2027-03-10,2027-04-09" }),
        lateJoiner({ cancel_at: String(Number(meta()["cancel_at"]) + 3600) }),
        lateJoiner({ joined_month: "1" }),
        lateJoiner({ signup_months: "1" }),
        lateJoiner({ charges: "4" }),
        lateJoiner({}, { unit_amount: 45000 }),
        lateJoiner({}, { quantity: 2 }),
        // The one-month amount of before: months 1–2 are 1,000 lei now.
        lateJoiner({}, { amount_due: 50000 }),
      ];
      for (const existing of variants) {
        const out = await run(existing);
        expect(out.status).toBe(200);
        expect(out.voided).toEqual(["in_old"]);
        expect(out.cancelled).toEqual(["sub_old"]);
        expect(out.created).toHaveLength(1);
        expect(out.body["subscriptionId"]).toBe("sub_new");
      }
    }));

  it("an unpaid one with no confirmable invoice is closed too, never left beside the new one", () =>
    at(async () => {
      const existing = lateJoiner();
      existing.latest_invoice.confirmation_secret = {
        client_secret: null as unknown as string,
      };
      const out = await run(existing);
      expect(out.cancelled).toEqual(["sub_old"]);
      expect(out.created).toHaveLength(1);
    }));

  it("a payment under way on it (3-D Secure, processing, paid) is refused with a message /checkout shows", () =>
    at(async () => {
      for (const intentStatus of [
        "requires_action",
        "processing",
        "succeeded",
      ]) {
        const out = await run(lateJoiner({ charges: "4" }), { intentStatus });
        expect(out.status).toBe(409);
        expect(out.body["code"]).toBe("payment_in_progress");
        expect(out.body["error"]).toContain("Plata acestui curs e în curs");
        expect(out.body["error"]).toContain(
          "A payment for this course is in progress",
        );
        expect(out.intentsRead).toEqual(["pi_old"]);
        expect(out.voided).toEqual([]);
        expect(out.cancelled).toEqual([]);
        expect(out.created).toEqual([]);
      }
    }));

  it("an invoice already paid (the webhook not there yet) is refused the same way", () =>
    at(async () => {
      const existing = lateJoiner({ charges: "4" });
      existing.latest_invoice.status = "paid";
      const out = await run(existing);
      expect(out.status).toBe(409);
      expect(out.body["code"]).toBe("payment_in_progress");
      expect(out.created).toEqual([]);
    }));

  it("when the invoice cannot be voided or the subscription cancelled, no new one is made", () =>
    at(async () => {
      const voidFails = await run(lateJoiner({ charges: "4" }), {
        voidFails: "open",
      });
      expect(voidFails.status).toBe(500);
      expect(voidFails.cancelled).toEqual([]);
      expect(voidFails.created).toEqual([]);
      const cancelFails = await run(lateJoiner({ charges: "4" }), {
        cancelFails: "incomplete",
      });
      expect(cancelFails.status).toBe(500);
      expect(cancelFails.created).toEqual([]);
      // Paid between the check and the void: refused, not replaced.
      const paidMeanwhile = await run(lateJoiner({ charges: "4" }), {
        voidFails: "paid",
      });
      expect(paidMeanwhile.status).toBe(409);
      expect(paidMeanwhile.created).toEqual([]);
    }));

  it("voided or cancelled a moment ago by another request is fine", () =>
    at(async () => {
      const out = await run(lateJoiner({ charges: "4" }), {
        voidFails: "void",
        cancelFails: "canceled",
      });
      expect(out.status).toBe(200);
      expect(out.created).toHaveLength(1);
    }));

  it("Stripe not answering about the saved one stops there; only one it does not know is replaced", () =>
    at(async () => {
      const out = await run(lateJoiner(), {
        retrieveError: Object.assign(new Error("timeout"), {
          type: "StripeConnectionError",
        }),
      });
      expect(out.status).toBe(500);
      expect(out.created).toEqual([]);
    }));

  it("the new one is saved only over the subscription read at the start and never over settled money", () =>
    at(async () => {
      const out = await run(lateJoiner({ charges: "4" }));
      expect(out.status).toBe(200);
      const save = out.saves.find((x) => x.patch["stripe_subscription_id"]);
      expect(save?.patch).toMatchObject({
        stripe_subscription_id: "sub_new",
        payment_status: "pending",
      });
      expect(save?.filters).toEqual(
        expect.arrayContaining([
          `id=${REG}`,
          "or(stripe_subscription_id.eq.sub_old,stripe_subscription_id.eq.sub_new)",
          'not payment_status in ("paid","free","refunded")',
        ]),
      );
      const first = await run(null);
      expect(
        first.saves.find((x) => x.patch["stripe_subscription_id"])?.filters,
      ).toContain(
        "or(stripe_subscription_id.is.null,stripe_subscription_id.eq.sub_new)",
      );
    }));

  it("the sign-up changed meanwhile (paid, or another subscription saved): the new one is closed, nothing to pay", () =>
    at(async () => {
      const out = await run(null, { saveMatches: false });
      expect(out.status).toBe(409);
      expect(out.body["code"]).toBe("payment_in_progress");
      expect(out.body["clientSecret"]).toBeUndefined();
      expect(out.voided).toEqual(["in_new"]);
      expect(out.cancelled).toEqual(["sub_new"]);
    }));
});
