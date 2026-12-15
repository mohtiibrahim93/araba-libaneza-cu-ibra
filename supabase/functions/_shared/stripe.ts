// The one Stripe client for every edge function: one SDK version, one API
// version. Bumping either happens here, never per function.
import Stripe from "https://esm.sh/stripe@18.5.0";

export { Stripe };

/** The Stripe API version every function talks to. */
export const STRIPE_API_VERSION = "2025-08-27.basil";

/** A Stripe client on STRIPE_SECRET_KEY (or the key given). */
export function stripeClient(
  key: string = Deno.env.get("STRIPE_SECRET_KEY") || "",
): Stripe {
  return new Stripe(key, { apiVersion: STRIPE_API_VERSION });
}
