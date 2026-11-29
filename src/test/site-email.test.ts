import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEdgeHandler } from "./helpers/edge-handler";

/**
 * site-email (owner, 28-29 Nov 2026): the TanStack routes send the contact
 * form and "Rezervările mele" emails through one edge function, so they land in
 * email_send_log. Only the service-role key opens it, and only three templates.
 */
const KEY = "synthetic-service-role-key";
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function setup() {
  const sendTemplateEmail = vi.fn(async () => ({ sent: true }) as unknown);
  const handler = loadEdgeHandler(
    "supabase/functions/site-email/index.ts",
    { "../_shared/managed-email.ts": { sendTemplateEmail } },
    { SUPABASE_SERVICE_ROLE_KEY: KEY },
  );
  return { handler, sendTemplateEmail };
}

const request = (
  body: unknown,
  headers: Record<string, string> = { Authorization: `Bearer ${KEY}` },
) =>
  new Request("https://example.test/site-email", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const valid = {
  template: "admin-contact-message",
  to: "",
  templateData: { name: "Test", message: "Salut" },
  idempotencyKey: "contact-admin-1",
  replyTo: "visitor@example.test",
};

describe("site-email authentication", () => {
  it("refuses a call with no key, a wrong key or a non-Bearer header", async () => {
    const { handler, sendTemplateEmail } = setup();
    for (const headers of [
      {},
      { Authorization: "Bearer wrong" },
      { Authorization: KEY },
      { Authorization: "Bearer " },
    ]) {
      expect((await handler(request(valid, headers))).status).toBe(401);
    }
    expect(sendTemplateEmail).not.toHaveBeenCalled();
  });

  it("refuses everything when the service-role key is not configured", async () => {
    const sendTemplateEmail = vi.fn();
    const handler = loadEdgeHandler(
      "supabase/functions/site-email/index.ts",
      { "../_shared/managed-email.ts": { sendTemplateEmail } },
      {},
    );
    const res = await handler(request(valid, { Authorization: "Bearer " }));
    expect(res.status).toBe(401);
    expect(sendTemplateEmail).not.toHaveBeenCalled();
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
