// Monthly group subscription — what a cancellation gives back. Owner's rule,
// 8 November 2026 (replaces the 10% fee and the 7-day window of 27 October).
// Mirrors the published Terms (src/pages/Terms.tsx, section 4); if one
// changes, change both. Dependency-free on purpose, like refund.ts, so it is
// unit-tested outside Deno.
//
// Cancelling always stops every future monthly charge. On top of that:
//
//   Before the course starts (by the calendar date in Bucharest):
//     everything already paid comes back, minus only the processing fee
//     Stripe kept (7+ days before, and also later: no lesson is held yet).
//   Within the first two lessons of the course (the test week):
//     the current month comes back for its lessons not yet held, minus the
//     Stripe fee.
//   After the second lesson:
//     the current month is not refunded in money; its lessons not yet held
//     become credit (6 months, or private lessons). Earlier months never
//     come back.
//
// "The lessons of that month" are the cohort's real lessons (cohort_sessions,
// read from the owner's Google Calendar) that fall in the billing period the
// charge paid for: from that charge to the next one.
//
// Worked example: 500 lei a month, 8 lessons a month, Stripe fee 10 lei.
//   cancelled before the start                   → 500 - 10 = 490.00 back
//   after lesson 1: 7 not held, 500 x 7/8 = 437.50 → 427.50 back
//   after lesson 3: 5 not held → 312.50 credit, nothing back in money

import { FULL_REFUND_DAYS, TEST_LESSONS, withinWithdrawal } from "./refund.ts";
import { addMonths } from "./group-months.ts";

export const BUCHAREST_TZ = "Europe/Bucharest";

export interface GroupCharge {
  /** Stripe payment intent id of the monthly invoice, what the refund is issued against. */
  paymentId: string;
  /** What actually cleared, in bani. */
  amountBani: number;
  /** Already refunded on this charge, in bani. */
  refundedBani?: number;
  /** The processing fee Stripe kept on this charge, in bani. Unknown = 0. */
  stripeFeeBani?: number;
  /** When the charge was made, ISO. */
  chargedAt: string;
  /**
   * The billing period this charge paid for, ISO, when it is known apart
   * from the charge date: each course month of a sign-up invoice
   * (splitSignupCharge). Without it the period runs from the charge to the
   * next one.
   */
  periodStart?: string | null;
  periodEnd?: string | null;
}

export interface GroupCancelInput {
  /** Paid monthly charges, any order. */
  charges: GroupCharge[];
  /** Course start date, "YYYY-MM-DD" (Bucharest calendar date). */
  courseStartDate: string | null;
  /** Start times (ISO) of the cohort's real lessons. */
  sessionStarts: string[];
  /**
   * End of the billing period the latest charge paid for (the next charge
   * date), ISO. Without it the period is taken as one calendar month.
   */
  currentPeriodEnd?: string | null;
  /** When the cancellation is made, ISO. Defaults to now. */
  cancelledAt?: string | null;
  /**
   * When the sign-up was made, ISO: the withdrawal period counts from it,
   * and within it only the lessons held from then on were given to the
   * student (someone who joined a group under way did not have the earlier
   * ones).
   */
  signedUpAt?: string | null;
  /** Days of the right of withdrawal; omit or 0 under the earlier Terms. */
  withdrawalDays?: number | null;
  /**
   * The student expressly asked for lessons to begin inside the withdrawal
   * period, so the lessons held are kept (registrations.early_start_requested_at).
   */
  startedAtRequest?: boolean | null;
  /**
   * Start times (ISO) of the lessons the owner excused for this student (an
   * absence with a good reason, Terms section 4 "Absențe"): not held for them.
   */
  excusedStarts?: string[] | null;
}

export type GroupCancelCase =
  | "withdrawal"
  | "before_start_full"
  | "before_start_fee"
  | "current_month"
  | "credit"
  | "nothing_paid";

export interface GroupRefundLine {
  paymentId: string;
  amountBani: number;
}

export interface GroupCancelBreakdown {
  case: GroupCancelCase;
  /** Bucharest calendar date of the cancellation, "YYYY-MM-DD". */
  cancelDate: string;
  /** Whole calendar days from the cancellation to the start; null without a start date. */
  daysBeforeStart: number | null;
  /** Lessons of the course held so far (after the start only). */
  courseLessonsHeld: number;
  /** Billing period of the current month, ISO; null before the start. */
  periodStart: string | null;
  periodEnd: string | null;
  /** Lessons of the current month (after the start only). */
  lessonsInMonth: number;
  lessonsHeld: number;
  lessonsNotHeld: number;
  /** What the money being looked at amounts to, in bani. */
  chargedBani: number;
  /** The part of it that is refundable before the Stripe fee. */
  eligibleBani: number;
  /** Unused lessons of the current month kept as credit, not money. */
  creditBani: number;
  /** The Stripe processing fee kept back. */
  feeBani: number;
  refundBani: number;
  /** One line per Stripe charge to refund. */
  refunds: GroupRefundLine[];
  /** Paid months whose period had not begun at the cancellation (after the start), in bani. */
  futureMonthsBani?: number;
}

