/**
 * When a monthly group subscription charges (owner, 29 Nov 2026).
 *
 * Billing follows the course, not the sign-up date. Month 1 is charged in
 * full at sign-up; the following months are charged on the course start
 * date's monthly anniversaries, and nothing after the last month. A group
 * starting on 9 January 2027 with 4 months: at sign-up, then 9 February,
 * 9 March and 9 April. Someone who joins a group that has already started
 * pays the month they join in full (no proration) and then follows the
 * group. Lessons missed before joining fall under the catch-up fee in the
 * Terms (§3; owner, 2 Dec 2026), settled outside this subscription.
 *
 * Stripe is given:
 *   - the month(s) paid at sign-up as a one-time invoice item, on the first
 *     invoice, which the student confirms on /checkout;
 *   - trial_end = the first monthly charge: the first course anniversary
 *     after now. From it Stripe bills every month on that day;
 *   - cancel_at = the end of the month of the last charge, so the
 *     subscription stops by itself with nothing more charged.
 *
 * The month arithmetic is addMonths from group-months.ts, the one the
 * admin's month plan uses ("month k is due from the course start plus k−1
 * months"), so the charges fall on the days that plan shows.
 *
 * Time of day: every charge is set at 07:00 UTC on its day (09:00 in
 * Bucharest in winter, 10:00 in summer), so it always falls on the same
 * Bucharest date whatever the season. Stripe keeps the anchor's UTC time
 * from one month to the next, and cancel_at uses the same time, so the last
 * period ends exactly when the subscription is cancelled (no proration).
 *
 * Edges:
 *   - Stripe Checkout refuses a trial_end less than 48 hours away (the
 *     Subscriptions API documents no minimum). The threshold here is 48
 *     hours and 10 minutes, so a Checkout page that opens a few minutes
 *     after this is worked out is still accepted. When the next anniversary
 *     is closer than that, the sign-up pays the month under way AND the
 *     next one (which starts within about 48 hours anyway), and the monthly
 *     charges start one anniversary later. Same money, same dates after
 *     that; both payment paths use the same rule so they agree.
 *   - The month that is due after a short month: Stripe bills on the
 *     anchor's day of the month. A course starting on the 29th–31st whose
 *     first monthly charge falls in a shorter month (31 January → 28
 *     February) is billed on that shorter day afterwards (28 March, 28
 *     April), at most three days before the course's own anniversary. The
 *     dates below are Stripe's, so the student is told the real ones.
 *   - No charge left after the sign-up (joining in the last month, or the
 *     sign-up paid the last two): the subscription only carries the sign-up
 *     invoice and ends at the course end (no sooner than 48 hours, so
 *     Checkout accepts it).
 *   - A course whose last month has ended: nothing is charged.
 *
 * Pure: no Deno or browser imports, like group-months.ts.
 */
import { addMonths } from "./group-months.ts";

/** Hour (UTC) of every charge: 09:00 in Bucharest in winter, 10:00 in summer. */
export const CHARGE_HOUR_UTC = 7;

/**
 * The least time between now and the first monthly charge: Stripe
 * Checkout's own minimum for subscription_data.trial_end (48 hours), plus 10
 * minutes for the time between working it out and Stripe checking it.
 */
export const MIN_FIRST_CHARGE_LEAD_MS = (48 * 60 + 10) * 60 * 1000;

export interface GroupBillingTiming {
  /** The course month the sign-up payment starts at (1 = the first month). */
  firstMonth: number;
  /** Months the sign-up pays: 1, or 2 when the next month starts within 48 hours (and 10 minutes). */
  monthsAtSignup: number;
  /** Unix seconds: Stripe's trial_end, the first monthly charge. */
  trialEnd: number;
  /** Unix seconds: Stripe's cancel_at, the end of the last month charged. */
  cancelAt: number;
  /** Monthly charges after the sign-up. */
  recurringCharges: number;
  /** All charges, the sign-up included. */
  charges: number;
  /** Bucharest dates (YYYY-MM-DD) of the monthly charges after the sign-up. */
  chargeDates: string[];
}

