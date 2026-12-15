/**
 * The student's account, "Contul meu" (owner, 14 Nov 2026): what one signed-in
 * student sees about their own courses, months and payments.
 *
 * This file turns database rows into what the page shows. The months come
 * from the same rule the admin uses (group-months.ts), and "which month can
 * be paid by card" from the same rule the payment function uses
 * (month-payment.ts), so the student, the owner and the charge agree.
 *
 * Nothing internal leaves here: no notes, no bank names, no who-recorded-it.
 */
import {
  groupMonths,
  type MonthPaymentRow,
} from "../../supabase/functions/_shared/group-months";
import {
  monthPaymentCheck,
  type MonthPaymentRefusal,
} from "../../supabase/functions/_shared/month-payment";
import {
  groupFullCourseUnitAmount,
  groupMonthlyUnitAmount,
  groupMonthsFor,
} from "../../supabase/functions/_shared/prices";
import { planOf } from "../../supabase/functions/_shared/registration-plan";
import {
  billingSummary,
  groupBillingTiming,
  type BillingSummary,
} from "../../supabase/functions/_shared/group-billing-timing";
import {
  catchUpPaymentCheck,
  isCatchUpPayment,
} from "../../supabase/functions/_shared/catch-up-fee";
import { isLiveSubscription } from "../../supabase/functions/_shared/subscription-status";
import {
  creditState,
  type CreditRow,
  type CreditUseRow,
} from "../../supabase/functions/_shared/credit";
import {
  WITHDRAWAL_DAYS,
  underNewRefundRules,
  withinWithdrawal,
} from "../../supabase/functions/_shared/refund";
import { cancelOptions } from "../../supabase/functions/_shared/cancel-request";
import { moneyReceived } from "../../supabase/functions/_shared/money-received";
import { bucharestDay, startsInsideWithdrawal } from "./earlyStart";

export type Lang = "ro" | "en";

/** A registrations row, with its recorded payments, as the server reads it. */
export interface AccountRegistrationRow {
  id: string;
  form_type: string;
  level: string | null;
  format: string | null;
  created_at: string;
  payment_status: string;
  months_total: number | null;
  subscription_status: string | null;
  canceled_at: string | null;
  refunded_amount: number | null;
  quantity: number | null;
  cohort_id: string | null;
  /** When the student asked for lessons to start inside the 14 days. */
  early_start_requested_at?: string | null;
  /** "monthly" or "full" (group and kids courses). */
  plan?: string | null;
  /** When Stripe took the payment (a private package has no payment rows). */
  paid_at?: string | null;
  refunded_at?: string | null;
  no_show_fee_status?: string | null;
  /** The catch-up fee (catch-up-fee.ts): null, owed, paid, waived or refunded. */
  catch_up_fee_status?: string | null;
  registration_payments: AccountPaymentRow[] | null;
}

/**
 * Whether a group sign-up still needs the request to start inside the 14-day
 * withdrawal period (owner, 17 Nov 2026): a sign-up under the new Terms, still
 * inside its 14 days, to a group that starts within them, with no request
 * yet. This is the student the owner added by hand, who saw neither the box
 * in the sign-up form nor the one at checkout. Shared by the account page and
 * the route that records the request.
 */
export function needsEarlyStartRequest(
  reg: Pick<
    AccountRegistrationRow,
    "form_type" | "created_at" | "canceled_at" | "early_start_requested_at"
  >,
  groupStartDate: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (reg.form_type !== "group" || reg.canceled_at) return false;
  if (reg.early_start_requested_at) return false;
  if (!underNewRefundRules(reg.created_at)) return false;
  if (!withinWithdrawal(reg.created_at, now.toISOString(), WITHDRAWAL_DAYS))
    return false;
  return startsInsideWithdrawal(
    groupStartDate,
    bucharestDay(new Date(reg.created_at)),
  );
}

export interface AccountPaymentRow {
  kind: string;
  method: string;
  amount_lei: number | string;
  paid_at: string;
  month_from: number | null;
  month_to: number | null;
}

export interface AccountCohortRow {
  id: string;
  status: string;
  level: string | null;
  format: string | null;
  start_date: string | null;
  price_lei: number | string | null;
  title_ro: string | null;
  title_en: string | null;
  schedule_label_ro: string | null;
  schedule_label_en: string | null;
}

