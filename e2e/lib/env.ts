/**
 * What the scenarios need from the environment, checked once.
 *
 * Two refusals protect the live site: the Supabase URL must be a local stack
 * (127.0.0.1 / localhost), and the Stripe key must be a TEST key. Neither key
 * is ever printed.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`E2E setup: ${name} is not set`);
  return value;
}

export function stripeTestKeyProblem(key: string | undefined): string | null {
  if (!key) return "STRIPE_TEST_SECRET_KEY is not set";
  if (!/^(sk|rk)_test_/.test(key))
    return "STRIPE_TEST_SECRET_KEY must be a Stripe TEST key (sk_test_… or rk_test_…); refusing to run";
  return null;
}

export function localUrlProblem(url: string | undefined): string | null {
  if (!url) return "E2E_SUPABASE_URL is not set";
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return "E2E_SUPABASE_URL is not a URL";
  }
  if (!["127.0.0.1", "localhost"].includes(host))
    return `E2E_SUPABASE_URL must point at the local stack (127.0.0.1), not ${host}; refusing to run`;
  return null;
}

export interface E2EEnv {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  stripeKey: string;
  webhookSecret: string;
  runId: string;
}

let cached: E2EEnv | null = null;

export function e2eEnv(): E2EEnv {
  if (cached) return cached;
  const stripeKey = process.env["STRIPE_TEST_SECRET_KEY"];
  const keyProblem = stripeTestKeyProblem(stripeKey);
  if (keyProblem) throw new Error(`E2E setup: ${keyProblem}`);
  const supabaseUrl = process.env["E2E_SUPABASE_URL"];
  const urlProblem = localUrlProblem(supabaseUrl);
  if (urlProblem) throw new Error(`E2E setup: ${urlProblem}`);
  cached = {
    supabaseUrl: supabaseUrl!.replace(/\/$/, ""),
    anonKey: required("E2E_SUPABASE_ANON_KEY"),
    serviceRoleKey: required("E2E_SUPABASE_SERVICE_ROLE_KEY"),
    stripeKey: stripeKey!,
    webhookSecret: required("STRIPE_WEBHOOK_SECRET"),
    runId:
      process.env["E2E_RUN_ID"] ||
      `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  };
  return cached;
}
