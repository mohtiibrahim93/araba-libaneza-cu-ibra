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

function run(
  existing: Record<string, unknown> | null,
  payment_status = "pending",
) {
  const created: unknown[] = [];
  const cancelled: string[] = [];
  const regRow = {
    id: REG,
    form_type: "group",
    payment_status,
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
      const q: Record<string, unknown> = {
        select: () => q,
        update: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data:
            table === "registrations" ? regRow : { start_date: "2027-01-09" },
          error: null,
        }),
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve({ data: null, error: null }).then(ok),
      };
      return q;
    },
  };
  class FakeStripe {
    subscriptions = {
      retrieve: async () => {
        if (!existing) throw new Error("no such subscription");
        return existing;
      },
      cancel: async (id: string) => (cancelled.push(id), {}),
      create: async (params: unknown) => (
        created.push(params),
        {
          id: "sub_new",
          status: "incomplete",
          latest_invoice: {
            amount_due: 50000,
            confirmation_secret: { client_secret: "secret_new" },
          },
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
  }));
}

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

  it("an unpaid first payment is reused, as before", async () => {
    const out = await run({
      id: "sub_old",
      status: "incomplete",
      metadata: courseStart,
      latest_invoice: {
        amount_due: 50000,
        confirmation_secret: { client_secret: "secret_old" },
      },
    });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({
      clientSecret: "secret_old",
      subscriptionId: "sub_old",
    });
    expect(out.created).toEqual([]);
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
      const out = await run({
        id: "sub_old",
        status: "incomplete",
        metadata: {
          billing: "course_start",
          first_month: "2",
          signup_months: "1",
          charges: "3",
        },
        latest_invoice: {
          amount_due: 50000,
          confirmation_secret: { client_secret: "secret_old" },
        },
      });
      expect(out.status).toBe(200);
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
