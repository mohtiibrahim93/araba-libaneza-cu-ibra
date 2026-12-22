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

/** Test clocks made by this run, deleted at the end (with their customers). */
const clocks: string[] = [];

/** A customer on its own test clock, so time can be moved and all of it deleted. */
export async function clockCustomer(
  email: string,
  name: string,
): Promise<{ customerId: string; clockId: string }> {
  const clock = await stripe("POST", "/test_helpers/test_clocks", {
    frozen_time: Math.floor(Date.now() / 1000),
    name: `e2e ${email}`.slice(0, 60),
  });
  clocks.push(clock["id"]);
  const customer = await stripe("POST", "/customers", {
    email,
    name,
    test_clock: clock["id"],
    metadata: { e2e: "1" },
  });
  return { customerId: customer["id"], clockId: clock["id"] };
}

/** Moves a test clock and waits until Stripe has caught up with it. */
export async function advanceClock(
  clockId: string,
  toUnix: number,
  timeoutMs = 180_000,
): Promise<void> {
  await stripe("POST", `/test_helpers/test_clocks/${clockId}/advance`, {
    frozen_time: toUnix,
  });
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const c = await stripe("GET", `/test_helpers/test_clocks/${clockId}`);
    if (c["status"] === "ready") return;
    if (c["status"] === "internal_failure")
      throw new Error(`test clock ${clockId} failed to advance`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(
    `test clock ${clockId} still advancing after ${timeoutMs} ms`,
  );
}

export async function deleteClocks(): Promise<void> {
  for (const id of clocks.splice(0))
    await stripe("DELETE", `/test_helpers/test_clocks/${id}`).catch(() => {});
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
