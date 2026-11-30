/**
 * Which Stripe subscription statuses are a live subscription (owner, 29 Nov
 * 2026): one Stripe still charges, or is still trying to charge.
 *
 *   active     charging month by month;
 *   trialing   the month paid at sign-up is running and the monthly charges
 *              start on the course's next anniversary (billing follows the
 *              course start, _shared/group-billing-timing.ts): paid and live
 *              exactly like "active";
 *   past_due   a monthly charge failed and Stripe is retrying it;
 *   unpaid     Stripe's retries ran out (Stripe's word, not our
 *              payment_status "unpaid").
 *
 * Not live: incomplete (the first payment was opened and not made),
 * incomplete_expired (it never was), canceled, paused.
 *
 * Pure: no Deno or browser imports.
 */
export const LIVE_SUBSCRIPTION_STATUSES: readonly string[] = [
  "active",
  "trialing",
  "past_due",
  "unpaid",
];

export function isLiveSubscription(status: string | null | undefined): boolean {
  return LIVE_SUBSCRIPTION_STATUSES.includes(status ?? "");
}
