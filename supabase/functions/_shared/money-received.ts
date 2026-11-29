/**
 * Has money actually been received (or is it being charged) on a sign-up?
 *
 * Owner's rule, 28 November 2026: a normal delete is blocked ONLY then. A bare
 * Stripe subscription id, an abandoned checkout (incomplete,
 * incomplete_expired, canceled) or a status like pending / unpaid / expired /
 * failed / free / card_saved with nothing received does not block: there is
 * nothing to lose. Force delete (owner only) overrides this.
 *
 * Pure: no Deno or browser imports, like credit.ts.
 */

export interface MoneyRegistration {
  payment_status?: string | null;
  paid_at?: string | null;
  refunded_at?: string | null;
  refunded_amount?: number | string | null;
  no_show_fee_status?: string | null;
  subscription_status?: string | null;
}

export interface MoneyPayment {
  amount_lei?: number | string | null;
  kind?: string | null;
  method?: string | null;
}

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** A month granted by the owner (kind/method "credit") moves no money. */
export const isGrantedMonth = (p: MoneyPayment) =>
  p.kind === "credit" || p.method === "credit";

/** Sum of the payments that really moved money (lei, 2 decimals). */
export function paymentsReceivedLei(payments: MoneyPayment[]): number {
  const total = payments
    .filter((p) => !isGrantedMonth(p) && num(p.amount_lei) > 0)
    .reduce((sum, p) => sum + num(p.amount_lei), 0);
  return Math.round(total * 100) / 100;
}

const PAID_STATUSES = ["paid", "refunded", "past_due"];
const CHARGING_SUBSCRIPTIONS = ["active", "trialing", "past_due", "unpaid"];

export function moneyReceived(
  reg: MoneyRegistration,
  payments: MoneyPayment[],
): { blocked: boolean; receivedLei: number; stripeWithoutRows: boolean } {
  const receivedLei = paymentsReceivedLei(payments);
  const paidByStatus =
    PAID_STATUSES.includes(reg.payment_status ?? "") || !!reg.paid_at;
  const blocked =
    paidByStatus ||
    !!reg.refunded_at ||
    num(reg.refunded_amount) > 0 ||
    reg.no_show_fee_status === "paid" ||
    receivedLei > 0 ||
    CHARGING_SUBSCRIPTIONS.includes(reg.subscription_status ?? "");
  return {
    blocked,
    receivedLei,
    // Paid by Stripe, but no payment row holds the amount: the total is not
    // known here, so the preview says so instead of showing 0.
    stripeWithoutRows: paidByStatus && receivedLei === 0,
  };
}
