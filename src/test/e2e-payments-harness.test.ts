/**
 * The e2e payment harness (e2e/, docs/E2E_PAYMENTS.md) runs only in GitHub
 * Actions, against a local stack and Stripe test mode. Its safety rules are
 * checked here, in the normal unit run: it refuses a live Stripe key and a
 * non-local Supabase, the functions get no email / calendar keys, the CI
 * database keeps no scheduled job that would call the live site, and the
 * helpers it relies on (signature, slot, form encoding) do what they say.
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { localUrlProblem, stripeTestKeyProblem } from "../../e2e/lib/env";
import {
  formEncode,
  intentIdFromSecret,
  signatureHeader,
} from "../../e2e/lib/stripe";
import { bucharestToUtc, plusDays, trialSlot } from "../../e2e/lib/seed";

const root = path.resolve(__dirname, "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("e2e payments: refuses anything live", () => {
  it("takes only a Stripe TEST key", () => {
    expect(stripeTestKeyProblem("sk_test_abc")).toBeNull();
    expect(stripeTestKeyProblem("rk_test_abc")).toBeNull();
    expect(stripeTestKeyProblem("sk_live_abc")).toMatch(/TEST key/);
    expect(stripeTestKeyProblem("rk_live_abc")).toMatch(/TEST key/);
    expect(stripeTestKeyProblem(undefined)).toMatch(/not set/);
  });

  it("talks only to a local Supabase", () => {
    expect(localUrlProblem("http://127.0.0.1:54321")).toBeNull();
    expect(localUrlProblem("http://localhost:54321")).toBeNull();
    expect(localUrlProblem("https://pzouzxgswccyhxhpgfwb.supabase.co")).toMatch(
      /local stack/,
    );
  });

  it("the workflow stops on a missing or live key before doing anything", () => {
    const wf = read(".github/workflows/e2e-payments.yml");
    const check = wf.indexOf("Check the Stripe test key");
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(wf.indexOf("actions/checkout"));
    expect(wf).toMatch(/sk_test_\*\|rk_test_\*/);
    // Artifacts of a public repository are public: secrets are blanked.
    expect(wf).toMatch(/sed -i -E 's\/\(whsec\|sk_test\|rk_test/);
  });

  it("the functions get Stripe test settings only: no email, calendar, Zoom or reCAPTCHA key", () => {
    const script = read("e2e/scripts/prepare-functions-env.mjs");
    const written = script.slice(script.indexOf("writeFileSync("));
    for (const key of [
      "LOVABLE_API_KEY",
      "GOOGLE_CALENDAR_API_KEY",
      "ZOOM_MEETING_URL",
      "RECAPTCHA_SECRET_KEY",
      "LOVABLE_SEND_URL",
    ])
      expect(written).not.toContain(key);
    expect(written).toContain("STRIPE_SECRET_KEY=");
  });

  it("the CI database keeps no scheduled job (they POST to the live project)", () => {
    const after = read("e2e/db/after-replay.sql");
    expect(after).toMatch(/cron\.unschedule/);
    expect(read("e2e/db/replay.sh")).toContain("after-replay.sql");
  });
});

describe("e2e payments: helpers", () => {
  it("signs a webhook payload the way Stripe does", () => {
    const header = signatureHeader('{"id":"evt_1"}', "whsec_test", 1700000000);
    const expected = createHmac("sha256", "whsec_test")
      .update('1700000000.{"id":"evt_1"}')
      .digest("hex");
    expect(header).toBe(`t=1700000000,v1=${expected}`);
  });

  it("form-encodes nested params as Stripe expects", () => {
    expect(
      formEncode({
        a: 1,
        b: { c: "x y" },
        types: ["card"],
        skip: undefined,
      }),
    ).toEqual(["a=1", "b%5Bc%5D=x%20y", "types%5B0%5D=card"]);
  });

  it("reads the PaymentIntent from a client secret", () => {
    expect(intentIdFromSecret("pi_123abc_secret_xyz")).toBe("pi_123abc");
    expect(() => intentIdFromSecret("seti_1_secret_2")).toThrow();
  });

  it("converts Bucharest wall time in summer and in winter", () => {
    expect(bucharestToUtc("2026-07-15", 10, 0)).toBe(
      "2026-07-15T07:00:00.000Z",
    );
    expect(bucharestToUtc("2026-12-15", 10, 0)).toBe(
      "2026-12-15T08:00:00.000Z",
    );
  });

  it("picks a trial time on a weekday at 10:00, at least two days ahead", () => {
    // Friday 2026-12-18, noon: two days ahead is Sunday, so Monday the 21st.
    expect(trialSlot(new Date("2026-12-18T12:00:00Z"))).toBe(
      "2026-12-21T08:00:00.000Z",
    );
    // Tuesday: Thursday.
    expect(trialSlot(new Date("2026-12-22T12:00:00Z"))).toBe(
      "2026-12-24T08:00:00.000Z",
    );
    expect(plusDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