export interface AccountMonth {
  month: number;
  state: "paid" | "granted" | "unpaid";
  /** Due today or earlier. */
  due: boolean;
  /** First day it is due (YYYY-MM-DD); null for month 1 (due at sign-up). */
  dueFrom: string | null;
}

export interface AccountPayment {
  paidAt: string;
  amountLei: number;
  /** A month granted for free by the school: no money moved. */
  granted: boolean;
  /** The catch-up fee, not a month of the course. */
  catchUp: boolean;
  monthFrom: number | null;
  monthTo: number | null;
}

export interface AccountEnrolment {
  id: string;
  /** group, private, kids or trial. */
  kind: string;
  level: string | null;
  format: string | null;
  signedUpAt: string;
  paymentStatus: string;
  group: {
    titleRo: string | null;
    titleEn: string | null;
    scheduleRo: string | null;
    scheduleEn: string | null;
    startDate: string | null;
    finished: boolean;
  } | null;
  /** The student left the group ("Retras"). */
  left: boolean;
  /**
   * The student sent a withdrawal or a cancellation from this page (open or
   * handled; a move request is not one): nothing more is asked of them.
   */
  withdrawn: boolean;
  /** Money actually received on the sign-up, in lei (granted months are not money). */
  paidLei: number;
  /**
   * Money was received on the sign-up, by the rule a normal delete uses
   * (_shared/money-received.ts): payment rows with money, or paid by Stripe
   * with no row holding the amount (a private package; a group payment from
   * before the month rows), a refund, a subscription still charging. True
   * even when paidLei is 0.
   */
  moneyReceived: boolean;
  /** A live card subscription charges the months by itself. */
  subscription: boolean;
  /** Group courses only: every month of the course. */
  months: AccountMonth[] | null;
  /** Group courses only: nothing due and unpaid, or something is. */
  monthsStatus: "up_to_date" | "unpaid" | null;
  /** The month the student can pay by card now, if any. */
  nextPayment: {
    month: number;
    total: number;
    amountLei: number;
    due: boolean;
    dueFrom: string | null;
  } | null;
  /** Why there is no card payment to make; null when there is one. */
  noPaymentReason: MonthPaymentRefusal | null;
  /**
   * Nothing paid yet on a group sign-up still in the group: what the first
   * payment is and the /checkout link that takes it ("Finalizează plata").
   */
  firstPayment: {
    amountLei: number;
    /**
     * Months paid now. Monthly: months 1 to the one under way (a late joiner
     * pays the months missed too; owner, 2 Dec 2026), plus the next when it
     * starts within 48 hours. In full: the whole course.
     */
    months: number;
    plan: "monthly" | "full";
    url: string;
    /**
     * Monthly plan with a start date: what is paid now and the days of the
     * monthly charges after it, as /checkout says them (subscriptionTerms.ts,
     * signupPaymentText). Null for "full" or without a start date.
     */
    billing: BillingSummary | null;
    /** Monthly plan: one month, in lei (what each later charge is). */
    monthlyLei: number;
  } | null;
  /**
   * The catch-up fee is owed and can be paid by card now (owner, 2 Dec 2026:
   * "Recuperare: 200 lei de plătit"); null otherwise.
   */
  catchUp: { amountLei: number } | null;
  /**
   * The group starts inside the 14-day withdrawal period and the student has
   * not asked for the lessons to start in that time yet (needsEarlyStartRequest).
   */
  earlyStartNeeded: boolean;
  /**
   * "Retrage-te din contract aici" (Terms, section 4): shown until this day
   * (YYYY-MM-DD) inclusive; null when the 14 days are over or do not apply.
   */
  withdrawalUntil: string | null;
  /** "Anulează cursul": a group course still running, after the 14 days. */
  canCancel: boolean;
  /** A withdrawal, cancellation or move the student sent and the owner has not handled yet. */
  request: AccountRequest | null;
  /** Private lessons: the size of the package. */
  lessons: number | null;
  payments: AccountPayment[];
  refundedLei: number;
}

/**
 * A request sent from the account (cancellation_requests): one still open,
 * or a withdrawal or cancellation the owner has handled (handled: true).
 */
export interface AccountRequest {
  kind: "withdrawal" | "cancellation" | "transfer";
  requestedAt: string;
  handled?: boolean;
}

/** The request rows, as the server reads them. */
export interface AccountRequestRow {
  registration_id: string;
  kind: string;
  requested_at: string;
  /** Null while the owner has not handled it. */
  handled_at?: string | null;
}

