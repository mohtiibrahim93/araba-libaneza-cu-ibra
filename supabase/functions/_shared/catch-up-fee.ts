/**
 * The catch-up fee (owner, 2 Dec 2026).
 *
 * A student already in a group who misses lessons WITHOUT a good reason pays
 * a one-time fee, CATCH_UP_FEE_LEI (200 lei), which covers catching up all
 * the missed material with the teacher, unlimited hours, until the course
 * ends. They choose how to pay: by card on the site ("Contul meu", through
 * create-catch-up-payment), or in cash / by bank transfer to the owner, who
 * records it in the admin. Lessons missed for a good reason ("absență
 * motivată", lesson_excusals) are made up free: no fee.
 *
 * The fee is NOT a payment_status value and never changes payment_status or
 * the months (AGENTS.md: payment_status tracks the sign-up's own money). Its
 * state is registrations.catch_up_fee_status:
 *
 *   null      nothing owed
 *   owed      marked by the owner: "Recuperare 200 lei de plătit"
 *   paid      received (card on the site, cash or transfer)
 *   waived    the owner cancelled the mark
 *   refunded  a card payment of it was refunded in full
 *
 * The money is one registration_payments row of kind "catch_up", with no
 * months: it pays for no month of the course. It counts as money received
 * (money-received.ts).
 *
 * The rules here are pure (no Deno or browser imports), so the admin, the
 * payment function, the webhook and "Contul meu" agree; the one function
 * that writes, recordCatchUpPayment, is handed its database client.
 */
import { CATCH_UP_FEE_BANI, CATCH_UP_FEE_LEI } from "./prices.ts";

/** Marks the Stripe PaymentIntent so the webhook records the fee and nothing else. */
export const CATCH_UP_PURPOSE = "catch_up_fee";

/** The registration_payments kind of the fee: money, no month. */
export const CATCH_UP_KIND = "catch_up";

export const CATCH_UP_FEE_STATUSES = [
  "owed",
  "paid",
  "waived",
  "refunded",
] as const;
export type CatchUpFeeStatus = (typeof CATCH_UP_FEE_STATUSES)[number];

/** How the owner may receive it outside the site: cash or bank transfer. */
export const CATCH_UP_MANUAL_METHODS = ["cash", "transfer"] as const;
export type CatchUpManualMethod = (typeof CATCH_UP_MANUAL_METHODS)[number];

/** The admin's words for each state (the admin is in Romanian). */
export const CATCH_UP_FEE_LABELS: Record<CatchUpFeeStatus, string> = {
  owed: `Recuperare ${CATCH_UP_FEE_LEI} lei de plătit`,
  paid: `Recuperare ${CATCH_UP_FEE_LEI} lei plătită`,
  waived: "Recuperare anulată: nu e nimic de plătit",
  refunded: "Recuperare rambursată",
};

/** A payment row that is the catch-up fee (not a month of the course). */
export const isCatchUpPayment = (p: { kind?: string | null }) =>
  p.kind === CATCH_UP_KIND;

export const catchUpStatusOf = (v: unknown): CatchUpFeeStatus | null =>
  (CATCH_UP_FEE_STATUSES as readonly unknown[]).includes(v)
    ? (v as CatchUpFeeStatus)
    : null;

// ---------------------------------------------------------------------------
// Paying it by card ("Contul meu" and create-catch-up-payment)
// ---------------------------------------------------------------------------

export interface CatchUpRegistration {
  form_type: string | null;
  payment_status?: string | null;
  canceled_at?: string | null;
  anonymized_at?: string | null;
  catch_up_fee_status?: string | null;
}

export type CatchUpRefusal =
  /** Only group courses have the fee. */
  | "not_group"
  /** The student left the group, was refunded or erased. */
  | "withdrawn"
  /** Nothing is owed: never marked, cancelled, or already paid. */
  | "not_owed";

export type CatchUpCheck =
  { ok: true; amountBani: number } | { ok: false; reason: CatchUpRefusal };

