/**
 * Runner for the payment end-to-end scenarios (docs/E2E_PAYMENTS.md).
 *
 * Separate from the unit tests on purpose: the root vitest.config.ts only
 * includes src/**, so `npx vitest run` never starts these, and these need a
 * local Supabase stack, `stripe listen` and a Stripe test key.
 *
 *   npx vitest run --config e2e/vitest.config.ts
 */
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  root: path.resolve(__dirname, ".."),
  test: {
    environment: "node",
    include: ["e2e/scenarios/**/*.e2e.ts"],
    // One after another: they share one Stripe account and one webhook stream.
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 300_000,
    hookTimeout: 120_000,
    // A retry would hide a real failure and pay twice in Stripe.
    retry: 0,
    reporters: [path.resolve(__dirname, "reporter.ts")],
  },
});
