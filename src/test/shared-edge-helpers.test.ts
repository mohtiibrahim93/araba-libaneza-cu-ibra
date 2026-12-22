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

import { loadEdgeModule } from "./helpers/edge-handler";

function authModule(env: Record<string, string> = {}) {
  return loadEdgeModule(
    "supabase/functions/_shared/auth.ts",
    {},
    { env: { get: (k: string) => env[k] } },
  ) as any;
}
const req = (headers: Record<string, string>) =>
  new Request("https://x.test", { method: "POST", headers });

describe("_shared/auth.ts", () => {
  it("compares secrets in full", () => {
    const a = authModule();
    expect(a.sameSecret("abc", "abc")).toBe(true);
    expect(a.sameSecret("abc", "abd")).toBe(false);
    expect(a.sameSecret("abc", "abcd")).toBe(false);
  });

  it("service-role bearer: matches only the configured key, fail-closed", () => {
    expect(
      authModule({ SUPABASE_SERVICE_ROLE_KEY: "srk" }).isServiceRoleCall(
        req({ Authorization: "Bearer srk" }),
      ),
    ).toBe(true);
    expect(
      authModule({ SUPABASE_SERVICE_ROLE_KEY: "srk" }).isServiceRoleCall(
        req({ Authorization: "Bearer nope" }),
      ),
    ).toBe(false);
    expect(
      authModule({}).isServiceRoleCall(req({ Authorization: "Bearer " })),
    ).toBe(false);
  });

  it("cron secret: default CRON_SECRET, any of a list, never an unset one", () => {
    const a = authModule({ CRON_SECRET: "c1" });
    expect(a.hasCronSecret(req({ "x-cron-secret": "c1" }))).toBe(true);
    expect(a.hasCronSecret(req({ "x-cron-secret": "c2" }))).toBe(false);
    expect(a.hasCronSecret(req({}))).toBe(false);
    expect(
      a.hasCronSecret(req({ "x-cron-secret": "b" }), [undefined, "b"]),
    ).toBe(true);
    expect(authModule({}).hasCronSecret(req({ "x-cron-secret": "" }))).toBe(
      false,
    );
  });

  it("admin: only a confirmed, non-anonymous address in ADMIN_EMAILS", async () => {
    const a = authModule({ ADMIN_EMAILS: "Boss@Example.test, other@x.test" });
    const client = (user: unknown) => ({
      auth: { getUser: async () => ({ data: { user } }) },
    });
    const r = req({ Authorization: "Bearer t" });
    const confirmed = {
      email: "boss@example.test",
      email_confirmed_at: "2026-01-01",
    };
    expect(
      a.isAdminEmail(await a.confirmedCallerEmail(client(confirmed), r)),
    ).toBe(true);
    expect(
      await a.confirmedCallerEmail(
        client({ ...confirmed, email_confirmed_at: null }),
        r,
      ),
    ).toBeUndefined();
    expect(
      await a.confirmedCallerEmail(
        client({ ...confirmed, is_anonymous: true }),
        r,
      ),
    ).toBeUndefined();
    expect(
      await a.confirmedCallerEmail(client(confirmed), req({})),
    ).toBeUndefined();
    expect(a.isAdminEmail("someone@else.test")).toBe(false);
  });
});

describe("shared admin, cron and format rules are not copied", () => {
  it("backlink-snapshot uses the admin rule of admin-registrations", () => {
    for (const fn of ["backlink-snapshot", "admin-registrations"]) {
      expect(src(fn), fn).toContain("confirmedCallerEmail(supabase, req)");
      expect(src(fn), fn).not.toMatch(/auth\.getUser\(token\)/);
    }
  });

  it("no function compares x-cron-secret or the service key itself", () => {
    for (const fn of functions) {
      const s = src(fn);
      expect(s, fn).not.toMatch(/get\("x-cron-secret"\)\s*[!=]==/);
      expect(s, fn).not.toMatch(
        /bearer === serviceRoleKey|bearer === serviceKey/,
      );
      expect(s, fn).not.toMatch(/function sameSecret/);
    }
  });

  it("UUID, email and admin-inbox literals live once in _shared", () => {
    const uuid = "[0-9a-f]{8}-[0-9a-f]{4}";
    for (const fn of functions) {
      const s = src(fn);
      expect(s, fn).not.toContain(uuid);
      expect(s, fn).not.toMatch(/\[\^(\\s@|@\\s)\]\+@/);
      expect(s, fn).not.toMatch(/const ADMIN_RECIPIENT =/);
    }
    expect(shared("admin-contact.ts")).not.toContain(uuid);
    expect(shared("group-holds.ts")).not.toMatch(/const ADMIN_RECIPIENT =/);
    expect(shared("booking-emails.ts")).not.toMatch(/const ADMIN_RECIPIENT =/);
  });
});

describe("supabase/config.toml (audit F5)", () => {
  const toml = readFileSync(
    resolve(process.cwd(), "supabase/config.toml"),
    "utf8",
  );
  it("every function has an explicit entry", () => {
    for (const fn of functions) {
      expect(toml, fn).toContain(`[functions.${fn}]`);
    }
  });
  it("the public / cron ones are verify_jwt = false, with the reason", () => {
    for (const fn of [
      "backlink-snapshot",
      "create-checkout",
      "get-payment-status",
      "mcp",
      "registration-submit",
    ]) {
      expect(toml, fn).toMatch(
        new RegExp(
          `\\[functions\\.${fn}\\]\\n(\\s*#.*\\n)+\\s*verify_jwt = false`,
        ),
      );
    }
  });
});

describe("one supabase-js version (audit F6)", () => {
  // One specifier, in one file: _shared/supabase-client.ts. npm: since
  // 22 Dec 2026 (esm.sh's build of 2.57.2 stopped booting in the edge
  // runtime); every function imports createClient from that file.
  it("only _shared/supabase-client.ts imports the package, pinned @2.57.2", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = resolve(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name)) files.push(p);
      }
    };
    walk(FN_DIR);
    const shared = resolve(FN_DIR, "_shared/supabase-client.ts");
    const importers: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      const specifiers = [
        ...text.matchAll(/from\s+"([^"]*supabase-js[^"]*)"/g),
      ].map((m) => m[1]);
      if (f === shared) {
        expect(new Set(specifiers)).toEqual(
          new Set(["npm:@supabase/supabase-js@2.57.2"]),
        );
        continue;
      }
      expect(specifiers, f).toEqual([]);
      if (/supabase-client\.ts"/.test(text)) importers.push(f);
    }
    // Every function that reaches the database goes through the one import.
    expect(importers.length).toBeGreaterThanOrEqual(25);
  });
});

describe("no raw error text to the caller (audit F7)", () => {
  it("stripe-webhook signature and backlink-snapshot answer generically", () => {
    const hook = src("stripe-webhook");
    const sig = hook.slice(
      hook.indexOf("Webhook signature verification failed"),
    );
    expect(sig.slice(0, 300)).toContain('{ error: "Invalid signature" }');
    expect(src("backlink-snapshot")).not.toContain("details: message");
  });
});
