/**
 * A small Stripe REST client for the scenarios (test mode only; the key is
 * checked in env.ts). Plain fetch, so the repository gains no dependency.
 */
import { createHmac } from "node:crypto";
import { e2eEnv } from "./env";

type Params = Record<string, unknown>;

/** Stripe's form encoding: a[b]=1, a[0]=x, nested to any depth. */
export function formEncode(params: Params, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (v !== null && typeof v === "object") {
      const entries = Array.isArray(v)
        ? Object.fromEntries(v.map((x, i) => [String(i), x]))
        : (v as Params);
      out.push(...formEncode(entries, key));
    } else {
      out.push(
        `${encodeURIComponent(key)}=${encodeURIComponent(v === null ? "" : String(v))}`,
      );
    }
  }
  return out;
}

export class StripeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(message);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type StripeObject = Record<string, any>;

export async function stripe(
  method: "GET" | "POST" | "DELETE",
  path: string,
  params: Params = {},
): Promise<StripeObject> {
  const { stripeKey } = e2eEnv();
  const query = formEncode(params).join("&");
  const url = `https://api.stripe.com/v1${path}${method === "GET" && query ? `?${query}` : ""}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${stripeKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": "2025-08-27.basil",
    },
    ...(method === "POST" ? { body: query } : {}),
  });
  const body = (await res.json().catch(() => ({}))) as StripeObject;
  if (!res.ok) {
    const err = body["error"] ?? {};
    throw new StripeError(
      `Stripe ${method} ${path} → ${res.status} ${err.code ?? ""} ${err.message ?? ""}`.trim(),
      res.status,
      err.code,
    );
  }
  return body;
}

/** The PaymentIntent id inside a client secret ("pi_…_secret_…"). */
export function intentIdFromSecret(secret: string): string {
  const m = /^(pi_[A-Za-z0-9]+)_secret_/.exec(secret);
  if (!m) throw new Error("not a PaymentIntent client secret");
  return m[1]!;
}

/**
 * Confirms a PaymentIntent with a Stripe test PaymentMethod, as Stripe.js does
 * after the card form. A decline is returned, not thrown.
 */
export async function confirmIntent(
  intentId: string,
  paymentMethod: string,
): Promise<{ ok: true; intent: StripeObject } | { ok: false; code: string }> {
  try {
    const intent = await stripe(
      "POST",
      `/payment_intents/${intentId}/confirm`,
      {
        payment_method: paymentMethod,
        return_url: "https://example.com/e2e-return",
      },
    );
    return { ok: true, intent };
  } catch (e) {
    if (e instanceof StripeError && e.status === 402)
      return { ok: false, code: e.code ?? "card_error" };
    throw e;
  }
}

/**
 * Addresses this run used. The payment functions find or create the Stripe
 * customer by email (customers.list), so the run cannot hand them a
 * customer of its own: Stripe leaves customers on a test clock out of that
 * list. At the end every customer with one of these addresses is deleted,
 * which cancels its subscriptions.
 */
const emails = new Set<string>();

export function rememberCustomerEmail(email: string): void {
  emails.add(email);
}

export async function deleteRunCustomers(): Promise<void> {
  for (const email of emails) {
    const list = await stripe("GET", "/customers", { email, limit: 10 }).catch(
      () => ({ data: [] }),
    );
    for (const c of (list["data"] ?? []) as StripeObject[])
      await stripe("DELETE", `/customers/${c["id"]}`).catch(() => {});
  }
  emails.clear();
}

/**
 * A Stripe-Signature header for a payload, exactly as Stripe signs webhook
 * deliveries (v1 = HMAC-SHA256 of "<t>.<payload>" with the endpoint secret).
 */
export function signatureHeader(
  payload: string,
  secret: string,
  timestamp = Math.floor(Date.now() / 1000),
): string {
  const v1 = createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
  return `t=${timestamp},v1=${v1}`;
}
