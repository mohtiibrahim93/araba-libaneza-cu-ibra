/**
 * Has money actually been received (or is it being charged) on a sign-up?
 *
 * Owner's rule, 28 November 2026: a normal delete is blocked ONLY then. A bare
 * Stripe subscription id, an abandoned checkout (incomplete,
 * incomplete_expired, canceled) or a status like pending / unpaid / expired /
 * failed / free / card_saved with nothing received does not block: there is
 * nothing to lose. Force delete (owner only) overrides this.
 *
 * A paid catch-up fee (owner, 2 Dec 2026; catch-up-fee.ts) is money
 * received: its payment row (kind "catch_up") counts like any other, and
 * catch_up_fee_status "paid" or "refunded" blocks even without the row.
 *
 * Pure: no Deno or browser imports, like credit.ts.
 */

export interface MoneyRegistration {
  payment_status?: string | null;
  paid_at?: string | null;
  refunded_at?: string | null;
  refunded_amount?: number | string | null;
  no_show_fee_status?: string | null;
  /** The catch-up fee (catch-up-fee.ts): paid or refunded means money came in. */
  catch_up_fee_status?: string | null;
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

/**
 * Why a sign-up is blocked, each that applies: "payments" (payment rows with
 * money), "stripe" (paid, but no row holds the amount), "refund" (a refund is
 * recorded), "no_show_fee" (a no-show fee was paid), "catch_up_fee" (the
 * catch-up fee was paid), "subscription" (a Stripe subscription is still
 * charging or about to).
 */
export type BlockReason =
  | "payments"
  | "stripe"
  | "refund"
  | "no_show_fee"
  | "catch_up_fee"
  | "subscription";

export function moneyReceived(
  reg: MoneyRegistration,
  payments: MoneyPayment[],
): {
  blocked: boolean;
  receivedLei: number;
  stripeWithoutRows: boolean;
  reasons: BlockReason[];
} {
  const receivedLei = paymentsReceivedLei(payments);
  const paidByStatus =
    PAID_STATUSES.includes(reg.payment_status ?? "") || !!reg.paid_at;
  // Paid by Stripe, but no payment row holds the amount: the total is not
  // known here, so the preview says so instead of showing 0.
  const stripeWithoutRows = paidByStatus && receivedLei === 0;
  const reasons: BlockReason[] = [];
  if (receivedLei > 0) reasons.push("payments");
  if (stripeWithoutRows) reasons.push("stripe");
  if (!!reg.refunded_at || num(reg.refunded_amount) > 0) reasons.push("refund");
  if (reg.no_show_fee_status === "paid") reasons.push("no_show_fee");
  if (
    reg.catch_up_fee_status === "paid" ||
    reg.catch_up_fee_status === "refunded"
  )
    reasons.push("catch_up_fee");
  if (CHARGING_SUBSCRIPTIONS.includes(reg.subscription_status ?? ""))
    reasons.push("subscription");
  return {
    blocked: reasons.length > 0,
    receivedLei,
    stripeWithoutRows,
    reasons,
  };
}
