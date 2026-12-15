import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Audit 14 Dec 2026, package A (payments & refunds). */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const fn = (name: string) => read(`supabase/functions/${name}/index.ts`);

describe("A1: create-checkout takes only the kids deposit", () => {
  const src = fn("create-checkout");
  it("refuses every other course type with 410", () => {
    expect(src).toContain('const ACCEPTED_COURSE_TYPE = "kids_deposit";');
    const gate = src.slice(
      src.indexOf("if (courseType !== ACCEPTED_COURSE_TYPE)"),
    );
    expect(gate.slice(0, 400)).toContain("status: 410");
  });
  it("has no group/private pricing left", () => {
    for (const s of [
      "groupMonthlyUnitAmount",
      "privateLessonUnitAmount",
      "privateDiscountFor",
      '"group"',
      '"private"',
    ])
      expect(src).not.toContain(s);
  });
  it("the webhook still records the deposit", () => {
    expect(fn("stripe-webhook")).toContain(
      'session.metadata?.course_type === "kids_deposit"',
    );
  });
});

import {
  computeGroupCancelRefund,
  signupInvoiceMonths,
  splitSignupCharge,
} from "../../supabase/functions/_shared/group-refund";
import { groupBillingTiming } from "../../supabase/functions/_shared/group-billing-timing";
import { mergeChargeRefund } from "../../supabase/functions/_shared/refund-ledger";

describe("A7: after the start, months not begun come back", () => {
  // Course starts Mon 5 Jan 2026, 4 months. Sign-up on 4 Feb 2026, one day
  // before month 2 begins: the sign-up invoice pays months 1 and 2.
  const start = "2026-01-05";
  const signedUpAt = "2026-02-04T09:00:00Z";
  const t = groupBillingTiming({
    startDate: start,
    monthsTotal: 4,
    now: new Date(signedUpAt),
  });
  if (!t.ok) throw new Error("timing");
  const months = signupInvoiceMonths({
    billing: "course_start",
    signup_months: String(t.timing.monthsAtSignup),
    first_month: "1",
    months_total: "4",
  });
  const charges = splitSignupCharge(
    {
      paymentId: "pi_signup",
      amountBani: 100_000,
      stripeFeeBani: 2_000,
      chargedAt: signedUpAt,
    },
    months,
    start,
  );
  // Two lessons a week, Mon + Thu, from the start.
  const sessions: string[] = [];
  for (
    let d = Date.parse("2026-01-05T16:00:00Z");
    d < Date.parse("2026-05-05");
    d += 86_400_000
  ) {
    const day = new Date(d).getUTCDay();
    if (day === 1 || day === 4) sessions.push(new Date(d).toISOString());
  }

  it("the sign-up paid months 1 and 2", () => {
    expect(t.timing.monthsAtSignup).toBe(2);
    expect(months).toEqual([1, 2]);
  });

  it("cancelled on 4 Feb (in month 1): month 2 comes back in full minus its Stripe fee", () => {
    const b = computeGroupCancelRefund({
      charges,
      courseStartDate: start,
      sessionStarts: sessions,
      cancelledAt: "2026-02-04T12:00:00Z",
      signedUpAt,
      withdrawalDays: 0,
    });
    // Past the test lessons: month 1's remaining lessons are credit, not money.
    expect(b.case).toBe("credit");
    expect(b.periodStart?.slice(0, 10)).toBe("2026-01-04"); // 5 Jan 00:00 Bucharest
    expect(b.futureMonthsBani).toBe(50_000);
    expect(b.feeBani).toBe(1_000);
    expect(b.refundBani).toBe(49_000);
    expect(b.refunds).toEqual([{ paymentId: "pi_signup", amountBani: 49_000 }]);
  });

  it("the month under way is the one containing the cancellation, not the latest paid", () => {
    const b = computeGroupCancelRefund({
      charges,
      courseStartDate: start,
      sessionStarts: sessions,
      cancelledAt: "2026-02-04T12:00:00Z",
      signedUpAt,
      withdrawalDays: 0,
    });
    expect(b.periodEnd?.slice(0, 10)).toBe("2026-02-04"); // 5 Feb 00:00 Bucharest
  });
});