/**
 * The payment states in which "Finalizează plata" is offered: nothing has
 * been received yet (unpaid: never tried; pending: an attempt is open;
 * expired / failed: an attempt was abandoned or declined).
 */
const FIRST_PAYMENT_STATUSES = ["unpaid", "pending", "expired", "failed"];

const lei = (v: number | string | null | undefined) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

export function buildEnrolment(
  reg: AccountRegistrationRow,
  cohort: AccountCohortRow | null,
  today?: string,
  request: AccountRequest | null = null,
): AccountEnrolment {
  const rows = (reg.registration_payments ?? []) as AccountPaymentRow[];
  const isGroup = reg.form_type === "group";
  const left = Boolean(reg.canceled_at);
  // Withdrawn or cancelled from this page (not a move): owes nothing more.
  const withdrawn = Boolean(request && request.kind !== "transfer");
  // Only a subscription Stripe still charges is one (active, trialing,
  // past_due, unpaid); an abandoned first payment (incomplete,
  // incomplete_expired) or a cancelled one is not. Once the student has
  // left or withdrawn, nothing is charged by itself any more.
  const subscription =
    isLiveSubscription(reg.subscription_status) && !left && !withdrawn;
  const paidLei = lei(
    rows
      .filter((r) => r.method !== "credit" && r.kind !== "credit")
      .reduce((sum, r) => sum + Math.max(0, Number(r.amount_lei) || 0), 0),
  );
  // paidLei counts payment rows only, which the webhook writes for group
  // payments: a private package paid by Stripe has none. Whether money was
  // received at all follows the delete rule (_shared/money-received.ts).
  const received = moneyReceived(reg, rows).blocked;

  let months: AccountMonth[] | null = null;
  let monthsStatus: AccountEnrolment["monthsStatus"] = null;
  let nextPayment: AccountEnrolment["nextPayment"] = null;
  let noPaymentReason: MonthPaymentRefusal | null = null;
  let firstPayment: AccountEnrolment["firstPayment"] = null;

  if (isGroup) {
    const level = cohort?.level ?? reg.level;
    const summary = groupMonths({
      total: reg.months_total ?? groupMonthsFor(level),
      startDate: cohort?.start_date ?? null,
      rows: rows as MonthPaymentRow[],
      // A live card subscription's month is due from the day after its
      // charge (group-months.ts).
      subscriptionStatus: reg.subscription_status,
      ...(today ? { today } : {}),
    });
    months = summary.months.map((m) => ({
      month: m.month,
      state:
        m.state === "unpaid"
          ? "unpaid"
          : m.state === "granted"
            ? "granted"
            : "paid",
      due: m.due,
      dueFrom: m.dueFrom,
    }));
    // A student who left or withdrew owes nothing more: no "unpaid" verdict.
    monthsStatus = left || withdrawn ? null : summary.status;
    const check = monthPaymentCheck({
      registration: reg,
      cohort,
      rows: rows as MonthPaymentRow[],
      ...(today ? { today } : {}),
    });
    if (check.ok)
      nextPayment = {
        month: check.month,
        total: check.total,
        amountLei: check.amountBani / 100,
        due: check.due,
        dueFrom: check.dueFrom,
      };
    else noPaymentReason = check.reason;

    // Nothing paid yet, still in the group: the first payment is the
    // normal checkout, with the link the "finish your payment" email uses
    // (group-holds.ts, finishPaymentUrl). Monthly: what is paid now, months
    // 1 to the one under way (the months a late joiner missed included),
    // one more when the next starts within 48 hours (group-billing-
    // timing.ts); in full: the whole course. Only while the money is still
    // to come: unpaid, pending, expired or failed (AGENTS.md), never paid,
    // past_due, free or refunded.
    if (
      check.ok === false &&
      check.reason === "not_started" &&
      FIRST_PAYMENT_STATUSES.includes(reg.payment_status) &&
      !left &&
      !withdrawn &&
      cohort &&
      cohort.status !== "completed"
    ) {
      const plan = planOf(reg.plan);
      const level = reg.level ?? cohort.level;
      const format = reg.format ?? cohort.format;
      const quantity = Math.max(1, Math.min(100, Number(reg.quantity) || 1));
      const timing = groupBillingTiming({
        startDate: cohort.start_date,
        monthsTotal: summary.total,
        ...(today ? { now: new Date(`${today}T12:00:00Z`) } : {}),
      });
      const months =
        plan === "full"
          ? summary.total
          : timing.ok
            ? timing.timing.monthsAtSignup
            : 1;
      const courseOver = !timing.ok && timing.reason === "course_over";
      if (!courseOver) {
        const monthlyBani =
          groupMonthlyUnitAmount(level, format, cohort.price_lei) * quantity;
        const bani =
          plan === "full"
            ? groupFullCourseUnitAmount(level, format, cohort.price_lei)
            : monthlyBani * months;
        const params = new URLSearchParams({ courseType: "group" });
        params.set("registrationId", reg.id);
        params.set("plan", plan);
        firstPayment = {
          amountLei: bani / 100,
          months,
          plan,
          url: `/checkout?${params.toString()}`,
          billing:
            plan === "monthly" && timing.ok
              ? billingSummary(timing.timing)
              : null,
          monthlyLei: monthlyBani / 100,
        };
      }
    }
  }

  const now = today ? new Date(`${today}T12:00:00Z`) : new Date();
  const options = cancelOptions(reg, cohort?.status ?? null, now);
  // Once the student has withdrawn or cancelled, there is nothing to pay.
  if (request && request.kind !== "transfer") {
    nextPayment = null;
    noPaymentReason = noPaymentReason ?? "withdrawn";
  }

  // The catch-up fee, when it is owed and payable (catch-up-fee.ts, the
  // rule create-catch-up-payment applies): never after a withdrawal or
  // cancellation sent from here, nor once the student has left.
  const catchUpCheck = catchUpPaymentCheck(reg);
  const catchUp =
    catchUpCheck.ok && !withdrawn
      ? { amountLei: catchUpCheck.amountBani / 100 }
      : null;

  return {
    id: reg.id,
    kind: reg.form_type,
    level: cohort?.level ?? reg.level,
    format: cohort?.format ?? reg.format,
    signedUpAt: reg.created_at,
    paymentStatus: reg.payment_status,
    group:
      isGroup && cohort
        ? {
            titleRo: cohort.title_ro,
            titleEn: cohort.title_en,
            scheduleRo: cohort.schedule_label_ro,
            scheduleEn: cohort.schedule_label_en,
            startDate: cohort.start_date,
            finished: cohort.status === "completed",
          }
        : null,
    left,
    withdrawn,
    paidLei,
    moneyReceived: received,
    subscription,
    months,
    monthsStatus,
    nextPayment,
    noPaymentReason,
    firstPayment,
    catchUp,
    earlyStartNeeded:
      isGroup && !request
        ? needsEarlyStartRequest(reg, cohort?.start_date ?? null, now)
        : false,
    withdrawalUntil: request ? null : options.withdrawalUntil,
    canCancel: request ? false : options.cancel,
    request,
    lessons:
      reg.form_type === "private" && reg.quantity ? Number(reg.quantity) : null,
    payments: rows
      .map((r) => ({
        paidAt: r.paid_at,
        amountLei: lei(r.amount_lei),
        granted: r.method === "credit" || r.kind === "credit",
        catchUp: isCatchUpPayment(r),
        monthFrom: r.month_from,
        monthTo: r.month_to ?? r.month_from,
      }))
      .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt)),
    // registrations.refunded_amount is in Stripe minor units (bani).
    refundedLei: reg.refunded_amount ? reg.refunded_amount / 100 : 0,
  };
}

