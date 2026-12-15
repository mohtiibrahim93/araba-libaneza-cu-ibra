import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildAccount,
  buildEnrolment,
  type AccountCohortRow,
  type AccountRegistrationRow,
} from "@/lib/myAccount";

/**
 * "Contul meu" after a withdrawal, and before the first payment (owner, 29
 * Nov 2026). The QA run: an unpaid A1 sign-up, withdrawn the same evening,
 * still showed "Lună de plătit", "Luna 1: de plătit", "Lunile se plătesc
 * automat…" and the 14-day refund promise, although nothing was paid.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const TODAY = "2026-11-28";

const cohort = (over: Partial<AccountCohortRow> = {}): AccountCohortRow => ({
  id: "c1",
  status: "forming",
  level: "A1",
  format: "online",
  start_date: "2027-01-09",
  price_lei: null,
  title_ro: null,
  title_en: null,
  schedule_label_ro: null,
  schedule_label_en: null,
  ...over,
});
const reg = (
  over: Partial<AccountRegistrationRow> = {},
): AccountRegistrationRow => ({
  id: "r1",
  form_type: "group",
  level: "A1",
  format: "online",
  created_at: "2026-11-28T21:25:00Z",
  payment_status: "pending",
  months_total: 4,
  subscription_status: "incomplete_expired",
  canceled_at: null,
  refunded_amount: null,
  quantity: 1,
  cohort_id: "c1",
  plan: "monthly",
  registration_payments: [],
  ...over,
});
const withdrawal = {
  kind: "withdrawal" as const,
  requestedAt: "2026-11-28T21:26:00Z",
};

describe("after a withdrawal or cancellation", () => {
  it("unpaid: nothing due, no month to pay, no subscription line, no pay button", () => {
    const e = buildEnrolment(reg(), cohort(), TODAY, withdrawal);
    expect(e.withdrawn).toBe(true);
    expect(e.monthsStatus).toBeNull();
    expect(e.nextPayment).toBeNull();
    expect(e.firstPayment).toBeNull();
    expect(e.subscription).toBe(false);
    expect(e.paidLei).toBe(0);
    expect(e.withdrawalUntil).toBeNull();
    expect(e.canCancel).toBe(false);
  });

  it("stays withdrawn once the owner has handled the request; a handled move is over", () => {
    const rows = [reg(), reg({ id: "r2" })];
    const out = buildAccount(rows, [cohort()], TODAY, [
      {
        registration_id: "r1",
        kind: "withdrawal",
        requested_at: "2026-11-28T21:26:00Z",
        handled_at: "2026-11-28T21:44:00Z",
      },
      {
        registration_id: "r2",
        kind: "transfer",
        requested_at: "2026-11-28T21:26:00Z",
        handled_at: "2026-11-28T21:44:00Z",
      },
    ]);
    const r1 = out.find((e) => e.id === "r1")!;
    const r2 = out.find((e) => e.id === "r2")!;
    expect(r1.withdrawn).toBe(true);
    expect(r1.request).toEqual({ ...withdrawal, handled: true });
    expect(r1.monthsStatus).toBeNull();
    expect(r2.withdrawn).toBe(false);
    expect(r2.request).toBeNull();
  });

  it("an open move request is not a withdrawal: the student still owes the month", () => {
    const e = buildEnrolment(reg(), cohort(), TODAY, {
      kind: "transfer",
      requestedAt: "2026-11-28T21:26:00Z",
    });
    expect(e.withdrawn).toBe(false);
    expect(e.monthsStatus).toBe("unpaid");
  });

  it("paid: the money received is known, so the refund sentence can be said", () => {
    const e = buildEnrolment(
      reg({
        payment_status: "paid",
        subscription_status: "trialing",
        registration_payments: [
          {
            kind: "month",
            method: "card_online",
            amount_lei: "500.00",
            paid_at: "2026-11-28T21:30:00Z",
            month_from: 1,
            month_to: 1,
          },
        ],
      }),
      cohort(),
      TODAY,
      { kind: "cancellation", requestedAt: "2026-12-20T10:00:00Z" },
    );
    expect(e.withdrawn).toBe(true);
    expect(e.paidLei).toBe(500);
    expect(e.subscription).toBe(false);
    expect(e.monthsStatus).toBeNull();
  });

  it("a granted month is not money", () => {
    const e = buildEnrolment(
      reg({
        payment_status: "free",
        registration_payments: [
          {
            kind: "credit",
            method: "credit",
            amount_lei: 0,
            paid_at: "2026-11-28T21:30:00Z",
            month_from: 1,
            month_to: 1,
          },
        ],
      }),
      cohort(),
      TODAY,
      withdrawal,
    );
    expect(e.paidLei).toBe(0);
  });

  it("the page: the refund promise only when something was paid, else 'nothing to pay, nothing to refund'", () => {
    const page = read("src/pages/MyAccount.tsx");
    expect(page).toContain(
      'withdrawnNothing: "Retras: nimic de plătit, nimic de returnat."',
    );
    expect(page).toContain(
      'withdrawnNothing: "Withdrawn: nothing to pay, nothing to refund."',
    );
    expect(page).toMatch(
      /paid\s*\?\s*`Ai trimis retragerea din contract pe \$\{when\}\. Îți returnăm sumele cuvenite în cel mult 14 zile\.`\s*:\s*`Ai trimis retragerea din contract pe \$\{when\}\.`/,
    );
    expect(page).toMatch(
      /paid\s*\?\s*`You sent your withdrawal from the contract on \$\{when\}\. We refund what is due to you within 14 days\.`\s*:\s*`You sent your withdrawal from the contract on \$\{when\}\.`/,
    );
    expect(page).toContain("{e.withdrawn && !paid && (");
    // No "due" month and no "Lună de plătit" badge once out.
    expect(page).toContain("const out = e.left || e.withdrawn;");
    expect(page).toContain("m.due && !out");
  });
});

describe("a live subscription", () => {
  it("is only active, trialing, past_due or unpaid", () => {
    for (const status of ["active", "trialing", "past_due", "unpaid"]) {
      const e = buildEnrolment(
        reg({ payment_status: "paid", subscription_status: status }),
        cohort(),
        TODAY,
      );
      expect(e.subscription).toBe(true);
      expect(e.noPaymentReason).toBe("subscription");
    }
    for (const status of ["incomplete", "incomplete_expired", "canceled", null])
      expect(
        buildEnrolment(reg({ subscription_status: status }), cohort(), TODAY)
          .subscription,
      ).toBe(false);
  });
});

describe("first month not paid yet, still in the group", () => {
  it("shows the amount and the checkout link the payment emails use", () => {
    const e = buildEnrolment(
      reg({ payment_status: "unpaid", subscription_status: null }),
      cohort(),
      TODAY,
    );
    expect(e.noPaymentReason).toBe("not_started");
    expect(e.firstPayment).toEqual({
      amountLei: 500,
      months: 1,
      plan: "monthly",
      url: "/checkout?courseType=group&registrationId=r1&plan=monthly",
      billing: {
        firstMonth: 1,
        joinedMonth: 1,
        monthsAtSignup: 1,
        charges: 4,
        chargeDates: ["2027-02-09", "2027-03-09", "2027-04-09"],
      },
      monthlyLei: 500,
    });
    // The same address as the "finish your payment" email.
    const holds = read("supabase/functions/_shared/group-holds.ts");
    expect(holds).toContain('new URLSearchParams({ courseType: "group" })');
    expect(holds).toContain('params.set("registrationId", r.id)');
    expect(holds).toContain(
      'params.set("plan", r.plan === "full" ? "full" : "monthly")',
    );
  });

  it("a pay-in-full sign-up is asked the whole course", () => {
    const e = buildEnrolment(
      reg({ payment_status: "unpaid", plan: "full" }),
      cohort(),
      TODAY,
    );
    expect(e.firstPayment?.plan).toBe("full");
    expect(e.firstPayment?.amountLei).toBe(1700);
    expect(e.firstPayment?.url).toContain("plan=full");
  });

  it("the group's own price, and two months when the next starts within 48 hours", () => {
    const e = buildEnrolment(
      reg({ payment_status: "expired" }),
      cohort({
        status: "in_progress",
        price_lei: 450,
        start_date: "2026-10-29",
      }),
      // 28 Nov 12:00: month 2 starts on 29 Nov, within 48 hours.
      TODAY,
    );
    expect(e.firstPayment).toMatchObject({ amountLei: 900, months: 2 });
  });

  it("no button once withdrawn, left, finished, or paid", () => {
    expect(
      buildEnrolment(
        reg({ payment_status: "unpaid" }),
        cohort(),
        TODAY,
        withdrawal,
      ).firstPayment,
    ).toBeNull();
    expect(
      buildEnrolment(
        reg({ payment_status: "unpaid", canceled_at: "2026-11-28T22:00:00Z" }),
        cohort(),
        TODAY,
      ).firstPayment,
    ).toBeNull();
    expect(
      buildEnrolment(
        reg({ payment_status: "unpaid" }),
        cohort({ status: "completed" }),
        TODAY,
      ).firstPayment,
    ).toBeNull();
    expect(
      buildEnrolment(
        reg({ payment_status: "free", subscription_status: null }),
        cohort(),
        TODAY,
      ).firstPayment,
    ).toBeNull();
  });

  it("the page offers 'Finalizează plata' / 'Complete payment'", () => {
    const page = read("src/pages/MyAccount.tsx");
    expect(page).toContain('firstPay: "Finalizează plata"');
    expect(page).toContain('firstPay: "Complete payment"');
    expect(page).toContain("<a href={e.firstPayment.url}>");
  });
});

describe("money received by any route counts (review, 30 Nov 2026)", () => {
  // A private package paid by card: Stripe marks the sign-up paid, and no
  // registration_payments row is written for it.
  const privatePaid = (over: Partial<AccountRegistrationRow> = {}) =>
    reg({
      form_type: "private",
      level: null,
      cohort_id: null,
      months_total: null,
      plan: null,
      quantity: 10,
      payment_status: "paid",
      paid_at: "2026-11-28T21:30:00Z",
      subscription_status: null,
      registration_payments: [],
      ...over,
    });

  it("a paid private package that withdraws: money received, so the refund sentence", () => {
    const e = buildEnrolment(privatePaid(), null, TODAY, withdrawal);
    expect(e.withdrawn).toBe(true);
    expect(e.paidLei).toBe(0);
    expect(e.moneyReceived).toBe(true);
    expect(e.lessons).toBe(10);
  });

  it("by the delete rule: paid_at, paid / past_due / refunded, a refund, a charging subscription", () => {
    for (const over of [
      { payment_status: "pending" },
      { payment_status: "past_due", paid_at: null },
      { payment_status: "refunded", paid_at: null },
      {
        payment_status: "unpaid",
        paid_at: null,
        refunded_at: "2026-11-29T10:00:00Z",
      },
    ])
      expect(
        buildEnrolment(privatePaid(over), null, TODAY, withdrawal)
          .moneyReceived,
      ).toBe(true);
    // A group payment from before the month rows: paid, no row.
    expect(
      buildEnrolment(
        reg({
          payment_status: "paid",
          paid_at: "2026-11-01T10:00:00Z",
          subscription_status: null,
        }),
        cohort(),
        TODAY,
        withdrawal,
      ).moneyReceived,
    ).toBe(true);
  });

  it("nothing received: an unpaid, expired or free sign-up, a granted month", () => {
    for (const payment_status of [
      "unpaid",
      "pending",
      "expired",
      "failed",
      "free",
    ])
      expect(
        buildEnrolment(
          reg({ payment_status, subscription_status: "incomplete_expired" }),
          cohort(),
          TODAY,
          withdrawal,
        ).moneyReceived,
      ).toBe(false);
    expect(
      buildEnrolment(
        reg({
          payment_status: "free",
          registration_payments: [
            {
              kind: "credit",
              method: "credit",
              amount_lei: 0,
              paid_at: "2026-11-28T21:30:00Z",
              month_from: 1,
              month_to: 1,
            },
          ],
        }),
        cohort(),
        TODAY,
        withdrawal,
      ).moneyReceived,
    ).toBe(false);
  });

  it("the page: the refund promise and 'nothing to pay' follow moneyReceived, not paidLei", () => {
    const page = read("src/pages/MyAccount.tsx");
    expect(page).toContain("const paid = e.moneyReceived;");
    expect(page).not.toContain("const paid = e.paidLei > 0;");
    // Before sending: no "nothing to refund" when money came in without a row.
    expect(page).toContain(
      "if (!p.certain || (p.paidLei <= 0 && received)) lines.push(c.pv.unsure);",
    );
    expect(page).toContain("received={e.moneyReceived}");
    // The server reads what the rule needs.
    const route = read("src/routes/api/public/my-account.ts");
    for (const col of [
      "paid_at",
      "refunded_at",
      "no_show_fee_status",
      "subscription_status",
      "payment_status",
    ])
      expect(route).toMatch(new RegExp(`[",]${col}[,"]`));
  });
});

describe("'Finalizează plata' only while the money is still to come (review, 30 Nov 2026)", () => {
  it("unpaid, pending, expired or failed: offered", () => {
    for (const payment_status of ["unpaid", "pending", "expired", "failed"])
      expect(
        buildEnrolment(
          reg({ payment_status, subscription_status: null }),
          cohort(),
          TODAY,
        ).firstPayment,
      ).not.toBeNull();
  });

  it("past_due, paid, free or refunded with no month recorded: not offered", () => {
    for (const payment_status of ["past_due", "paid", "free", "refunded"])
      expect(
        buildEnrolment(
          reg({ payment_status, subscription_status: null }),
          cohort(),
          TODAY,
        ).firstPayment,
      ).toBeNull();
  });
});

describe("joining a group under way: every month from month 1 (owner, 2 Dec 2026)", () => {
  it("the owner's example: joining in month 2 asks 1,000 lei, months 1–2", () => {
    const e = buildEnrolment(
      reg({ payment_status: "unpaid", subscription_status: null }),
      cohort({ status: "in_progress", start_date: "2027-01-09" }),
      "2027-02-20",
    );
    expect(e.firstPayment).toMatchObject({
      amountLei: 1000,
      months: 2,
      plan: "monthly",
      monthlyLei: 500,
      billing: {
        firstMonth: 1,
        joinedMonth: 2,
        monthsAtSignup: 2,
        chargeDates: ["2027-03-09", "2027-04-09"],
      },
    });
  });

  it("in month 3, with month 4 the next morning: months 1–4", () => {
    // Course from 29 Sep; on 28 Nov month 3 is under way and month 4 starts
    // on 29 Nov, within 48 hours.
    const late = buildEnrolment(
      reg({ payment_status: "unpaid", subscription_status: null }),
      cohort({ status: "in_progress", start_date: "2026-08-29" }),
      TODAY,
    );
    expect(late.firstPayment).toMatchObject({ months: 4, amountLei: 2000 });
    // In month 1, with month 2 the next morning: the first two.
    const first = buildEnrolment(
      reg({ payment_status: "unpaid", subscription_status: null }),
      cohort({ status: "in_progress", start_date: "2026-10-29" }),
      TODAY,
    );
    expect(first.firstPayment).toMatchObject({ months: 2, amountLei: 1000 });
  });

  it("paying in full stays the whole course with the 15% off, whenever they join", () => {
    for (const today of ["2026-11-28", "2027-02-20", "2027-03-20"]) {
      const e = buildEnrolment(
        reg({
          payment_status: "unpaid",
          plan: "full",
          subscription_status: null,
        }),
        cohort({ status: "in_progress", start_date: "2027-01-09" }),
        today,
      );
      expect(e.firstPayment).toMatchObject({
        amountLei: 1700,
        months: 4,
        plan: "full",
        billing: null,
      });
    }
  });

  it("the page says the months and the dates, as /checkout does, in both languages", () => {
    const page = read("src/pages/MyAccount.tsx");
    expect(page).toMatch(
      /full \? "tot cursul" : months > 1 \? `lunile 1–\$\{months\}` : "prima lună"/,
    );
    expect(page).toContain("? `months 1–${months}`");
    expect(page).toContain("signupPaymentText({");
    expect(page).toContain("billing: e.firstPayment.billing,");
    // Nothing says the months missed are not paid any more.
    expect(page).not.toMatch(
      /luna aceasta și următoarea|this month and the next/,
    );
  });
});