const DAY_MS = 86_400_000;

/** The Bucharest calendar date of an instant, "YYYY-MM-DD". */
export function bucharestDate(iso: string | number | Date): string {
  const d = new Date(iso);
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BUCHAREST_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Whole calendar days from date a to date b ("YYYY-MM-DD"), b - a. */
export function calendarDaysBetween(a: string, b: string): number {
  const utc = (d: string) => {
    const [y = 0, m = 1, day = 1] = d.split("-").map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((utc(b) - utc(a)) / DAY_MS);
}

const addOneMonth = (iso: string): string => {
  const d = new Date(iso);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString();
};

const remaining = (c: GroupCharge) =>
  Math.max(0, Math.round(c.amountBani) - Math.round(c.refundedBani ?? 0));

const feeOf = (c: GroupCharge) =>
  Math.max(0, Math.round(Number(c.stripeFeeBani) || 0));

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The instant a Bucharest calendar day ("YYYY-MM-DD") begins, ISO. */
export function bucharestDayStart(date: string): string {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  // Bucharest is UTC+2 in winter and UTC+3 in summer: midnight there is
  // 21:00 or 22:00 UTC the day before.
  const summer = Date.UTC(y, m - 1, d) - 3 * 3_600_000;
  const at = bucharestDate(summer) === date ? summer : summer + 3_600_000;
  return new Date(at).toISOString();
}

/**
 * The course months a sign-up invoice paid, from its subscription's Stripe
 * metadata (group-billing-timing.ts): signup_months months from first_month.
 * New sign-ups carry first_month 1 (months 1 to the one under way, the
 * months missed included); those made from 29 Nov to 2 Dec 2026 paid from
 * the month joined (first_month = that month; joined_month when first_month
 * is missing). [] when the metadata says nothing (a subscription made before
 * billing followed the course): the invoice is one month, as before.
 */
export function signupInvoiceMonths(
  meta: Record<string, string | undefined> | null | undefined,
): number[] {
  if (!meta || meta["billing"] !== "course_start") return [];
  const int = (v: string | undefined) => {
    const n = Number.parseInt(String(v ?? ""), 10);
    return Number.isFinite(n) && n >= 1 ? n : null;
  };
  const count = int(meta["signup_months"]);
  const first = int(meta["first_month"]) ?? int(meta["joined_month"]) ?? 1;
  const total = int(meta["months_total"]);
  if (!count) return [];
  const last = Math.min(first + count - 1, total ?? 60, 60);
  const out: number[] = [];
  for (let m = first; m <= last; m++) out.push(m);
  return out;
}

/**
 * A sign-up invoice as the course months it paid (owner, 2 Dec 2026: a late
 * joiner pays months 1 to the one under way at sign-up): one charge per
 * month, each a share of the invoice (amount / k; the last takes what
 * rounding leaves) with the same paymentId, charged at the same moment, and
 * each with its own course month as its period: from the course start plus
 * m−1 months to the start plus m months (Bucharest days). A refund already
 * made on the invoice is taken off the latest months first; the Stripe fee
 * is shared like the amount. Without months or a start date it is the one
 * charge it was.
 */
export function splitSignupCharge(
  charge: GroupCharge,
  months: number[],
  courseStartDate: string | null | undefined,
): GroupCharge[] {
  const start = String(courseStartDate ?? "").slice(0, 10);
  if (months.length === 0 || !DATE.test(start)) return [charge];
  const k = months.length;
  const share = (total: number) => {
    const each = Math.floor(total / k);
    return months.map((_, i) => (i === k - 1 ? total - each * (k - 1) : each));
  };
  const amounts = share(Math.max(0, Math.round(charge.amountBani)));
  const fees = share(feeOf(charge));
  let refunded = Math.max(0, Math.round(charge.refundedBani ?? 0));
  const refunds = new Array<number>(k).fill(0);
  for (let i = k - 1; i >= 0 && refunded > 0; i--) {
    const take = Math.min(refunded, amounts[i]!);
    refunds[i] = take;
    refunded -= take;
  }
  return months.map((m, i) => ({
    paymentId: charge.paymentId,
    amountBani: amounts[i]!,
    refundedBani: refunds[i]!,
    stripeFeeBani: fees[i]!,
    chargedAt: charge.chargedAt,
    periodStart: bucharestDayStart(addMonths(start, m - 1)),
    periodEnd: bucharestDayStart(addMonths(start, m)),
  }));
}

/** One refund line per Stripe payment (a sign-up invoice split by month is one payment). */
function byPayment(lines: GroupRefundLine[]): GroupRefundLine[] {
  const out: GroupRefundLine[] = [];
  for (const line of lines) {
    if (line.amountBani <= 0) continue;
    const same = out.find((l) => l.paymentId === line.paymentId);
    if (same) same.amountBani += line.amountBani;
    else out.push({ ...line });
  }
  return out;
}

/**
 * Applies the owner's rule. Pure: the same numbers give the same answer.
 * Every amount is in bani and rounded to whole bani.
 */
export function computeGroupCancelRefund(
  input: GroupCancelInput,
): GroupCancelBreakdown {
  const cancelledAt = input.cancelledAt ?? new Date().toISOString();
  const cancelMs = Date.parse(cancelledAt);
  const cancelDate = bucharestDate(cancelledAt);
  // In the order paid; the months of one sign-up invoice in course order.
  const periodMs = (c: GroupCharge) =>
    c.periodStart ? Date.parse(c.periodStart) : Date.parse(c.chargedAt);
  const charges = input.charges
    .filter((c) => c.paymentId && Date.parse(c.chargedAt) <= cancelMs)
    .sort(
      (a, b) =>
        Date.parse(a.chargedAt) - Date.parse(b.chargedAt) ||
        periodMs(a) - periodMs(b),
    );
  // The period a charge paid for: its own when known, else from the charge
  // to the next charge (the latest: to currentPeriodEnd, or one month).
  const periodOf = (c: GroupCharge): { from: number; to: number } => {
    const ownFrom = c.periodStart ? Date.parse(c.periodStart) : Number.NaN;
    const ownTo = c.periodEnd ? Date.parse(c.periodEnd) : Number.NaN;
    if (Number.isFinite(ownFrom) && Number.isFinite(ownTo) && ownTo > ownFrom)
      return { from: ownFrom, to: ownTo };
    const from = Date.parse(c.chargedAt);
    const next = charges.find((n) => Date.parse(n.chargedAt) > from);
    if (next) return { from, to: Date.parse(next.chargedAt) };
    return {
      from,
      to: Date.parse(
        input.currentPeriodEnd && Date.parse(input.currentPeriodEnd) > from
          ? input.currentPeriodEnd
          : addOneMonth(c.chargedAt),
      ),
    };
  };

  const daysBeforeStart = input.courseStartDate
    ? calendarDaysBetween(cancelDate, input.courseStartDate)
    : null;

  const empty = {
    cancelDate,
    daysBeforeStart,
    courseLessonsHeld: 0,
    periodStart: null,
    periodEnd: null,
    lessonsInMonth: 0,
    lessonsHeld: 0,
    lessonsNotHeld: 0,
    chargedBani: 0,
    eligibleBani: 0,
    creditBani: 0,
    feeBani: 0,
    refundBani: 0,
    refunds: [] as GroupRefundLine[],
  };
  if (charges.length === 0) return { case: "nothing_paid", ...empty };

  // An excused lesson is not held for this student: it is not kept from the
  // money. The course's own progress (the test lessons) still counts it.
  const excused = new Set(
    (input.excusedStarts ?? [])
      .map((s) => Date.parse(s))
      .filter((t) => Number.isFinite(t)),
  );

  // The right of withdrawal (Terms, section 4; refund.ts) comes first: inside
  // its 14 days everything paid goes back, with no Stripe fee kept. Lessons
  // held are kept only when the student expressly asked to start early, and
  // only those held since the sign-up (a late joiner was not given the
  // earlier ones), each at its own month's price.
  if (withinWithdrawal(input.signedUpAt, cancelledAt, input.withdrawalDays)) {
    const latest = charges[charges.length - 1]!;
    const times = input.sessionStarts
      .map((s) => Date.parse(s))
      .filter((t) => Number.isFinite(t));
    const signedUpMs = input.signedUpAt
      ? Date.parse(input.signedUpAt)
      : Number.NaN;
    const givenFrom = Number.isFinite(signedUpMs) ? signedUpMs : -Infinity;
    const refunds: GroupRefundLine[] = [];
    let charged = 0;
    let kept = 0;
    let heldTotal = 0;
    let latestInMonth = 0;
    let latestHeld = 0;
    for (const c of charges) {
      const { from, to } = periodOf(c);
      const inMonth = times.filter((t) => t >= from && t < to);
      const held = inMonth.filter(
        (t) => t >= givenFrom && t <= cancelMs && !excused.has(t),
      ).length;
      heldTotal += held;
      if (c === latest) {
        latestInMonth = inMonth.length;
        latestHeld = held;
      }
      const amount = remaining(c);
      if (amount <= 0) continue;
      const keep =
        input.startedAtRequest && inMonth.length > 0
          ? Math.min(amount, Math.round((amount * held) / inMonth.length))
          : 0;
      charged += amount;
      kept += keep;
      if (amount - keep > 0)
        refunds.push({ paymentId: c.paymentId, amountBani: amount - keep });
    }
    return {
      ...empty,
      case: "withdrawal",
      courseLessonsHeld: times.filter((t) => t <= cancelMs).length,
      lessonsInMonth: latestInMonth,
      lessonsHeld: heldTotal,
      lessonsNotHeld: Math.max(0, latestInMonth - latestHeld),
      chargedBani: charged,
      eligibleBani: charged - kept,
      refundBani: charged - kept,
      refunds: byPayment(refunds),
    };
  }

  // Before the start: nothing has been held, everything paid comes back
  // minus what Stripe kept.
  if (daysBeforeStart !== null && daysBeforeStart > 0) {
    const refunds: GroupRefundLine[] = [];
    let charged = 0;
    let fee = 0;
    for (const c of charges) {
      const amount = remaining(c);
      if (amount <= 0) continue;
      const lineFee = Math.min(feeOf(c), amount);
      charged += amount;
      fee += lineFee;
      if (amount - lineFee > 0)
        refunds.push({ paymentId: c.paymentId, amountBani: amount - lineFee });
    }
    return {
      ...empty,
      case:
        daysBeforeStart >= FULL_REFUND_DAYS
          ? "before_start_full"
          : "before_start_fee",
      chargedBani: charged,
      eligibleBani: charged,
      feeBani: fee,
      refundBani: charged - fee,
      refunds: byPayment(refunds),
    };
  }

  // Started (or no start date known). The month now under way is the charge
  // whose period contains the cancellation (audit A7: it used to be simply
  // the latest charge, so a month paid in advance was taken for the current
  // one and the real current month was ignored); without one, the latest
  // charge whose period has begun. Months paid whose period has not begun
  // yet come back in full, minus the Stripe fee (Terms section 4: "Lunile
  // viitoare plătite în avans ... care nu au început încă se returnează
  // integral pe card, minus comisionul de procesare Stripe").
  const begun = charges.filter((c) => periodOf(c).from <= cancelMs);
  const current =
    charges.find((c) => {
      const p = periodOf(c);
      return p.from <= cancelMs && cancelMs < p.to;
    }) ??
    begun[begun.length - 1] ??
    charges[charges.length - 1]!;
  const future = charges.filter(
    (c) => c !== current && periodOf(c).from > cancelMs,
  );
  const futureLines: GroupRefundLine[] = [];
  let futureCharged = 0;
  let futureFee = 0;
  for (const c of future) {
    const amount = remaining(c);
    if (amount <= 0) continue;
    const lineFee = Math.min(feeOf(c), amount);
    futureCharged += amount;
    futureFee += lineFee;
    if (amount - lineFee > 0)
      futureLines.push({
        paymentId: c.paymentId,
        amountBani: amount - lineFee,
      });
  }
  const { from: startMs, to: endMs } = periodOf(current);
  const periodStart = new Date(startMs).toISOString();
  const periodEnd = new Date(endMs).toISOString();
  const times = input.sessionStarts
    .map((s) => Date.parse(s))
    .filter((t) => Number.isFinite(t));
  const inMonth = times.filter((t) => t >= startMs && t < endMs);
  const held = inMonth.filter((t) => t <= cancelMs && !excused.has(t)).length;
  const notHeld = inMonth.length - held;
  const courseLessonsHeld = times.filter((t) => t <= cancelMs).length;
  const amount = remaining(current);
  const eligible =
    inMonth.length > 0 ? Math.round((amount * notHeld) / inMonth.length) : 0;

  const base = {
    ...empty,
    courseLessonsHeld,
    periodStart,
    periodEnd,
    lessonsInMonth: inMonth.length,
    lessonsHeld: held,
    lessonsNotHeld: notHeld,
    chargedBani: amount,
    eligibleBani: eligible,
  };

  // The months not begun yet, on top of whatever the current month gives.
  const withFuture = {
    ...base,
    chargedBani: amount + futureCharged,
    eligibleBani: eligible + futureCharged,
    futureMonthsBani: futureCharged,
  };

  if (courseLessonsHeld > TEST_LESSONS) {
    return {
      ...withFuture,
      case: "credit",
      creditBani: eligible,
      feeBani: futureFee,
      refundBani: futureCharged - futureFee,
      refunds: byPayment(futureLines),
    };
  }

  const fee = Math.min(feeOf(current), eligible);
  const refund = eligible - fee;
  return {
    ...withFuture,
    case: "current_month",
    feeBani: fee + futureFee,
    refundBani: refund + futureCharged - futureFee,
    refunds: byPayment([
      ...(refund > 0
        ? [{ paymentId: current.paymentId, amountBani: refund }]
        : []),
      ...futureLines,
    ]),
  };
}
