import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  bucharestDate,
  bucharestDayStart,
  calendarDaysBetween,
  computeGroupCancelRefund,
  signupInvoiceMonths,
  splitSignupCharge,
} from "../../supabase/functions/_shared/group-refund";

// Owner's rule, 8 November 2026: 500 lei a month, 8 lessons, Stripe kept 10 lei.
const MONTH = 50_000;
const FEE = 1_000;
const START_DATE = "2026-11-02";
const charge = (chargedAt: string, amountBani = MONTH, id = "ch_1") => ({
  paymentId: id,
  amountBani,
  stripeFeeBani: FEE,
  chargedAt,
});
const NOVEMBER = [
  "2026-11-02T16:00:00Z",
  "2026-11-04T16:00:00Z",
  "2026-11-09T16:00:00Z",
  "2026-11-11T16:00:00Z",
  "2026-11-16T16:00:00Z",
  "2026-11-18T16:00:00Z",
  "2026-11-23T16:00:00Z",
  "2026-11-25T16:00:00Z",
];

describe("Bucharest calendar dates", () => {
  it("reads the date in Bucharest, not UTC", () => {
    // 22:30 UTC on 31 Oct is 00:30 on 1 Nov in Bucharest (UTC+2 after DST).
    expect(bucharestDate("2026-10-31T22:30:00Z")).toBe("2026-11-01");
    // Summer time: 21:30 UTC on 30 Jun is 00:30 on 1 Jul (UTC+3).
    expect(bucharestDate("2026-06-30T21:30:00Z")).toBe("2026-07-01");
  });

  it("counts whole calendar days", () => {
    expect(calendarDaysBetween("2026-10-26", "2026-11-02")).toBe(7);
    expect(calendarDaysBetween("2026-11-02", "2026-11-02")).toBe(0);
    // Across the end of DST (25 Oct 2026) a day is still a day.
    expect(calendarDaysBetween("2026-10-24", "2026-10-26")).toBe(2);
  });
});

describe("cancelling a monthly group", () => {
  it("7+ days before the start: the month back minus only the Stripe fee", () => {
    const r = computeGroupCancelRefund({
      charges: [charge("2026-10-20T10:00:00Z")],
      courseStartDate: START_DATE,
      sessionStarts: NOVEMBER,
      cancelledAt: "2026-10-26T10:00:00Z",
    });
    expect(r.case).toBe("before_start_full");
    expect(r.refundBani).toBe(49_000);
    expect(r.refunds).toEqual([{ paymentId: "ch_1", amountBani: 49_000 }]);
  });

  it("2 days before the start: still back minus only the Stripe fee", () => {
    const r = computeGroupCancelRefund({
      charges: [charge("2026-10-20T10:00:00Z")],
      courseStartDate: START_DATE,
      sessionStarts: NOVEMBER,
      cancelledAt: "2026-10-31T10:00:00Z",
    });
    expect(r.refundBani).toBe(49_000);
  });

  it("after lesson 1: 7 of 8 lessons back minus the Stripe fee", () => {
    const r = computeGroupCancelRefund({
      charges: [charge("2026-11-01T10:00:00Z")],
      courseStartDate: START_DATE,
      sessionStarts: NOVEMBER,
      currentPeriodEnd: "2026-12-01T10:00:00Z",
      cancelledAt: "2026-11-03T10:00:00Z",
    });
    expect(r.case).toBe("current_month");
    expect(r.eligibleBani).toBe(43_750);
    expect(r.refundBani).toBe(42_750); // 437.50 - 10
  });

  it("after lesson 3: no money back, the 5 unused lessons become credit", () => {
    const r = computeGroupCancelRefund({
      charges: [charge("2026-11-01T10:00:00Z")],
      courseStartDate: START_DATE,
      sessionStarts: NOVEMBER,
      currentPeriodEnd: "2026-12-01T10:00:00Z",
      cancelledAt: "2026-11-10T10:00:00Z",
    });
    expect(r.case).toBe("credit");
    expect(r.refundBani).toBe(0);
    expect(r.refunds).toEqual([]);
    expect(r.creditBani).toBe(31_250); // 312.50 lei
  });

  it("does not refund what was already refunded", () => {
    const r = computeGroupCancelRefund({
      charges: [{ ...charge("2026-10-20T10:00:00Z"), refundedBani: 10_000 }],
      courseStartDate: START_DATE,
      sessionStarts: NOVEMBER,
      cancelledAt: "2026-10-26T10:00:00Z",
    });
    expect(r.refundBani).toBe(39_000);
  });

  it("returns nothing when nothing was paid", () => {
    const r = computeGroupCancelRefund({
      charges: [],
      courseStartDate: START_DATE,
      sessionStarts: NOVEMBER,
      cancelledAt: "2026-10-26T10:00:00Z",
    });
    expect(r.case).toBe("nothing_paid");
    expect(r.refundBani).toBe(0);
  });
});

