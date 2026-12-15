// Closing a registration's open Stripe payment instruments. Dependency-free
// (only the Stripe client passed in), so any payment function can use it.

export interface StripeInstruments {
  stripe_session_id: string | null;
  stripe_subscription_id: string | null;
}

/**
 * Close the open Stripe payment of a hold that ran out (or of a sign-up the
 * student withdrew from, student-cancel). Returns false when Stripe has
 * taken (or is still taking) the money: then nothing is released, the
 * webhook records the payment.
 */
export async function closeStripePayment(
  // deno-lint-ignore no-explicit-any
  stripe: any,
  r: StripeInstruments,
) {
  if (!stripe) return true;
  const pi = r.stripe_session_id?.startsWith("pi_")
    ? r.stripe_session_id
    : null;
  const cs = r.stripe_session_id?.startsWith("cs_")
    ? r.stripe_session_id
    : null;
  const sub = r.stripe_subscription_id?.startsWith("sub_")
    ? r.stripe_subscription_id
    : null;
  if (pi) {
    const intent = await stripe.paymentIntents.retrieve(pi);
    if (["succeeded", "processing", "requires_capture"].includes(intent.status))
      return false;
    if (intent.status !== "canceled") await stripe.paymentIntents.cancel(pi);
  }
  if (cs) {
    const session = await stripe.checkout.sessions.retrieve(cs);
    // A completed setup session (a trial's saved card) took no money.
    if (session.status === "complete" && session.mode !== "setup") return false;
    if (session.status === "open") await stripe.checkout.sessions.expire(cs);
  }
  if (sub) {
    const subscription = await stripe.subscriptions.retrieve(sub);
    if (subscription.status === "incomplete")
      await stripe.subscriptions.cancel(sub);
    else if (!["incomplete_expired", "canceled"].includes(subscription.status))
      return false;
  }
  return true;
}

/**
 * Before a payment function opens a new instrument, close the ones the OTHER
 * flows left open on the same row (audit 14 Dec 2026, A4): an open Checkout
 * session (cs_), an unfinished PaymentIntent (pi_) and an incomplete
 * subscription (sub_), so a plan switch or a switch between the embedded form
 * and the hosted page cannot leave two payable instruments. `keep` is the
 * prefix the caller manages itself (it reuses or replaces that one).
 * Returns false when one of them has taken (or is taking) money: the caller
 * must not open another.
 */
export async function closeOtherStripePayments(
  // deno-lint-ignore no-explicit-any
  stripe: any,
  r: StripeInstruments,
  keep: "pi_" | "cs_",
): Promise<boolean> {
  return closeStripePayment(stripe, {
    stripe_session_id: r.stripe_session_id?.startsWith(keep)
      ? null
      : r.stripe_session_id,
    stripe_subscription_id: r.stripe_subscription_id,
  });
}
