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
    expect(page).toContain('m.due && !out');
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
    });
    // The same address as the "finish your payment" email.
    const holds = read("supabase/functions/_shared/group-holds.ts");
    expect(holds).toContain('new URLSearchParams({ courseType: "group" })');
    expect(holds).toContain('params.set("registrationId", r.id)');
    expect(holds).toContain('params.set("plan", r.plan === "full" ? "full" : "monthly")');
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
      cohort({ status: "in_progress", price_lei: 450, start_date: "2026-10-29" }),
      // 28 Nov 12:00: month 2 starts on 29 Nov, within 48 hours.
      TODAY,
    );
    expect(e.firstPayment).toMatchObject({ amountLei: 900, months: 2 });
  });

  it("no button once withdrawn, left, finished, or paid", () => {
    expect(
      buildEnrolment(reg({ payment_status: "unpaid" }), cohort(), TODAY, withdrawal)
        .firstPayment,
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
