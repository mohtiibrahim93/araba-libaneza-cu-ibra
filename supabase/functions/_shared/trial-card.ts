/**
 * The card saved for a free trial lesson (owner, 29 Nov 2026).
 *
 * The trial costs 0 lei; the card only holds the spot, and is charged the
 * price of a private lesson if the student cancels less than 24 hours
 * before or does not come (TRIAL_NO_SHOW_FEE_BANI; the notice on /trial).
 *
 * Two things here:
 *
 *   - what Stripe's card page says (trialCardPageText): the trial, its day
 *     and time in the visitor's language (Bucharest time), 0 lei, then the
 *     site's own words on when the card could be charged;
 *
 *   - after a free cancellation (24 hours or more before, not counted as a
 *     late one), whether the card can go: it is removed from Stripe only
 *     when nothing else of the student's needs it (cardStillNeeded): no
 *     other lesson booked from now on, no lost trial whose fee may still be
 *     charged, no sign-up waiting to be paid or being paid, no live card
 *     subscription. A late cancellation or a no-show keeps the card: the
 *     fee needs it. removeTrialCardIfUnneeded does it, and never throws:
 *     the cancellation stands whatever Stripe answers.
 *
 * No Deno imports: the decision is unit-tested in Node.
 */
import { TRIAL_NO_SHOW_FEE_BANI } from "./prices.ts";
import { LIVE_SUBSCRIPTION_STATUSES } from "./subscription-status.ts";

type Lang = "ro" | "en";

/** Free changes stop 24 hours before the lesson (booking-manage). */
export const TRIAL_FREE_CANCEL_MS = 24 * 60 * 60 * 1000;

/** "joi, 3 decembrie 2026, la 18:00 (ora României)" / "Thursday, 3 December 2026, at 18:00 (Romania time)". */
export function trialWhenLabel(iso: string, lang: Lang): string {
  const parts = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ro-RO", {
    timeZone: "Europe/Bucharest",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const day = `${get("weekday")}, ${get("day")} ${get("month")} ${get("year")}`;
  const time = `${get("hour")}:${get("minute")}`;
  return lang === "en"
    ? `${day}, at ${time} (Romania time)`
    : `${day}, la ${time} (ora României)`;
}

/**
 * The summary on Stripe's card page (Checkout custom_text, at most 1200
 * characters): the trial, when, 0 lei, and the card rule as /trial states it.
 */
export function trialCardPageText(startIso: string, lang: Lang): string {
  const fee = TRIAL_NO_SHOW_FEE_BANI / 100;
  const when = trialWhenLabel(startIso, lang);
  return lang === "en"
    ? `Free trial lesson, ${when}, 0 lei. Your card only holds the spot; nothing is charged. You can cancel or reschedule free of charge at least 24 hours before. If you cancel less than 24 hours before, or you do not show up, ${fee} lei is charged, because the time was kept for you.`
    : `Lecție de probă gratuită, ${when}, 0 lei. Cardul doar îți ține locul, nu se încasează nimic. Poți anula sau reprograma gratuit cu cel puțin 24 de ore înainte. Dacă anulezi cu mai puțin de 24 de ore înainte, sau nu te prezinți, se încasează ${fee} lei, pentru că ora a fost rezervată pentru tine.`;
}

/** A trial cancelled for free: 24 hours or more before, and not counted as late. */
export function isFreeTrialCancellation(input: {
  eventTypeSlug: string | null | undefined;
  startAt: string;
  lateByStudent: boolean;
  now?: Date;
}): boolean {
  if (input.eventTypeSlug !== "trial" || input.lateByStudent) return false;
  const now = (input.now ?? new Date()).getTime();
  return Date.parse(input.startAt) - now >= TRIAL_FREE_CANCEL_MS;
}

export interface CardBookingRow {
  id: string;
  registration_id?: string | null;
  status: string | null;
  end_at: string;
  event_type_slug?: string | null;
  trial_outcome?: string | null;
}

export interface CardRegistrationRow {
  id: string;
  payment_status: string | null;
  subscription_status?: string | null;
  no_show_fee_status?: string | null;
}

/** Sign-ups whose payment is still to be made or is under way. */
const WAITING_PAYMENT = ["unpaid", "pending"];

export type CardNeed =
  | "upcoming_booking"
  | "no_show_fee"
  | "unpaid_registration"
  | "live_subscription";

/**
 * Why the card must stay, or null when nothing needs it. `bookings` and
 * `registrations` are all of the student's (same address), the cancelled
 * booking included; `stripeSubscriptionStatuses` are the statuses of the
 * Stripe customer's subscriptions.
 */
