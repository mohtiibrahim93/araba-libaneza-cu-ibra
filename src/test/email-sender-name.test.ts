import { describe, expect, it, vi } from "vitest";
import * as React from "react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadEdgeModule } from "./helpers/edge-handler";

/**
 * The sender name (owner, 30 Nov 2026): every email the site sends shows
 * "Centrul de Arabă Libaneză". The QA emails of 28 Nov showed the project slug,
 * "araba-libaneza-cu-ibra". Only the name changes: the sending address and the
 * verified sender domain stay exactly as they were.
 */
const NAME = "Centrul de Arabă Libaneză";
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function sendWith(settings: Record<string, string> | null) {
  const sent: Array<{ from?: string; sender_domain?: string }> = [];
  const db = {
    from: (table: string) => {
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data: table === "email_confirmation_settings" ? settings : null,
          error: null,
        }),
        insert: async () => ({ error: null }),
      };
      return q;
    },
  };
  const mod = loadEdgeModule(
    "supabase/functions/_shared/managed-email.ts",
    {
      "npm:react@19.3.1": React,
      "npm:@react-email/components@1.0.12": {
        render: async () => "<p>synthetic</p>",
      },
      "npm:@lovable.dev/email-js": {
        EmailAPIError: class extends Error {},
        sendLovableEmail: vi.fn(async (request: { from?: string }) => {
          sent.push(request);
        }),
      },
      "npm:@supabase/supabase-js@2": { createClient: () => db },
      "./transactional-email-templates/registry.ts": {
        TEMPLATES: {
          "booking-confirmation": { component: () => null, subject: "S" },
          "group-registration-confirmation": {
            component: () => null,
            subject: "S",
          },
        },
      },
    },
    {
      env: {
        get: (k: string) =>
          ({
            LOVABLE_API_KEY: "synthetic-key",
            SUPABASE_URL: "https://example.test",
            SUPABASE_SERVICE_ROLE_KEY: "synthetic",
          })[k],
      },
    },
  ) as {
    sendTemplateEmail: (
      t: string,
      to: string,
      o?: Record<string, unknown>,
    ) => Promise<unknown>;
  };
  return { send: mod.sendTemplateEmail, sent };
}

describe("the managed email sender (every edge-function email)", () => {
  it("shows the school's name, from the same address and domain", async () => {
    const { send, sent } = sendWith(null);
    await send("booking-confirmation", "student@example.test");
    expect(sent[0]?.from).toBe(`${NAME} <noreply@centruldearabalibaneza.com>`);
    expect(sent[0]?.sender_domain).toBe("notify.centruldearabalibaneza.com");
  });

  it("still lets the admin setting name the registration confirmations", async () => {
    const { send, sent } = sendWith({
      sender_name: NAME,
      sender_email: "noreply@centruldearabalibaneza.com",
    });
    await send("group-registration-confirmation", "student@example.test");
    expect(sent[0]?.from).toBe(`${NAME} <noreply@centruldearabalibaneza.com>`);
  });
});

describe("no sender anywhere uses the project slug", () => {
  // Every place that builds a From header: `from: \`${X} <noreply@...>\``.
  const roots = ["supabase/functions", "src/lib", "src/routes"];
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(resolve(process.cwd(), dir))) {
      const p = join(dir, f);
      if (statSync(resolve(process.cwd(), p)).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f)) files.push(p);
    }
  };
  roots.forEach(walk);
  const senders = files
    .map((f) => ({ f, src: read(f) }))
    .filter(({ src }) => /\$\{(\w+)\} <noreply@/.test(src));

  it("finds the four senders", () => {
    expect(senders.map((s) => s.f).sort()).toEqual(
      [
        "src/lib/email-templates/send-email.ts",
        "src/routes/lovable/email/auth/webhook.ts",
        "supabase/functions/_shared/managed-email.ts",
        "supabase/functions/auth-email-hook/index.ts",
      ].sort(),
    );
  });

  it.each(["send-email", "webhook", "managed-email", "auth-email-hook"])(
    "%s names the sender Centrul de Arabă Libaneză",
    (which) => {
      const { src } = senders.find((s) => s.f.includes(which))!;
      const variable = src.match(/\$\{(\w+)\} <noreply@/)![1];
      const value = src.match(new RegExp(`const ${variable} = "([^"]+)"`));
      expect(value?.[1]).toBe(NAME);
    },
  );

  it("keeps each sender's address and domain", () => {
    const domains = Object.fromEntries(
      senders.map(({ f, src }) => [
        f,
        src.match(/const FROM_DOMAIN = "([^"]+)"/)?.[1],
      ]),
    );
    expect(domains).toEqual({
      "src/lib/email-templates/send-email.ts":
        "notify.centruldearabalibaneza.com",
      "src/routes/lovable/email/auth/webhook.ts":
        "notify.centruldearabalibaneza.com",
      "supabase/functions/_shared/managed-email.ts":
        "centruldearabalibaneza.com",
      "supabase/functions/auth-email-hook/index.ts":
        "notify.centruldearabalibaneza.com",
    });
  });
});

describe("the admin's sender setting", () => {
  const sql = read(
    "supabase/migrations/20261130101500_sender_name_centrul_de_araba_libaneza.sql",
  );

  it("replaces only the untouched default name, not the address", () => {
    expect(sql).toContain(`set sender_name = '${NAME}'`);
    expect(sql).toContain("and sender_name = 'Arabă Libaneză cu Ibra'");
    expect(sql).toContain(`alter column sender_name set default '${NAME}'`);
    expect(sql).not.toMatch(/sender_email\s*=/);
  });

  it("shows the same name before the setting has loaded", () => {
    expect(read("src/pages/Admin.tsx")).toContain(`sender_name: "${NAME}"`);
    expect(read("supabase/functions/admin-registrations/index.ts")).toContain(
      `sender_name: "${NAME}"`,
    );
  });
});