describe("the admin cancel uses the owner's rule", () => {
  const handler = readFileSync(
    resolve(process.cwd(), "supabase/functions/admin-registrations/index.ts"),
    "utf8",
  );

  it("computes the refund with computeGroupCancelRefund", () => {
    expect(handler).toContain('from "../_shared/group-refund.ts"');
    expect(handler).toContain("computeGroupCancelRefund(");
  });

  it("no longer uses the old 5-day prorated window", () => {
    expect(handler).not.toContain("GRACE_DAYS");
  });

  it("reads the cohort's real lessons", () => {
    const block = handler.slice(
      handler.indexOf('action === "cancel_subscription"'),
    );
    expect(block).toContain('.from("cohort_sessions")');
  });
});

/**
 * A late joiner's sign-up invoice pays several course months (owner, 2 Dec
 * 2026). The reviewer's example (2 Dec 2026): A1 online at 500 lei a month,
 * course from 9 January 2027, joined on 20 February (month 2), paid 1,000 lei
 * for months 1–2, cancels on 26 February. The invoice is split into its two
 * months, each with its own course month as its period.
 */
describe("a sign-up invoice that paid several months", () => {
  const at = (d: string) => `${d}T16:00:00.000Z`;
  // Eight lessons a month, in each course month (9th to 9th).
  const LESSONS = [
    // month 1: 9 Jan – 9 Feb
    "2027-01-09",
    "2027-01-12",
    "2027-01-16",
    "2027-01-19",
    "2027-01-23",
    "2027-01-26",
    "2027-01-30",
    "2027-02-02",
    // month 2: 9 Feb – 9 Mar
    "2027-02-09",
    "2027-02-13",
    "2027-02-16",
    "2027-02-20",
    "2027-02-23",
    "2027-02-27",
    "2027-03-02",
    "2027-03-06",
    // month 3: 9 Mar – 9 Apr
    "2027-03-09",
    "2027-03-13",
    "2027-03-16",
    "2027-03-20",
    "2027-03-23",
    "2027-03-27",
    "2027-03-30",
    "2027-04-03",
  ].map(at);
  const SIGNED_UP = "2027-02-20T10:00:00.000Z";
  const invoice = {
    paymentId: "pi_signup",
    amountBani: 100_000,
    stripeFeeBani: 2_000,
    chargedAt: "2027-02-20T10:01:00.000Z",
  };
  const meta = {
    billing: "course_start",
    first_month: "1",
    joined_month: "2",
    signup_months: "2",
    charges: "3",
    months_total: "4",
  };
  const split = () =>
    splitSignupCharge(invoice, signupInvoiceMonths(meta), "2027-01-09");
  const base = {
    courseStartDate: "2027-01-09",
    sessionStarts: LESSONS,
    // Stripe's period end for the subscription: the first monthly charge.
    currentPeriodEnd: "2027-03-09T07:00:00.000Z",
    cancelledAt: "2027-02-26T10:00:00.000Z",
    signedUpAt: SIGNED_UP,
  };

  it("is split into months 1 and 2: 500 lei each, one payment, each its course month", () => {
    expect(signupInvoiceMonths(meta)).toEqual([1, 2]);
    expect(split()).toEqual([
      {
        paymentId: "pi_signup",
        amountBani: 50_000,
        refundedBani: 0,
        stripeFeeBani: 1_000,
        chargedAt: invoice.chargedAt,
        // Midnight in Bucharest (UTC+2 in winter).
        periodStart: "2027-01-08T22:00:00.000Z",
        periodEnd: "2027-02-08T22:00:00.000Z",
      },
      {
        paymentId: "pi_signup",
        amountBani: 50_000,
        refundedBani: 0,
        stripeFeeBani: 1_000,
        chargedAt: invoice.chargedAt,
        periodStart: "2027-02-08T22:00:00.000Z",
        periodEnd: "2027-03-08T22:00:00.000Z",
      },
    ]);
  });

  it("after the 14 days' rules (none here): 3 of month 2's 8 lessons are credit, 187.50 lei, not 600", () => {
    const before = computeGroupCancelRefund({
      ...base,
      charges: [invoice],
      withdrawalDays: 0,
    });
    // What it was: the whole invoice taken as one month from the sign-up.
    expect(before.creditBani).toBe(60_000);
    const r = computeGroupCancelRefund({
      ...base,
      charges: split(),
      withdrawalDays: 0,
    });
    expect(r).toMatchObject({
      case: "credit",
      lessonsInMonth: 8,
      lessonsHeld: 5,
      lessonsNotHeld: 3,
      chargedBani: 50_000,
      creditBani: 18_750,
      refundBani: 0,
      refunds: [],
    });
  });

  it("within the 14 days with the request to start early: only the 2 lessons since joining are kept", () => {
    const r = computeGroupCancelRefund({
      ...base,
      charges: split(),
      withdrawalDays: 14,
      startedAtRequest: true,
    });
    expect(r.case).toBe("withdrawal");
    // 20 and 23 February, at 62.50 lei each; the 11 lessons before the
    // sign-up were never given to this student.
    expect(r.lessonsHeld).toBe(2);
    expect(r.eligibleBani).toBe(87_500);
    expect(r.refundBani).toBe(87_500);
    // One refund line for the one payment, whatever the months.
    expect(r.refunds).toEqual([{ paymentId: "pi_signup", amountBani: 87_500 }]);
    // Without the request everything comes back.
    expect(
      computeGroupCancelRefund({
        ...base,
        charges: split(),
        withdrawalDays: 14,
      }).refunds,
    ).toEqual([{ paymentId: "pi_signup", amountBani: 100_000 }]);
  });

  it("within the 14 days, lessons kept across two charges, each at its own month", () => {
    // Joined 30 January (month 1, one month at sign-up), month 2 charged on
    // 9 February, withdrew on 10 February: lessons 30 Jan and 2 Feb of
    // month 1 and 9 Feb of month 2 were given.
    const signup = splitSignupCharge(
      { ...invoice, amountBani: 50_000, chargedAt: "2027-01-30T08:00:00.000Z" },
      signupInvoiceMonths({ ...meta, joined_month: "1", signup_months: "1" }),
      "2027-01-09",
    );
    const r = computeGroupCancelRefund({
      ...base,
      charges: [
        ...signup,
        {
          paymentId: "pi_month2",
          amountBani: 50_000,
          stripeFeeBani: 1_000,
          chargedAt: "2027-02-09T07:00:10.000Z",
        },
      ],
      cancelledAt: "2027-02-10T10:00:00.000Z",
      signedUpAt: "2027-01-30T07:59:00.000Z",
      withdrawalDays: 14,
      startedAtRequest: true,
    });
    expect(r.case).toBe("withdrawal");
    expect(r.lessonsHeld).toBe(3);
    expect(r.refunds).toEqual([
      { paymentId: "pi_signup", amountBani: 50_000 - 12_500 },
      { paymentId: "pi_month2", amountBani: 50_000 - 6_250 },
    ]);
  });

  it("before the start, or not split: as before", () => {
    // Older subscriptions (no course billing) stay one charge.
    expect(signupInvoiceMonths({ months_total: "4" })).toEqual([]);
    expect(splitSignupCharge(invoice, [], "2027-01-09")).toEqual([invoice]);
    expect(splitSignupCharge(invoice, [1, 2], null)).toEqual([invoice]);
    // Sign-ups of 29 Nov – 2 Dec 2026 paid from the month joined.
    expect(
      signupInvoiceMonths({
        billing: "course_start",
        first_month: "3",
        signup_months: "2",
        months_total: "4",
      }),
    ).toEqual([3, 4]);
    // Never past the course's months.
    expect(
      signupInvoiceMonths({ ...meta, signup_months: "9", months_total: "4" }),
    ).toEqual([1, 2, 3, 4]);
  });

  it("a refund already made comes off the latest months first; the Stripe fee is shared", () => {
    const parts = splitSignupCharge(
      {
        ...invoice,
        amountBani: 100_001,
        refundedBani: 60_000,
        stripeFeeBani: 2_001,
      },
      [1, 2],
      "2027-01-09",
    );
    expect(
      parts.map((p) => [p.amountBani, p.refundedBani, p.stripeFeeBani]),
    ).toEqual([
      [50_000, 9_999, 1_000],
      [50_001, 50_001, 1_001],
    ]);
  });

  it("the admin splits the sign-up invoice before working the cancellation out", () => {
    const handler = readFileSync(
      resolve(process.cwd(), "supabase/functions/admin-registrations/index.ts"),
      "utf8",
    );
    const block = handler.slice(
      handler.indexOf('action === "cancel_subscription"'),
    );
    expect(block).toContain(
      'signup: inv.billing_reason === "subscription_create"',
    );
    expect(block).toContain(
      "splitSignupCharge(charge, signupMonths, courseStartDate)",
    );
  });
});

describe("summer and winter midnight in Bucharest", () => {
  it("is 21:00 UTC in summer and 22:00 UTC in winter, the day before", () => {
    expect(bucharestDayStart("2027-07-09")).toBe("2027-07-08T21:00:00.000Z");
    expect(bucharestDayStart("2027-01-09")).toBe("2027-01-08T22:00:00.000Z");
  });
});