/** Newest sign-up first; a course still running before one that was left. */
export function buildAccount(
  regs: AccountRegistrationRow[],
  cohorts: AccountCohortRow[],
  today?: string,
  requests: AccountRequestRow[] = [],
): AccountEnrolment[] {
  const byId = new Map(cohorts.map((c) => [c.id, c]));
  // Per sign-up: the open request, of any kind; else the latest withdrawal
  // or cancellation the owner has handled (the student stays withdrawn).
  // A handled move is over: the card shows the group as it is now.
  const open = new Map<string, AccountRequest>();
  const handled = new Map<string, AccountRequest>();
  for (const q of requests) {
    if (
      q.kind !== "withdrawal" &&
      q.kind !== "cancellation" &&
      q.kind !== "transfer"
    )
      continue;
    if (!q.handled_at) {
      open.set(q.registration_id, {
        kind: q.kind,
        requestedAt: q.requested_at,
      });
      continue;
    }
    if (q.kind === "transfer") continue;
    const prior = handled.get(q.registration_id);
    if (!prior || Date.parse(q.requested_at) > Date.parse(prior.requestedAt))
      handled.set(q.registration_id, {
        kind: q.kind,
        requestedAt: q.requested_at,
        handled: true,
      });
  }
  return regs
    .map((r) =>
      buildEnrolment(
        r,
        r.cohort_id ? (byId.get(r.cohort_id) ?? null) : null,
        today,
        open.get(r.id) ?? handled.get(r.id) ?? null,
      ),
    )
    .sort(
      (a, b) =>
        Number(a.left) - Number(b.left) ||
        Date.parse(b.signedUpAt) - Date.parse(a.signedUpAt),
    );
}