/**
 * Whether the fee can be paid by card now, and how much. A withdrawal or
 * cancellation sent from "Contul meu" is checked by the caller as well
 * (group-enrolment.ts, withdrawnPaymentError): it needs the database.
 */
export function catchUpPaymentCheck(reg: CatchUpRegistration): CatchUpCheck {
  if (reg.form_type !== "group") return { ok: false, reason: "not_group" };
  if (reg.anonymized_at || reg.canceled_at || reg.payment_status === "refunded")
    return { ok: false, reason: "withdrawn" };
  if (reg.catch_up_fee_status !== "owed")
    return { ok: false, reason: "not_owed" };
  return { ok: true, amountBani: CATCH_UP_FEE_BANI };
}

// ---------------------------------------------------------------------------
// The owner's three actions (admin-registrations)
// ---------------------------------------------------------------------------

/** mark: "Recuperare 200 lei de plătit"; cancel: take the mark off; record: paid in cash / by transfer. */
export type CatchUpAction = "mark" | "cancel" | "record";

/** The states each action starts from. */
export const CATCH_UP_FROM: Record<
  CatchUpAction,
  Array<CatchUpFeeStatus | null>
> = {
  // Not over a fee already paid: it is one fee, once.
  mark: [null, "waived", "refunded"],
  cancel: ["owed"],
  record: ["owed"],
};

/** Why an action does not apply to the state the sign-up is in, or null. */
export function catchUpActionError(
  action: CatchUpAction,
  current: unknown,
): string | null {
  const status = catchUpStatusOf(current);
  if (CATCH_UP_FROM[action].includes(status)) return null;
  if (status === "paid") return "Recuperarea e deja plătită.";
  if (action === "mark") return "Recuperarea e deja marcată de plătit.";
  return "Recuperarea nu e marcată de plătit.";
}

/**
 * The PostgREST filter that lets an update go through only from the states
 * the action starts from, so two clicks (or the owner and the webhook at the
 * same moment) cannot both move it.
 */
export function catchUpFromFilter(action: CatchUpAction): string {
  const parts = CATCH_UP_FROM[action].map((s) =>
    s === null ? "catch_up_fee_status.is.null" : `catch_up_fee_status.eq.${s}`,
  );
  return parts.join(",");
}

// ---------------------------------------------------------------------------
// The card payment, recorded by the Stripe webhook
// ---------------------------------------------------------------------------

/**
 * Record a catch-up fee paid by card: one registration_payments row (kind
 * "catch_up", "Card online", no months; stripe_ref = the PaymentIntent, so a
 * redelivered event records nothing twice) and the fee marked paid. Money
 * that arrived is always recorded, even if the owner cancelled the mark in
 * the meantime. It never touches payment_status or the months. A failure is
 * thrown, so Stripe sends the event again: this is the only record of the
 * money.
 */
export async function recordCatchUpPayment(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  registrationId: string,
  payment: { ref: string; amountLei: number; paidAt: string },
): Promise<void> {
  if (!(payment.amountLei > 0)) return;
  const { error: insertError } = await supabase
    .from("registration_payments")
    .insert({
      registration_id: registrationId,
      kind: CATCH_UP_KIND,
      method: "card_online",
      amount_lei: Math.round(payment.amountLei * 100) / 100,
      recorded_by: "stripe",
      paid_at: payment.paidAt,
      month_from: null,
      month_to: null,
      stripe_ref: payment.ref,
    });
  // 23505: the same event arrived twice; the first one recorded it.
  if (insertError && insertError.code !== "23505") throw insertError;
  // Paid, unless a refund has already come in (Stripe does not guarantee
  // the order of events).
  const { error: updateError } = await supabase
    .from("registrations")
    .update({
      catch_up_fee_status: "paid",
      catch_up_fee_paid_at: payment.paidAt,
    })
    .eq("id", registrationId)
    .or("catch_up_fee_status.is.null,catch_up_fee_status.neq.refunded");
  if (updateError) throw updateError;
}