export type GroupBillingResult =
  | { ok: true; timing: GroupBillingTiming }
  | { ok: false; reason: "no_start_date" | "course_over" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR = String(CHARGE_HOUR_UTC).padStart(2, "0");

/** The instant of a charge on a calendar day (YYYY-MM-DD), in ms. */
export function chargeInstant(date: string): number {
  return Date.parse(`${date}T${HOUR}:00:00Z`);
}

export function groupBillingTiming(input: {
  /** The course's first day (group_cohorts.start_date), YYYY-MM-DD. */
  startDate: string | null | undefined;
  /** Months in the course (the number of monthly charges for a full course). */
  monthsTotal: number;
  now?: Date;
  minLeadMs?: number;
}): GroupBillingResult {
  const start = String(input.startDate ?? "").slice(0, 10);
  if (!DATE.test(start)) return { ok: false, reason: "no_start_date" };
  const total = Math.max(1, Math.floor(Number(input.monthsTotal)) || 1);
  const nowMs = (input.now ?? new Date()).getTime();
  const lead = input.minLeadMs ?? MIN_FIRST_CHARGE_LEAD_MS;

  // The month under way: the first k whose anniversary (start + k months)
  // is still ahead. Before the start that is month 1.
  let k = 1;
  while (k <= total && chargeInstant(addMonths(start, k)) <= nowMs) k++;
  if (k > total) return { ok: false, reason: "course_over" };

  const nextMs = chargeInstant(addMonths(start, k));
  const monthsAtSignup = k < total && nextMs - nowMs < lead ? 2 : 1;
  const recurringCharges = total - (k - 1) - monthsAtSignup;
  // The first monthly charge: the course anniversary after the months
  // paid at sign-up. Later charges follow it the way Stripe counts months
  // (same day of the month as this anchor, or the month's last day).
  const anchor = addMonths(start, k - 1 + monthsAtSignup);
  const chargeDates = Array.from({ length: recurringCharges }, (_, i) =>
    addMonths(anchor, i),
  );

  let trialEndMs: number;
  let cancelAtMs: number;
  if (recurringCharges > 0) {
    trialEndMs = chargeInstant(anchor);
    cancelAtMs = chargeInstant(addMonths(anchor, recurringCharges));
  } else {
    // Nothing to charge after the sign-up: end at the course end, never
    // sooner than the minimum, rounded up to the hour so a retry of the
    // same request sends the same values.
    const earliest = Math.ceil((nowMs + lead) / 3_600_000) * 3_600_000;
    trialEndMs = cancelAtMs = Math.max(chargeInstant(anchor), earliest);
  }

  return {
    ok: true,
    timing: {
      firstMonth: k,
      monthsAtSignup,
      trialEnd: Math.floor(trialEndMs / 1000),
      cancelAt: Math.floor(cancelAtMs / 1000),
      recurringCharges,
      charges: 1 + recurringCharges,
      chargeDates,
    },
  };
}

/**
 * The timing as Stripe metadata (strings, well under Stripe's 500
 * characters), so the webhook records the sign-up's months and the page can
 * show the dates again for the same subscription.
 */
export function billingMetadata(t: GroupBillingTiming): Record<string, string> {
  return {
    billing: "course_start",
    first_month: String(t.firstMonth),
    signup_months: String(t.monthsAtSignup),
    charges: String(t.charges),
    charge_dates: t.chargeDates.join(","),
    cancel_at: String(t.cancelAt),
  };
}

/** What the payment page is told about the charges (from the metadata above). */
export interface BillingSummary {
  firstMonth: number;
  monthsAtSignup: number;
  charges: number;
  chargeDates: string[];
}

export function billingSummaryFromMetadata(
  meta: Record<string, string> | null | undefined,
): BillingSummary | null {
  if (!meta || meta["billing"] !== "course_start") return null;
  const int = (v: string | undefined, min: number) => {
    const n = Number.parseInt(String(v ?? ""), 10);
    return Number.isFinite(n) && n >= min ? n : null;
  };
  const firstMonth = int(meta["first_month"], 1);
  const monthsAtSignup = int(meta["signup_months"], 1);
  const charges = int(meta["charges"], 1);
  if (!firstMonth || !monthsAtSignup || !charges) return null;
  const chargeDates = String(meta["charge_dates"] ?? "")
    .split(",")
    .filter((d) => DATE.test(d));
  return { firstMonth, monthsAtSignup, charges, chargeDates };
}

export function billingSummary(t: GroupBillingTiming): BillingSummary {
  return {
    firstMonth: t.firstMonth,
    monthsAtSignup: t.monthsAtSignup,
    charges: t.charges,
    chargeDates: t.chargeDates,
  };
}
