import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { render } from "@react-email/components";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import ts from "typescript";
import { loadEdgeHandler } from "./helpers/edge-handler";

/**
 * site-email (owner, 28-29 Nov 2026): the TanStack routes send the contact
 * form and "Rezervările mele" emails through one edge function, so they land in
 * email_send_log. Only the shared SITE_EMAIL_SECRET (header
 * x-site-email-secret) or the service-role key as Bearer opens it, and only
 * three templates. The secret exists because the project's new-style keys
 * (sb_secret_...) are not sent as Bearer: the server client drops that header.
 */
const KEY = "synthetic-service-role-key";
const SECRET = "synthetic-site-email-secret";
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function setup(
  env: Record<string, string> = {
    SUPABASE_SERVICE_ROLE_KEY: KEY,
    SITE_EMAIL_SECRET: SECRET,
  },
) {
  const sendTemplateEmail = vi.fn(async () => ({ sent: true }) as unknown);
  const handler = loadEdgeHandler(
    "supabase/functions/site-email/index.ts",
    { "../_shared/managed-email.ts": { sendTemplateEmail } },
    env,
  );
  return { handler, sendTemplateEmail };
}

const request = (
  body: unknown,
  headers: Record<string, string> = { "x-site-email-secret": SECRET },
) =>
  new Request("https://example.test/site-email", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

/** The real Deno template, with the installed npm equivalents. */
function loadConfirmation() {
  const require = createRequire(import.meta.url);
  const compiled = ts.transpileModule(
    read(
      "supabase/functions/_shared/transactional-email-templates/contact-confirmation.tsx",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  const module = { exports: {} as Record<string, unknown> };
  new Function("require", "module", "exports", compiled)(
    (name: string) => {
      if (name === "npm:react@19.3.1") return require("react");
      if (name === "npm:@react-email/components@1.0.12")
        return require("@react-email/components");
      throw new Error(`Unexpected edge-template import: ${name}`);
    },
    module,
    module.exports,
  );
  return (module.exports["template"] as { component: React.ComponentType<any> })
    .component;
}

const valid = {
  template: "admin-contact-message",
  to: "",
  templateData: { name: "Test", message: "Salut" },
  idempotencyKey: "contact-admin-1",
  replyTo: "visitor@example.test",
};

describe("site-email authentication", () => {
  it("opens for the shared secret, with no Bearer token at all", async () => {
    const { handler, sendTemplateEmail } = setup();
    const res = await handler(
      request(valid, { "x-site-email-secret": SECRET }),
    );
    expect(res.status).toBe(200);
    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
  });

  it("still opens for the service-role key as Bearer, secret or not", async () => {
    for (const env of [
      { SUPABASE_SERVICE_ROLE_KEY: KEY, SITE_EMAIL_SECRET: SECRET },
      { SUPABASE_SERVICE_ROLE_KEY: KEY },
    ]) {
      const { handler, sendTemplateEmail } = setup(env);
      const res = await handler(
        request(valid, { Authorization: `Bearer ${KEY}` }),
      );
      expect(res.status).toBe(200);
      expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
    }
  });

  it("refuses a call with no credential, a wrong one or a non-Bearer header", async () => {
    const { handler, sendTemplateEmail } = setup();
    for (const headers of [
      {},
      { Authorization: "Bearer wrong" },
      { Authorization: KEY },
      { Authorization: "Bearer " },
      { "x-site-email-secret": "wrong" },
      { "x-site-email-secret": `${SECRET}x` },
      { "x-site-email-secret": "" },
      // The secret is not a Bearer token, and the key is not the secret.
      { Authorization: `Bearer ${SECRET}` },
      { "x-site-email-secret": KEY },
    ]) {
      const res = await handler(request(valid, headers));
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    }
    expect(sendTemplateEmail).not.toHaveBeenCalled();
  });

  it("refuses everything when neither credential is configured", async () => {
    const { handler, sendTemplateEmail } = setup({});
    for (const headers of [
      { Authorization: "Bearer " },
      { "x-site-email-secret": "" },
      { "x-site-email-secret": SECRET, Authorization: `Bearer ${KEY}` },
    ]) {
      expect((await handler(request(valid, headers))).status).toBe(401);
    }
    expect(sendTemplateEmail).not.toHaveBeenCalled();
  });

  it("compares in constant time with the same helper for both", () => {
    const src = read("supabase/functions/site-email/index.ts");
    expect(src).toContain("sameSecret(sentSecret, siteSecret)");
    expect(src).toContain("const byServiceKey = isServiceRoleCall(req);");
    expect(read("supabase/functions/_shared/auth.ts")).toContain(
      "sameSecret(bearer, secret)",
    );
    expect(src).not.toMatch(/sentSecret\s*===|===\s*siteSecret/);
  });
});

describe("sendSiteEmail (the site server's side)", () => {
  const invoke = vi.fn();
  let saved: string | undefined;

  beforeEach(() => {
    vi.resetModules();
    vi.doMock("@/integrations/supabase/client.server", () => ({
      supabaseAdmin: { functions: { invoke } },
    }));
    invoke.mockReset();
    saved = process.env["SITE_EMAIL_SECRET"];
  });
  afterEach(() => {
    vi.doUnmock("@/integrations/supabase/client.server");
    if (saved === undefined) delete process.env["SITE_EMAIL_SECRET"];
    else process.env["SITE_EMAIL_SECRET"] = saved;
  });

  const refusal = () => ({
    data: null,
    error: {
      context: new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
      }),
    },
  });

  it("sends the secret in the x-site-email-secret header", async () => {
    process.env["SITE_EMAIL_SECRET"] = SECRET;
    invoke.mockResolvedValue({ data: { sent: true }, error: null });
    const { sendSiteEmail } = await import("@/lib/siteEmail.server");
    expect(await sendSiteEmail(valid as never)).toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledWith("site-email", {
      body: valid,
      headers: { "x-site-email-secret": SECRET },
    });
  });

  it("still calls without the secret, and a refusal then says it is missing", async () => {
    delete process.env["SITE_EMAIL_SECRET"];
    invoke.mockResolvedValue(refusal());
    const { sendSiteEmail } = await import("@/lib/siteEmail.server");
    expect(await sendSiteEmail(valid as never)).toEqual({
      ok: false,
      reason: "unauthorized (SITE_EMAIL_SECRET not set on the site server)",
    });
    expect(invoke).toHaveBeenCalledWith("site-email", { body: valid });
  });

  it("keeps the plain reason when the secret is set but refused", async () => {
    process.env["SITE_EMAIL_SECRET"] = "a-stale-secret";
    invoke.mockResolvedValue(refusal());
    const { sendSiteEmail } = await import("@/lib/siteEmail.server");
    expect(await sendSiteEmail(valid as never)).toEqual({
      ok: false,
      reason: "unauthorized",
    });
  });
});

describe("site-email template whitelist", () => {
  it("sends the three site templates, with the per-call replyTo", async () => {
    const { handler, sendTemplateEmail } = setup();
    for (const template of [
      "admin-contact-message",
      "contact-confirmation",
      "bookings-access",
    ]) {
      const res = await handler(request({ ...valid, template }));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ sent: true });
    }
    expect(sendTemplateEmail).toHaveBeenCalledTimes(3);
    expect(sendTemplateEmail).toHaveBeenCalledWith(
      "admin-contact-message",
      "",
      expect.objectContaining({
        idempotencyKey: "contact-admin-1",
        replyTo: "visitor@example.test",
      }),
    );
  });

  it("refuses any other template, even a registered one", async () => {
    const { handler, sendTemplateEmail } = setup();
    for (const template of [
      "booking-confirmation",
      "gdpr-erasure-request",
      "../x",
      "",
    ]) {
      const res = await handler(request({ ...valid, template }));
      expect(res.status).toBe(400);
    }
    expect(sendTemplateEmail).not.toHaveBeenCalled();
  });

  it("reports a suppressed recipient and a failure without throwing", async () => {
    const { handler, sendTemplateEmail } = setup();
    sendTemplateEmail.mockResolvedValueOnce({
      sent: false,
      reason: "recipient_suppressed",
    });
    expect(await (await handler(request(valid))).json()).toEqual({
      sent: false,
      reason: "recipient_suppressed",
    });
    sendTemplateEmail.mockRejectedValueOnce(new Error("boom"));
    const res = await handler(request(valid));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain("send failed");
  });

  it("rejects a malformed body", async () => {
    const { handler } = setup();
    expect(
      (await handler(request({ ...valid, idempotencyKey: "" }))).status,
    ).toBe(400);
    expect(
      (await handler(request({ ...valid, templateData: "x" }))).status,
    ).toBe(400);
  });
});

