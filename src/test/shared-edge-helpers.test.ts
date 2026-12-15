import { readdirSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Audit F: rules that were copied into many edge functions now live once in
// supabase/functions/_shared/. These pin that no function grows its own copy
// again.
const FN_DIR = resolve(process.cwd(), "supabase/functions");
const functions = readdirSync(FN_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "_shared")
  .map((d) => d.name)
  .filter((d) => existsSync(resolve(FN_DIR, d, "index.ts")));
const src = (fn: string) =>
  readFileSync(resolve(FN_DIR, fn, "index.ts"), "utf8");
const shared = (f: string) =>
  readFileSync(resolve(FN_DIR, "_shared", f), "utf8");

describe("one Stripe client (_shared/stripe.ts)", () => {
  it("only the shared module imports the SDK and names the API version", () => {
    for (const fn of functions) {
      const s = src(fn);
      expect(s, fn).not.toMatch(/esm\.sh\/stripe@/);
      expect(s, fn).not.toMatch(/new Stripe\(/);
      expect(s, fn).not.toMatch(/apiVersion:/);
    }
    expect(shared("stripe.ts")).toMatch(/apiVersion: STRIPE_API_VERSION/);
  });
});