export function cardStillNeeded(input: {
  cancelledBookingId: string;
  bookings: CardBookingRow[];
  registrations: CardRegistrationRow[];
  stripeSubscriptionStatuses: string[];
  now?: Date;
}): CardNeed | null {
  const now = (input.now ?? new Date()).getTime();
  const others = input.bookings.filter(
    (b) => b.id !== input.cancelledBookingId,
  );
  if (
    others.some((b) => b.status === "confirmed" && Date.parse(b.end_at) > now)
  )
    return "upcoming_booking";
  const feeSettled = new Set(
    input.registrations
      .filter(
        (r) =>
          r.no_show_fee_status === "paid" ||
          r.no_show_fee_status === "refunded",
      )
      .map((r) => r.id),
  );
  if (
    others.some(
      (b) =>
        b.event_type_slug === "trial" &&
        b.trial_outcome === "lost" &&
        !feeSettled.has(b.registration_id ?? ""),
    )
  )
    return "no_show_fee";
  if (
    input.registrations.some((r) =>
      WAITING_PAYMENT.includes(r.payment_status ?? ""),
    )
  )
    return "unpaid_registration";
  if (
    input.registrations.some((r) =>
      LIVE_SUBSCRIPTION_STATUSES.includes(r.subscription_status ?? ""),
    ) ||
    input.stripeSubscriptionStatuses.some((s) =>
      LIVE_SUBSCRIPTION_STATUSES.includes(s),
    )
  )
    return "live_subscription";
  return null;
}

/** What happened to the card: removed, kept (needed, or Stripe failed), or there was none. */
export type CardOutcome = "removed" | "kept" | "none";

const escapeIlike = (v: string) => v.replace(/([%_\\])/g, "\\$1");

/**
 * After a free trial cancellation: remove the saved card from Stripe when
 * nothing else needs it. Never throws; a failure is logged and the card
 * counts as kept.
 */
export async function removeTrialCardIfUnneeded(
  // deno-lint-ignore no-explicit-any
  db: any,
  // deno-lint-ignore no-explicit-any
  stripe: any,
  booking: {
    id: string;
    registration_id: string | null;
    student_email: string | null;
  },
  now: Date = new Date(),
): Promise<CardOutcome> {
  try {
    const stored = String(booking.student_email ?? "").trim();
    const email = stored.toLowerCase();
    // Without the address the other bookings cannot be checked: keep it.
    if (!email || !stripe) return "kept";
    const address = escapeIlike(email);
    const [{ data: bookings, error: bErr }, { data: regs, error: rErr }] =
      await Promise.all([
        db
          .from("bookings")
          .select(
            "id, registration_id, status, end_at, event_type_slug, trial_outcome",
          )
          .ilike("student_email", address),
        db
          .from("registrations")
          .select(
            "id, payment_status, subscription_status, no_show_fee_status, stripe_session_id",
          )
          .ilike("email", address)
          .is("anonymized_at", null),
      ]);
    if (bErr || rErr) throw bErr ?? rErr;

    // The trial's own card: on the customer of its 0-lei setup session; if
    // that session is not on the sign-up any more, the customers of the
    // address.
    const trialReg = (
      (regs ?? []) as Array<{
        id: string;
        stripe_session_id?: string | null;
      }>
    ).find((r) => r.id === booking.registration_id);
    const customers = new Set<string>();
    const sessionId = String(trialReg?.stripe_session_id ?? "");
    if (sessionId.startsWith("cs_")) {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const customer =
        typeof session?.customer === "string"
          ? session.customer
          : session?.customer?.id;
      if (session?.mode === "setup" && customer) customers.add(customer);
    }
    if (customers.size === 0) {
      // Stripe's email filter is case-sensitive: the address as stored,
      // and the lowercased one when it differs. Found under neither, the
      // card is left alone.
      for (const spelling of new Set([stored, email])) {
        const found = await stripe.customers.list({
          email: spelling,
          limit: 10,
        });
        for (const c of found?.data ?? []) if (c?.id) customers.add(c.id);
      }
    }
    if (customers.size === 0) return "none";

    const statuses: string[] = [];
    for (const customer of customers) {
      const subs = await stripe.subscriptions.list({
        customer,
        status: "all",
        limit: 100,
      });
      for (const s of subs?.data ?? []) statuses.push(String(s.status));
    }
    const need = cardStillNeeded({
      cancelledBookingId: booking.id,
      bookings: (bookings ?? []) as CardBookingRow[],
      registrations: (regs ?? []) as CardRegistrationRow[],
      stripeSubscriptionStatuses: statuses,
      now,
    });
    if (need) {
      console.log(`[trial-card] booking ${booking.id}: card kept (${need})`);
      return "kept";
    }

    let removed = 0;
    for (const customer of customers) {
      const methods = await stripe.customers.listPaymentMethods(customer, {
        limit: 100,
      });
      for (const m of methods?.data ?? []) {
        await stripe.paymentMethods.detach(m.id);
        removed++;
      }
    }
    console.log(
      `[trial-card] booking ${booking.id}: ${removed} saved payment method(s) removed`,
    );
    return removed > 0 ? "removed" : "none";
  } catch (e) {
    console.error(
      `[trial-card] booking ${booking.id}: the card could not be removed`,
      e,
    );
    return "kept";
  }
}
