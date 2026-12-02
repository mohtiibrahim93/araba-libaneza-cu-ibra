/**
 * Card payments made on the site for a group course, recorded month by month
 * as "Card online" (owner, 4 Nov 2026). Called by the Stripe webhook.
 *
 * A monthly invoice covers the lowest month not yet paid or granted; a
 * payment for the whole course covers every month still open. stripe_ref (the
 * invoice, session or payment-intent id) is unique, so a redelivered event
 * records nothing twice. months_paid is then the number of months covered,
 * the same count admin-registrations writes for a payment the owner records.
 *
 * Billing that follows the course (owner, 29 Nov 2026; group-billing-
 * timing.ts): the sign-up invoice may pay several months (`months`). Someone
 * who joins a group already under way pays every month from month 1, the
 * months missed included (owner, 2 Dec 2026): their sign-up invoice covers
 * months 1 to the one joined in, as paid months, and the following monthly
 * invoices cover the months after it, in order. Nothing is granted for them.
 *
 * Sign-ups made before that rule paid from the month they joined
 * (`startsAtMonth`, from first_month in the Stripe metadata). For those
 * alone, on that first payment, the months before it are still recorded as
 * granted, with no money (JOINED_LATER_NOTE), as they were sold; rows
 * already recorded that way stay as they are and still read as granted.
 *
 * The catch-up fee (kind "catch_up", catch-up-fee.ts) covers no month: it is
 * neither read nor written here.
 */
import { groupMonths, type MonthPaymentRow } from "./group-months.ts";
import { GROUP_MONTHS } from "./prices.ts";

export interface OnlinePayment {
  ref: string;
  amountLei: number;
  paidAt: string;
  /** Months this one payment covers (one_month_each); 1 when not given. */
  months?: number;
  /**
   * Older sign-ups only (before 2 Dec 2026): the course month the student
   * joined at and paid from. Used only while no month is recorded on the
   * sign-up yet. New sign-ups pay from month 1 and never send it.
   */
  startsAtMonth?: number;
}

/**
 * Note on the months before the one joined, for a sign-up made before 2 Dec
 * 2026 (it paid from the month joined). New sign-ups pay from month 1.
 */
export const JOINED_LATER_NOTE =
  "Intrat în grupă mai târziu: lunile dinainte nu se plătesc prin abonament; recuperarea lecțiilor pierdute, conform Termenilor (secțiunea 3).";

// deno-lint-ignore no-explicit-any
export async function recordOnlineGroupMonths(
  supabase: any,
  registrationId: string,
  payments: OnlinePayment[],
  covers: "one_month_each" | "whole_course",
  /**
   * rethrow: for a payment that is recorded nowhere else (one month paid from
   * the student's account), a failure must reach the webhook so Stripe sends
   * the event again. The default swallows it, for payments already recorded
   * on the registration itself.
   */
  options: { rethrow?: boolean } = {},
): Promise<void> {
  try {
    const { data: reg } = await supabase
      .from("registrations")
      .select("id, form_type, level, cohort_id, months_total")
      .eq("id", registrationId)
      .maybeSingle();
    if (!reg || reg.form_type !== "group") return;
    let level = reg.level as string | null;
    let startDate: string | null = null;
    if (reg.cohort_id) {
      const { data: c } = await supabase
        .from("group_cohorts")
        .select("level, start_date")
        .eq("id", reg.cohort_id)
        .maybeSingle();
      level = c?.level ?? level;
      startDate = c?.start_date ?? null;
    }
    const total =
      reg.months_total ??
      GROUP_MONTHS[
        (level ?? "A1").toUpperCase() as keyof typeof GROUP_MONTHS
      ] ??
      GROUP_MONTHS.A1;

    const readRows = async () => {
      const { data } = await supabase
        .from("registration_payments")
        .select(
          "kind, method, amount_lei, paid_at, month_from, month_to, note, stripe_ref",
        )
        .eq("registration_id", registrationId);
      return data;
    };
    for (const p of payments) {
      if (!(p.amountLei > 0)) continue;
      let rows = await readRows();
      if (
        (rows ?? []).some(
          (r: { stripe_ref: string | null }) => r.stripe_ref === p.ref,
        )
      )
        continue;
      // An older sign-up that joined a group under way and paid from that
      // month: the months before are granted (no money) on the first
      // payment, so this one covers the month joined. Its own stripe_ref
      // keeps a redelivered or simultaneous event from adding it twice.
      const joinedAt = Math.min(
        total,
        Math.max(1, Math.floor(Number(p.startsAtMonth ?? 1)) || 1),
      );
      const monthRows = (rows ?? []).filter(
        (r: { month_from: number | null }) => r.month_from != null,
      );
      if (covers === "one_month_each" && joinedAt > 1 && !monthRows.length) {
        const { error: grantErr } = await supabase
          .from("registration_payments")
          .insert({
            registration_id: registrationId,
            kind: "credit",
            method: "credit",
            amount_lei: 0,
            recorded_by: "stripe",
            paid_at: p.paidAt,
            month_from: 1,
            month_to: joinedAt - 1,
            note: JOINED_LATER_NOTE,
            stripe_ref: `${p.ref}:before`,
          });
        if (grantErr && grantErr.code !== "23505") throw grantErr;
        rows = await readRows();
      }
      const summary = groupMonths({
        total,
        startDate,
        rows: (rows ?? []) as MonthPaymentRow[],
      });
      const lastCovered = Math.max(
        0,
        ...(rows ?? []).map((r: MonthPaymentRow) => r.month_to ?? 0),
      );
      // Money is always recorded: if every month is already covered (say a
      // granted month plus a full Stripe schedule), it goes after the last.
      const from = summary.nextUncovered ?? lastCovered + 1;
      let to = from;
      if (covers === "whole_course") {
        to = from;
        while (
          to + 1 <= summary.total &&
          summary.months[to]?.state === "unpaid"
        )
          to++;
      } else {
        // A sign-up invoice that paid several months (months 1 to the one
        // joined in, plus the next within 48 hours) covers them all, as long
        // as they are still open.
        const count = Math.max(1, Math.floor(Number(p.months ?? 1)) || 1);
        while (
          to - from + 1 < count &&
          to + 1 <= summary.total &&
          summary.months[to]?.state === "unpaid"
        )
          to++;
      }
      const { error } = await supabase.from("registration_payments").insert({
        registration_id: registrationId,
        kind: covers === "whole_course" ? "full" : "month",
        method: "card_online",
        amount_lei: Math.round(p.amountLei * 100) / 100,
        recorded_by: "stripe",
        paid_at: p.paidAt,
        month_from: from,
        month_to: to,
        stripe_ref: p.ref,
      });
      // 23505: the same event arrived twice at once; the other one recorded it.
      if (error && error.code !== "23505") throw error;
    }

    const { data: after } = await supabase
      .from("registration_payments")
      .select("kind, method, amount_lei, paid_at, month_from, month_to, note")
      .eq("registration_id", registrationId);
    const summary = groupMonths({
      total,
      startDate,
      rows: (after ?? []) as MonthPaymentRow[],
    });
    await supabase
      .from("registrations")
      .update({ months_total: total, months_paid: summary.covered })
      .eq("id", registrationId);
  } catch (err) {
    // The payment itself is already recorded on the registration; a failure
    // here must not make Stripe retry the whole event.
    console.error("[group-online-months] could not record months:", err);
    if (options.rethrow) throw err;
  }
}