describe("A8: refunded_amount accumulates per charge", () => {
  it("a second charge adds; a repeat of the same charge does not", () => {
    let r = mergeChargeRefund({}, "ch_1", 50_000);
    expect(r.total).toBe(50_000);
    r = mergeChargeRefund(r.ledger, "ch_2", 30_000);
    expect(r.total).toBe(80_000);
    r = mergeChargeRefund(r.ledger, "ch_1", 20_000); // late, smaller event
    expect(r.total).toBe(80_000);
    r = mergeChargeRefund(r.ledger, "ch_1", 60_000); // a further partial refund
    expect(r.total).toBe(90_000);
  });
  it("the webhook writes the sum and resolves invoice payments", () => {
    const src = fn("stripe-webhook");
    expect(src).toContain("refunded_amount: total,");
    expect(src).toContain("invoicePayments.list(");
    expect(src).not.toMatch(/[^_]refunded_amount: charge\.amount_refunded,/);
  });
});

describe("A2: full-pay refund is claimed and idempotent", () => {
  const src = fn("admin-registrations");
  it("claims refunded_at before Stripe and sends an idempotency key", () => {
    const claim = src.indexOf(".update({ refunded_at: claimedAt })");
    const call = src.indexOf(
      "idempotencyKey: `refund_${id}_${paymentIntentId}`",
    );
    expect(claim).toBeGreaterThan(-1);
    expect(call).toBeGreaterThan(claim);
    expect(src.slice(claim, call)).toContain('.is("refunded_at", null)');
  });
});

describe("A3: a paid trial lead is refunded as private lessons", () => {
  it("trial counts as a private purchase", () => {
    expect(fn("admin-registrations")).toContain(
      'const isPrivatePurchase = formType === "private" || formType === "trial";',
    );
  });
});

describe("A4/A5: one open payment per sign-up; pending never overwrites settled", () => {
  for (const [name, keep] of [
    ["create-payment-intent", "pi_"],
    ["create-checkout-session", "cs_"],
  ] as const) {
    it(name, () => {
      const src = fn(name);
      expect(src).toContain(`closeOtherStripePayments(stripe, `);
      expect(src).toContain(`"${keep}")`);
      expect(src).toContain(
        `.not("payment_status", "in", '("paid","free","refunded")')`,
      );
      expect(src).toContain("stripe_subscription_id");
    });
  }
  it("a second one-time payment is reported to the owner", () => {
    const src = fn("stripe-webhook");
    expect(src.match(/await alertSecondOneTimePayment\(/g)?.length).toBe(2);
  });
});

describe("A6/A9: failure states", () => {
  const src = fn("stripe-webhook");
  it("past_due only for a paying student; a declined first invoice is failed", () => {
    expect(src).toMatch(
      /payment_status: "past_due" \}\)\s*\.eq\("stripe_subscription_id", subId\)\s*\.eq\("payment_status", "paid"\)/,
    );
    expect(src).toMatch(
      /payment_status: "failed" \}\)\s*\.eq\("stripe_subscription_id", subId\)/,
    );
  });
  it("free and card_saved are settled", () => {
    expect(src).toContain(
      `const SETTLED_PAYMENT_STATES = '("paid","refunded","free","card_saved")';`,
    );
  });
});

describe("A11: discount metadata", () => {
  it("is 15 for every discount", () => {
    const src = fn("create-payment-intent");
    expect(src).not.toMatch(/\? "15"\s*: "10"/);
    expect(
      src.match(/discount_applied: discountApplied \? "15" : "0"/g)?.length,
    ).toBe(2);
  });
});
