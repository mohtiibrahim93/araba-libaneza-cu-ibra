#!/usr/bin/env node
// Writes the env file the edge functions are served with in the e2e run
// (`supabase functions serve --env-file <file>`), and makes sure the Stripe
// TEST account has the product the group subscriptions are billed under.
//
//   node e2e/scripts/prepare-functions-env.mjs <output file>
//
// Reads STRIPE_TEST_SECRET_KEY and STRIPE_WEBHOOK_SECRET from the environment.
// Never prints either. The file holds ONLY the Stripe settings: no
// LOVABLE_API_KEY (so no email can be sent), no GOOGLE_CALENDAR_API_KEY (no
// calendar event), no ZOOM_MEETING_URL, no RECAPTCHA_SECRET_KEY. Each function
// was checked to skip that work, with a log line, when its key is missing.
import { writeFileSync } from "node:fs";

const out = process.argv[2];
if (!out) {
  console.error("usage: prepare-functions-env.mjs <output file>");
  process.exit(2);
}
const key = process.env.STRIPE_TEST_SECRET_KEY ?? "";
if (!/^(sk|rk)_test_/.test(key)) {
  console.error(
    key
      ? "STRIPE_TEST_SECRET_KEY is not a Stripe TEST key (it must start with sk_test_ or rk_test_). Refusing to run."
      : "STRIPE_TEST_SECRET_KEY is not set.",
  );
  process.exit(1);
}
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
if (!webhookSecret.startsWith("whsec_")) {
  console.error(
    "STRIPE_WEBHOOK_SECRET is missing (expected whsec_… from `stripe listen --print-secret`).",
  );
  process.exit(1);
}

// A fixed id, so every run reuses the same test product.
const PRODUCT_ID = "prod_e2e_group_course";
async function stripe(method, path, params) {
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const found = await stripe("GET", `/products/${PRODUCT_ID}`);
if (found.status === 404) {
  const made = await stripe("POST", "/products", {
    id: PRODUCT_ID,
    name: "E2E test – group course (CI only)",
    "metadata[e2e]": "1",
  });
  if (made.status !== 200) {
    console.error(
      `Could not create the test product: ${made.status} ${made.body?.error?.message ?? ""}`,
    );
    process.exit(1);
  }
  console.log(`Stripe test product ${PRODUCT_ID} created.`);
} else if (found.status === 200) {
  console.log(`Stripe test product ${PRODUCT_ID} found.`);
} else {
  console.error(
    `Stripe did not answer as expected (${found.status} ${found.body?.error?.message ?? ""}). Is the key valid?`,
  );
  process.exit(1);
}
if (found.body?.livemode === true) {
  console.error("Stripe answered in live mode. Refusing to run.");
  process.exit(1);
}

writeFileSync(
  out,
  [
    `STRIPE_SECRET_KEY=${key}`,
    `STRIPE_WEBHOOK_SECRET=${webhookSecret}`,
    // Only handed back to the page for Stripe.js; never used by the server.
    "STRIPE_PUBLISHABLE_KEY=pk_test_e2e_not_used",
    `STRIPE_GROUP_PRODUCT_ID=${PRODUCT_ID}`,
    "",
  ].join("\n"),
  { mode: 0o600 },
);
console.log(
  `Functions env written (Stripe test settings only; no email, calendar or Zoom keys).`,
);
