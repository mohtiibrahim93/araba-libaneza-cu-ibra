import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CHARGE_HOUR_UTC,
  MIN_FIRST_CHARGE_LEAD_MS,
  billingMetadata,
  billingSummary,
  billingSummaryFromMetadata,
  groupBillingTiming,
} from "../../supabase/functions/_shared/group-billing-timing";
import { groupMonths } from "../../supabase/functions/_shared/group-months";

/**
 * Monthly group billing follows the course start, not the sign-up date
 * (owner, 29 Nov 2026): month 1 at sign-up, then the course start date's
 * monthly anniversaries, nothing after the last month. Someone joining a
 * group already under way pays every month from month 1, the months missed
 * included (owner, 2 Dec 2026): months 1 to the one under way at sign-up,
 * then the group's dates.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const at = (date: string) => Date.parse(`${date}T07:00:00Z`) / 1000;
const plan = (startDate: string | null, monthsTotal: number, now: string) => {
  const r = groupBillingTiming({ startDate, monthsTotal, now: new Date(now) });
  if (!r.ok) throw new Error(r.reason);
  return r.timing;
};

describe("when a monthly group subscription charges", () => {
  it("signed up before the start: now, then 9 Feb, 9 Mar, 9 Apr, and nothing after", () => {
    const t = plan("2027-01-09", 4, "2026-11-28T21:25:00Z");
    expect(t).toEqual({
      firstMonth: 1,
      joinedMonth: 1,
      monthsAtSignup: 1,
      trialEnd: at("2027-02-09"),
      cancelAt: at("2027-05-09"),
      recurringCharges: 3,
      charges: 4,
      chargeDates: ["2027-02-09", "2027-03-09", "2027-04-09"],
    });
  });

  it("charges on the days the admin's month plan says months 2–4 are due", () => {
    const t = plan("2027-01-09", 4, "2026-11-28T21:25:00Z");
    const due = groupMonths({ total: 4, startDate: "2027-01-09", rows: [] })
      .months.slice(1)
      .map((m) => m.dueFrom);
    expect(t.chargeDates).toEqual(due);
  });

  it("joined during month 1: pays month 1 in full now, then follows the group", () => {
    const t = plan("2027-01-09", 4, "2027-01-20T10:00:00Z");
    expect(t.firstMonth).toBe(1);
    expect(t.joinedMonth).toBe(1);
    expect(t.monthsAtSignup).toBe(1);
    expect(t.chargeDates).toEqual(["2027-02-09", "2027-03-09", "2027-04-09"]);
    expect(t.cancelAt).toBe(at("2027-05-09"));
    expect(t.charges).toBe(4);
  });

  it("the owner's example: joining in month 2 pays months 1–2 now, then 9 March and 9 April", () => {
    // A1 online, 500 lei a month, 4 months from 9 January 2027; 20 February
    // is in month 2 (9 February – 9 March).
    const t = plan("2027-01-09", 4, "2027-02-20T10:00:00Z");
    expect(t).toEqual({
      firstMonth: 1,
      joinedMonth: 2,
      monthsAtSignup: 2,
      trialEnd: at("2027-03-09"),
      cancelAt: at("2027-05-09"),
      recurringCharges: 2,
      charges: 3,
      chargeDates: ["2027-03-09", "2027-04-09"],
    });
    // 1,000 lei at sign-up (two months at 500), then 500 on each date.
    expect(500 * t.monthsAtSignup).toBe(1000);
  });

  it("joined after month 2: pays months 1 to the one under way now, then the months left", () => {
    // 20 March: month 3 (9 March – 9 April) is under way.
    const t = plan("2027-01-09", 4, "2027-03-20T10:00:00Z");
    expect(t.firstMonth).toBe(1);
    expect(t.joinedMonth).toBe(3);
    expect(t.monthsAtSignup).toBe(3);
    expect(t.chargeDates).toEqual(["2027-04-09"]);
    expect(t.trialEnd).toBe(at("2027-04-09"));
    expect(t.cancelAt).toBe(at("2027-05-09"));
    expect(t.charges).toBe(2);
  });

  it("every month of the course is paid once, whenever the sign-up", () => {
    // Every day from a month before the start to the last month, at two
    // times of day: the sign-up and the later charges always add up to the
    // whole course, from month 1, on the group's own dates.
    const start = "2027-01-09";
    const plan9 = groupMonths({ total: 9, startDate: start, rows: [] });
    for (
      let ms = Date.parse("2026-12-01T00:00:00Z");
      ms < Date.parse("2027-10-08T00:00:00Z");
      ms += 11 * 3_600_000
    ) {
      const t = plan(start, 9, new Date(ms).toISOString());
      expect(t.firstMonth).toBe(1);
      expect(t.monthsAtSignup + t.recurringCharges).toBe(9);
      expect(t.monthsAtSignup).toBeGreaterThanOrEqual(t.joinedMonth);
      expect(t.monthsAtSignup).toBeLessThanOrEqual(t.joinedMonth + 1);
      expect(t.chargeDates).toEqual(
        plan9.months.slice(t.monthsAtSignup).map((m) => m.dueFrom),
      );
    }
  });

  it("joined in the last month: every month at sign-up, the subscription ends with the course", () => {
    const t = plan("2027-01-09", 4, "2027-04-20T10:00:00Z");
    expect(t.firstMonth).toBe(1);
    expect(t.joinedMonth).toBe(4);
    expect(t.monthsAtSignup).toBe(4);
    expect(t.recurringCharges).toBe(0);
    expect(t.charges).toBe(1);
    expect(t.chargeDates).toEqual([]);
    expect(t.trialEnd).toBe(at("2027-05-09"));
    expect(t.cancelAt).toBe(t.trialEnd);
  });

  it("the next month starts within 48 hours: the sign-up pays it too, the dates stay on the 9th", () => {
    // 19 hours before 9 February: Stripe Checkout refuses a trial_end that
    // close, and the month starts the next morning anyway.
    const t = plan("2027-01-09", 4, "2027-02-08T12:00:00Z");
    expect(t.firstMonth).toBe(1);
    expect(t.monthsAtSignup).toBe(2);
    expect(t.chargeDates).toEqual(["2027-03-09", "2027-04-09"]);
    expect(t.trialEnd).toBe(at("2027-03-09"));
    expect(t.cancelAt).toBe(at("2027-05-09"));
    // Same money as without the edge: 4 months, in 3 payments.
    expect(t.monthsAtSignup + t.recurringCharges).toBe(4);
    expect(t.charges).toBe(3);
  });

  it("a late joiner whose next month starts within 48 hours pays it too", () => {
    // 8 March 12:00: month 2 under way, month 3 starts the next morning.
    const t = plan("2027-01-09", 4, "2027-03-08T12:00:00Z");
    expect(t.joinedMonth).toBe(2);
    expect(t.monthsAtSignup).toBe(3);
    expect(t.chargeDates).toEqual(["2027-04-09"]);
    expect(t.trialEnd).toBe(at("2027-04-09"));
    expect(t.cancelAt).toBe(at("2027-05-09"));
  });

  it("48 hours and 10 minutes or more is far enough; the first charge is never sooner", () => {
    // 10 minutes over Checkout's 48 hours: the page may open a few minutes
    // after the dates are worked out (review, 30 Nov 2026).
    expect(MIN_FIRST_CHARGE_LEAD_MS).toBe((48 * 60 + 10) * 60 * 1000);
    const exactly = plan("2027-01-09", 4, "2027-02-07T06:50:00Z");
    expect(exactly.monthsAtSignup).toBe(1);
    expect(exactly.trialEnd).toBe(at("2027-02-09"));
    // 48 hours to the minute is no longer far enough: two months now.
    const tight = plan("2027-01-09", 4, "2027-02-07T07:00:00Z");
    expect(tight.monthsAtSignup).toBe(2);
    expect(tight.trialEnd).toBe(at("2027-03-09"));
    expect(plan("2027-01-09", 4, "2027-02-07T06:50:01Z").monthsAtSignup).toBe(
      2,
    );
    for (const now of [
      "2026-11-28T21:25:00Z",
      "2027-01-08T23:59:00Z",
      "2027-02-07T06:50:01Z",
      "2027-02-07T07:00:01Z",
      "2027-02-09T06:59:00Z",
      "2027-02-09T07:00:00Z",
      "2027-04-08T12:00:00Z",
      "2027-05-08T12:00:00Z",
    ]) {
      const t = plan("2027-01-09", 4, now);
      expect(t.trialEnd * 1000 - Date.parse(now)).toBeGreaterThanOrEqual(
        (48 * 60 + 10) * 60 * 1000,
      );
      expect(t.cancelAt).toBeGreaterThanOrEqual(t.trialEnd);
    }
  });

  it("the last month, close to its end: one payment, ends no sooner than 48 hours and 10 minutes", () => {
    const t = plan("2027-01-09", 4, "2027-05-08T12:00:00Z");
    expect(t.joinedMonth).toBe(4);
    expect(t.monthsAtSignup).toBe(4);
    expect(t.charges).toBe(1);
    // 48 h 10 min from the end of the hour now is in (13:00), rounded up to
    // the hour: 10 May 14:00.
    expect(t.trialEnd).toBe(Date.parse("2027-05-10T14:00:00Z") / 1000);
    expect(t.cancelAt).toBe(t.trialEnd);
  });

  it("no charge left: every request in the same hour (the idempotency key's) sends the same dates", () => {
    // create-checkout-session keys its Stripe request by the hour; a second
    // request in that hour with another trial_end would be refused by Stripe.
    const hour = [
      "2027-05-08T12:00:00Z",
      "2027-05-08T12:00:01Z",
      "2027-05-08T12:30:00Z",
      "2027-05-08T12:59:59.999Z",
    ].map((now) => plan("2027-01-09", 4, now));
    for (const t of hour) {
      expect(t.trialEnd).toBe(hour[0]!.trialEnd);
      expect(t.cancelAt).toBe(hour[0]!.cancelAt);
    }
    // Still at least the minimum away from the last moment of the hour.
    expect(
      hour[0]!.trialEnd * 1000 - Date.parse("2027-05-08T12:59:59.999Z"),
    ).toBeGreaterThanOrEqual(MIN_FIRST_CHARGE_LEAD_MS);
    // The next hour moves on by an hour.
    expect(plan("2027-01-09", 4, "2027-05-08T13:00:00Z").trialEnd).toBe(
      hour[0]!.trialEnd + 3600,
    );
  });

  it("create-checkout-session works the dates out from the moment its key's hour comes from", () => {
    const fn = read("supabase/functions/create-checkout-session/index.ts");
    expect(fn).toContain("now: new Date(nowMs)");
    expect(fn).toContain("Math.floor(nowMs / 3_600_000)");
  });

  it("a course whose last month has ended is not charged", () => {
    expect(
      groupBillingTiming({
        startDate: "2027-01-09",
        monthsTotal: 4,
        now: new Date("2027-05-09T07:00:00Z"),
      }),
    ).toEqual({ ok: false, reason: "course_over" });
  });

  it("without a start date there is nothing to follow", () => {
    for (const startDate of [null, undefined, "", "soon"])
      expect(
        groupBillingTiming({ startDate, monthsTotal: 4, now: new Date() }),
      ).toEqual({ ok: false, reason: "no_start_date" });
  });

  it("a course starting on the 31st: months fall on the last day of shorter months", () => {
    // 31 December → 31 January, 28 February, 31 March: what Stripe does
    // with a 31 January anchor, and what group-months.ts shows.
    const dec = plan("2026-12-31", 4, "2026-12-01T10:00:00Z");
    expect(dec.chargeDates).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(dec.cancelAt).toBe(at("2027-04-30"));
    expect(dec.chargeDates).toEqual(
      groupMonths({ total: 4, startDate: "2026-12-31", rows: [] })
        .months.slice(1)
        .map((m) => m.dueFrom),
    );
  });

  it("a course starting on 31 January: Stripe keeps the 28th after February (at most 3 days early)", () => {
    // The first charge falls on 28 February; Stripe bills every month on
    // that day of the month from then on. The dates given are Stripe's, and
    // the end is the end of the last month Stripe bills, so no fifth charge.
    const t = plan("2027-01-31", 4, "2026-12-01T10:00:00Z");
    expect(t.trialEnd).toBe(at("2027-02-28"));
    expect(t.chargeDates).toEqual(["2027-02-28", "2027-03-28", "2027-04-28"]);
    expect(t.cancelAt).toBe(at("2027-05-28"));
    expect(t.charges).toBe(4);
  });

  it("charges at 07:00 UTC: the same Bucharest date in winter and summer", () => {
    expect(CHARGE_HOUR_UTC).toBe(7);
    const t = plan("2027-01-09", 9, "2026-11-28T21:25:00Z");
    const day = (s: number) =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest" }).format(
        new Date(s * 1000),
      );
    expect(day(t.trialEnd)).toBe("2027-02-09");
    expect(day(t.cancelAt)).toBe("2027-10-09");
    expect(t.chargeDates).toHaveLength(8);
    for (const d of t.chargeDates) expect(day(at(d))).toBe(d);
  });

  it("travels in Stripe metadata and comes back the same", () => {
    const t = plan("2027-01-09", 9, "2027-02-08T12:00:00Z");
    const meta = billingMetadata(t);
    for (const v of Object.values(meta)) expect(v.length).toBeLessThan(500);
    expect(meta["cancel_at"]).toBe(String(t.cancelAt));
    expect(billingSummaryFromMetadata(meta)).toEqual(billingSummary(t));
    expect(billingSummaryFromMetadata({})).toBeNull();
    expect(billingSummaryFromMetadata(null)).toBeNull();
    // A late joiner: from month 1, the month joined beside it.
    const late = billingMetadata(plan("2027-01-09", 9, "2027-03-20T10:00:00Z"));
    expect(late).toMatchObject({
      first_month: "1",
      joined_month: "3",
      signup_months: "3",
    });
  });

  it("reads an older subscription's metadata (before 2 Dec 2026: paid from the month joined)", () => {
    expect(
      billingSummaryFromMetadata({
        billing: "course_start",
        first_month: "3",
        signup_months: "1",
        charges: "2",
        charge_dates: "2027-04-09",
      }),
    ).toEqual({
      firstMonth: 3,
      joinedMonth: 3,
      monthsAtSignup: 1,
      charges: 2,
      chargeDates: ["2027-04-09"],
    });
  });
});

describe("the subscriptions are built from it", () => {
  it("create-subscription: month 1 on the first invoice, then trial_end and cancel_at", () => {
    const src = read("supabase/functions/create-subscription/index.ts");
    expect(src).toContain("groupBillingTiming({ startDate, monthsTotal })");
    expect(src).toContain("add_invoice_items: [");
    expect(src).toContain("quantity: quantity * signupMonths");
    expect(src).toContain("trial_end: plannedTiming.trialEnd");
    expect(src).toContain('proration_behavior: "none"');
    expect(src).toContain('payment_behavior: "default_incomplete"');
    expect(src).toContain('expand: ["latest_invoice.confirmation_secret"]');
    expect(src).toContain("billingMetadata(plannedTiming)");
    // The one-time item has no "recurring": it is charged once.
    const item = src.slice(
      src.indexOf("add_invoice_items: ["),
      src.indexOf("trial_end: plannedTiming.trialEnd"),
    );
    expect(item).not.toContain("recurring");
    expect(src).toContain('code: "course_over"');
  });

  it("the hosted Checkout fallback does the same, within Checkout's 48 hours", () => {
    const src = read("supabase/functions/create-checkout-session/index.ts");
    expect(src).toMatch(
      /groupBillingTiming\(\{\s*startDate,\s*monthsTotal,\s*now: new Date\(nowMs\),\s*\}\)/,
    );
    expect(src).toContain("trial_end: planned.trialEnd");
    expect(src).toContain("quantity: quantity * planned.monthsAtSignup");
    expect(src).toContain("billingMetadata(planned)");
    const hook = read("supabase/functions/stripe-webhook/index.ts");
    // The webhook ends it at the planned cancel_at, without prorating.
    expect(hook).toContain("sub.metadata?.cancel_at");
    expect(hook).toContain('proration_behavior: "none"');
  });

  it("the webhook reads an invoice's subscription in both API shapes", () => {
    const hook = read("supabase/functions/stripe-webhook/index.ts");
    expect(hook).toContain("shape.parent?.subscription_details?.subscription");
    expect(hook).toContain("shape.subscription");
    expect(hook).not.toContain("invoice.subscription as string");
    expect(hook).toContain("const subId = invoiceSubscriptionId(invoice);");
  });

  it("only invoices that took money count as paid months", () => {
    const hook = read("supabase/functions/stripe-webhook/index.ts");
    expect(hook).toContain("if (!((invoice.amount_paid ?? 0) > 0)) {");
    expect(
      hook.split("(inv: Stripe.Invoice) => (inv.amount_paid ?? 0) > 0").length -
        1,
    ).toBe(2);
    expect(hook).not.toContain("paidInvoices.data.length");
  });
});

describe("what /checkout says (owner, 2 Dec 2026)", () => {
  const terms = async (
    startDate: string,
    now: string,
    english: boolean,
    months = 4,
  ) => {
    const { subscriptionTerms } = await import("@/lib/subscriptionTerms");
    return subscriptionTerms({
      english,
      monthlyBani: 50000,
      monthsTotal: months,
      billing: billingSummary(plan(startDate, months, now)),
    });
  };

  it("a late joiner in month 2: months 1–2 now, then 500 lei on 9 March and 9 April", async () => {
    const ro = await terms("2027-01-09", "2027-02-20T10:00:00Z", false);
    expect(ro.text).toContain(
      "Acum plătești lunile 1–2 (1.000 lei), apoi 500 lei pe 9 martie și 9 aprilie 2027",
    );
    expect(ro.text).toContain("Total 2.000 lei.");
    expect(ro.title).toBe("Abonament lunar · 4 luni");
    const en = await terms("2027-01-09", "2027-02-20T10:00:00Z", true);
    expect(en.text).toContain(
      "You pay months 1–2 now (1,000 lei), then 500 lei on 9 March and 9 April 2027",
    );
    expect(en.text).toContain("Total 2,000 lei.");
    // Nothing says the months missed are not paid.
    for (const t of [ro.text, en.text])
      expect(t).not.toMatch(
        /luna aceasta și următoarea|this month and the next/,
      );
  });

  it("signed up before the start or during month 1: the first month now", async () => {
    for (const now of ["2026-11-28T21:25:00Z", "2027-01-20T10:00:00Z"]) {
      const ro = await terms("2027-01-09", now, false);
      expect(ro.text).toContain(
        "Acum plătești prima lună (500 lei), apoi 500 lei pe 9 februarie, 9 martie și 9 aprilie 2027",
      );
      const en = await terms("2027-01-09", now, true);
      expect(en.text).toContain(
        "You pay the first month now (500 lei), then 500 lei on 9 February, 9 March and 9 April 2027",
      );
    }
  });

  it("the next month within 48 hours: included, and said why", async () => {
    const ro = await terms("2027-01-09", "2027-02-08T12:00:00Z", false);
    expect(ro.text).toContain("Acum plătești lunile 1–2 (1.000 lei)");
    expect(ro.text).toContain(
      "Luna 2 este inclusă pentru că începe în mai puțin de 48 de ore.",
    );
    // A late joiner in month 2, month 3 the next morning: months 1–3.
    const late = await terms("2027-01-09", "2027-03-08T12:00:00Z", true);
    expect(late.text).toContain(
      "You pay months 1–3 now (1,500 lei), then 500 lei on 9 April 2027",
    );
    expect(late.text).toContain(
      "Month 3 is included because it starts in less than 48 hours.",
    );
    // Joined in month 2 with no month starting soon: no such sentence.
    expect(
      (await terms("2027-01-09", "2027-02-20T10:00:00Z", false)).text,
    ).not.toContain("inclusă");
  });

  it("joining in the last month: everything now, nothing after", async () => {
    const ro = await terms("2027-01-09", "2027-04-20T10:00:00Z", false);
    expect(ro.text).toContain(
      "Acum plătești lunile 1–4 (2.000 lei). Nu urmează alte plăți.",
    );
    const en = await terms("2027-01-09", "2027-04-20T10:00:00Z", true);
    expect(en.text).toContain(
      "You pay months 1–4 now (2,000 lei). No further payments follow.",
    );
  });

  it("a long course names the first and the last date; dates across a new year carry both years", async () => {
    const ro = await terms("2027-01-09", "2026-11-28T21:25:00Z", false, 9);
    expect(ro.text).toContain(
      "apoi câte 500 lei pe lună, automat, în ziua de început a cursului: prima plată pe 9 februarie 2027, ultima pe 9 septembrie 2027.",
    );
    const { dayList } = await import("@/lib/subscriptionTerms");
    expect(dayList(["2026-12-09", "2027-01-09", "2027-02-09"], false)).toBe(
      "9 decembrie 2026, 9 ianuarie și 9 februarie 2027",
    );
    expect(dayList(["2026-12-09", "2027-01-09", "2027-02-09"], true)).toBe(
      "9 December 2026, 9 January and 9 February 2027",
    );
    expect(dayList(["2027-04-09"], true)).toBe("9 April 2027");
  });
});