describe("site-email wiring", () => {
  it("is declared with verify_jwt = false and a comment", () => {
    const toml = read("supabase/config.toml");
    expect(toml).toMatch(
      /\[functions\.site-email\]\s*\n\s*#[^\n]*\n(\s*#[^\n]*\n)*\s*verify_jwt = false/,
    );
  });

  it("registers the three templates and keeps replyTo per call", () => {
    const registry = read(
      "supabase/functions/_shared/transactional-email-templates/registry.ts",
    );
    for (const name of [
      "admin-contact-message",
      "contact-confirmation",
      "bookings-access",
    ]) {
      expect(registry).toContain(`"${name}":`);
    }
    const managed = read("supabase/functions/_shared/managed-email.ts");
    expect(managed).toContain(
      "...(options.replyTo ? { reply_to: options.replyTo } : {})",
    );
  });

  it("the confirmation quotes nothing the visitor typed", async () => {
    const Email = loadConfirmation();
    for (const lang of ["ro", "en"] as const) {
      // Even if a caller still passed them, the name and message stay out.
      const html = await render(
        React.createElement(Email, {
          lang,
          name: "Injected Name",
          message: "Click https://evil.example.test now",
        }),
      );
      expect(html).not.toContain("Injected Name");
      expect(html).not.toContain("evil.example.test");
      expect(html).toContain(
        lang === "ro"
          ? "Am primit mesajul tău și îți răspundem în cel mult 48 de ore."
          : "We received your message and will reply within 48 hours at most.",
      );
    }
    const t = read(
      "supabase/functions/_shared/transactional-email-templates/contact-confirmation.tsx",
    );
    expect(t).toMatch(/interface Props \{\s*lang\?: "ro" \| "en";\s*\}/);
    expect(t).not.toContain("quoteBox");
    const route = read("src/routes/api/public/contact.ts");
    expect(route).toContain("templateData: { lang: language }");
    expect(t).toContain('previewData: { lang: "ro" }');
  });

  it("the confirmation promises 48 hours and names the school's channels", () => {
    const t = read(
      "supabase/functions/_shared/transactional-email-templates/contact-confirmation.tsx",
    );
    expect(t).toContain(
      "Am primit mesajul tău și îți răspundem în cel mult 48 de ore.",
    );
    expect(t).toContain(
      "We received your message and will reply within 48 hours at most.",
    );
    expect(t).toContain("marhaba@centruldearabalibaneza.com");
    expect(t).toContain("https://wa.me/40763124514");
    expect(t).toContain("+40 763 124 514");
  });

  it("the admin copy has a fixed recipient; the TanStack routes use the helper", () => {
    const t = read(
      "supabase/functions/_shared/transactional-email-templates/admin-contact-message.tsx",
    );
    expect(t).toContain('to: "marhaba@centruldearabalibaneza.com"');
    for (const f of [
      "src/routes/api/public/contact.ts",
      "src/routes/api/public/bookings-access.ts",
    ]) {
      const src = read(f);
      expect(src).toContain("siteEmail.server");
      expect(src).not.toContain("email-templates/send-email");
    }
  });
});