// ---------------------------------------------------------------------------
// Credit (Terms, section 4)
// ---------------------------------------------------------------------------

/** A student_credits row with its uses, as the server reads it. */
export interface AccountCreditRow extends CreditRow {
  id: string;
  origin: string;
  student_credit_uses: CreditUseRow[] | null;
}

export interface AccountCredit {
  id: string;
  remainingLei: number;
  amountLei: number;
  /** When it runs out, ISO. */
  expiresAt: string;
  /** Still usable, or expired with the rest owed back in money. */
  status: "active" | "refund_due";
  daysLeft: number;
  /** Whole private lessons the rest would pay for. */
  privateLessons: number;
}

/**
 * The credit a student still has: usable, or expired and owed back in money.
 * Credit that is used up, or that ended under the earlier Terms, is left
 * out; so are where it came from and every internal detail (the card
 * payment, notes, who recorded it).
 */
export function buildCredits(
  rows: AccountCreditRow[],
  now: Date = new Date(),
): AccountCredit[] {
  return rows
    .map((row) => {
      const state = creditState(row, row.student_credit_uses ?? [], now);
      return { row, state };
    })
    .filter(
      ({ state }) => state.status === "active" || state.status === "refund_due",
    )
    .map(({ row, state }) => ({
      id: row.id,
      remainingLei: state.remainingLei,
      amountLei: state.amountLei,
      expiresAt: row.expires_at,
      status: state.status as "active" | "refund_due",
      daysLeft: state.daysLeft,
      privateLessons: state.privateLessons,
    }))
    .sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
}

// ---------------------------------------------------------------------------
// Words on the page
// ---------------------------------------------------------------------------

const KIND: Record<Lang, Record<string, string>> = {
  ro: {
    group: "Curs de grup",
    private: "Lecții private",
    kids: "Curs pentru copii",
    trial: "Lecție de probă",
  },
  en: {
    group: "Group course",
    private: "Private lessons",
    kids: "Kids course",
    trial: "Trial lesson",
  },
};

const FORMAT: Record<Lang, Record<string, string>> = {
  ro: { online: "online", fizic: "fizic, la centru" },
  en: { online: "online", fizic: "in person, at the centre" },
};

/** "Curs de grup A1 · online", or the group's own title when it has one. */
export function enrolmentTitle(e: AccountEnrolment, lang: Lang): string {
  const own = lang === "en" ? e.group?.titleEn : e.group?.titleRo;
  if (own) return own;
  const kind = KIND[lang][e.kind] ?? e.kind;
  const level = e.kind === "group" && e.level ? ` ${e.level}` : "";
  const format = e.format ? FORMAT[lang][e.format] : undefined;
  return `${kind}${level}${format ? ` · ${format}` : ""}`;
}

export function formatLei(amount: number, lang: Lang): string {
  return `${new Intl.NumberFormat(lang === "en" ? "en-GB" : "ro-RO", {
    maximumFractionDigits: 2,
  }).format(amount)} lei`;
}

/** A calendar date (YYYY-MM-DD) or an instant, shown as a long date. */
export function formatDay(value: string, lang: Lang): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00Z`)
    : new Date(value);
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ro-RO", {
    timeZone: "Europe/Bucharest",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** "luna 4" or "lunile 1–3"; null when the payment names no month. */
export function paymentMonths(p: AccountPayment, lang: Lang): string | null {
  if (!p.monthFrom) return null;
  const to = p.monthTo ?? p.monthFrom;
  if (to === p.monthFrom)
    return lang === "en" ? `month ${p.monthFrom}` : `luna ${p.monthFrom}`;
  return lang === "en"
    ? `months ${p.monthFrom}–${to}`
    : `lunile ${p.monthFrom}–${to}`;
}
