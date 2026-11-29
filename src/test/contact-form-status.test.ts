import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEdgeModule } from "./helpers/edge-handler";

/**
 * Contact form (owner, 28-29 Nov 2026): the route sends two emails (the
 * school's copy and the visitor's confirmation), records each outcome on the
 * row, and the admin "Mesaje" page reads and changes it, admin-only.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const sendSiteEmail = vi.fn();
const updates: Record<string, unknown>[] = [];

vi.mock("@/lib/siteEmail.server", () => ({
  sendSiteEmail: (...args: unknown[]) => sendSiteEmail(...args),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: true, error: null }),
    from: () => ({
      insert: () => ({
        select: () => ({
          single: async () => ({ data: { id: "msg-1" }, error: null }),
        }),
      }),
      update: (patch: Record<string, unknown>) => {
        updates.push(patch);
        return { eq: async () => ({ error: null }) };
      },
    }),
  },
}));

async function post() {
  const { Route } = await import("@/routes/api/public/contact");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handlers = (Route as any).options.server.handlers;
  return handlers.POST({
    request: new Request("https://example.test/api/public/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test Person",
        email: "visitor@example.test",
        phone: "",
        message: "Bună, vreau detalii despre grupe.",
        language: "en",
        gdpr: true,
      }),
    }),
  });
}

beforeEach(() => {
  sendSiteEmail.mockReset();
  updates.length = 0;
});

describe("the contact route", () => {
  it("sends both emails and records both as sent", async () => {
    sendSiteEmail.mockResolvedValue({ ok: true });
    const res = await post();
    expect(await res.json()).toEqual({ ok: true });
    expect(sendSiteEmail).toHaveBeenCalledTimes(2);
    expect(sendSiteEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        template: "admin-contact-message",
        replyTo: "visitor@example.test",
        idempotencyKey: "contact-admin-msg-1",
      }),
    );
    expect(sendSiteEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        template: "contact-confirmation",
        to: "visitor@example.test",
        idempotencyKey: "contact-confirm-msg-1",
        templateData: expect.objectContaining({ lang: "en" }),
      }),
    );
    expect(updates[0]).toEqual({
      notify_status: "pending",
      confirm_status: "pending",
    });
    expect(updates[1]).toMatchObject({
      notify_status: "sent",
      notify_error: null,
      confirm_status: "sent",
      confirm_error: null,
    });
  });

  it("keeps the message and answers ok when an email fails or throws", async () => {
    sendSiteEmail
      .mockResolvedValueOnce({ ok: false, reason: "x".repeat(900) })
      .mockRejectedValueOnce(new Error("network"));
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const final = updates[1] as Record<string, string | null>;
    expect(final["notify_status"]).toBe("failed");
    expect((final["notify_error"] ?? "").length).toBe(500);
    expect(final["confirm_status"]).toBe("failed");
  });

  it("records a suppressed recipient as suppressed, not failed", async () => {
    sendSiteEmail
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, reason: "recipient_suppressed" });
    await post();
    expect(updates[1]).toMatchObject({
      notify_status: "sent",
      confirm_status: "suppressed",
      confirm_error: null,
    });
  });
});

describe("the migration", () => {
  const sql = read(
    "supabase/migrations/20261129120000_contact_message_status.sql",
  );
  it("adds the six columns idempotently and nothing else", () => {
    for (const col of [
      "notify_status text",
      "notify_error text",
      "notified_at timestamptz",
      "confirm_status text",
      "confirm_error text",
      "confirmed_at timestamptz",
    ]) {
      expect(sql).toContain(`ADD COLUMN IF NOT EXISTS ${col}`);
    }
    expect(sql).toContain("'pending', 'sent', 'failed', 'suppressed'");
    expect(sql).toContain("char_length(notify_error) <= 500");
    expect(sql).toContain("char_length(confirm_error) <= 500");
    expect(sql).not.toMatch(
      /CREATE POLICY|DROP |ALTER TABLE public\.(?!contact_messages)/i,
    );
  });
});

describe("the admin actions", () => {
  const sendTemplateEmail = vi.fn();
  const audits: Record<string, unknown>[] = [];
  const ID = "11111111-1111-4111-8111-111111111111";

  function load() {
    return loadEdgeModule("supabase/functions/_shared/admin-contact.ts", {
      "./managed-email.ts": { sendTemplateEmail },
    }) as {
      CONTACT_ACTIONS: string[];
      handleAdminContactAction: (
        action: unknown,
        body: Record<string, unknown>,
        ctx: unknown,
      ) => Promise<Response | null>;
    };
  }

  function ctx(
    row: Record<string, unknown> | null = {
      id: ID,
      name: "T",
      email: "v@example.test",
      phone: null,
      message: "Salut tuturor",
      language: "ro",
    },
  ) {
    const patches: Record<string, unknown>[] = [];
    const supabase = {
      from: (table: string) => {
        if (table === "audit_logs")
          return {
            insert: async (r: Record<string, unknown>) => void audits.push(r),
          };
        const q = {
          select: () => q,
          order: () => q,
          limit: async () => ({ data: [], error: null }),
          is: async () => ({ count: 2, error: null }),
          update: (p: Record<string, unknown>) => {
            patches.push(p);
            return q;
          },
          eq: () => q,
          maybeSingle: async () => ({ data: row, error: null }),
        };
        return q;
      },
    };
    return {
      patches,
      context: {
        supabase,
        callerEmail: "admin@example.test",
        json: (b: unknown, status = 200) =>
          new Response(JSON.stringify(b), { status }),
      },
    };
  }

  beforeEach(() => {
    sendTemplateEmail.mockReset();
    audits.length = 0;
  });

  it("is wired behind the admin gate in admin-registrations", () => {
    const src = read("supabase/functions/admin-registrations/index.ts");
    const gate = src.indexOf("if (!isAdmin) {");
    const call = src.indexOf("handleAdminContactAction(action, body");
    expect(gate).toBeGreaterThan(0);
    expect(call).toBeGreaterThan(gate);
    expect(load().CONTACT_ACTIONS).toEqual([
      "list_contact_messages",
      "set_contact_handled",
      "resend_contact_notify",
    ]);
  });

  it("lists read-only and ignores other actions", async () => {
    const m = load();
    const { context, patches } = ctx();
    const res = await m.handleAdminContactAction(
      "list_contact_messages",
      {},
      context,
    );
    expect(await res!.json()).toEqual({ data: [], unhandled: 2 });
    expect(patches).toEqual([]);
    expect(await m.handleAdminContactAction("whoami", {}, context)).toBeNull();
  });

  it("sets and clears handled_at and audits without personal data", async () => {
    const m = load();
    const a = ctx();
    await m.handleAdminContactAction(
      "set_contact_handled",
      { id: ID, handled: true },
      a.context,
    );
    expect(typeof a.patches[0]?.["handled_at"]).toBe("string");
    const b = ctx();
    await m.handleAdminContactAction(
      "set_contact_handled",
      { id: ID, handled: false },
      b.context,
    );
    expect(b.patches[0]).toEqual({ handled_at: null });
    expect(audits).toHaveLength(2);
    expect(JSON.stringify(audits.map((a) => a["details"]))).not.toMatch(
      /example\.test|Salut/,
    );
    expect(audits[0]).toMatchObject({
      action: "contact_message_handled",
      actor: "admin@example.test",
    });
    const bad = await m.handleAdminContactAction(
      "set_contact_handled",
      { id: "x", handled: true },
      ctx().context,
    );
    expect((await bad!.json()).error).toBeTruthy();
  });

  it("resends the school's copy with the sender as Reply-To and records it", async () => {
    sendTemplateEmail.mockResolvedValue({ sent: true });
    const m = load();
    const { context, patches } = ctx();
    const res = await m.handleAdminContactAction(
      "resend_contact_notify",
      { id: ID },
      context,
    );
    expect((await res!.json()).success).toBe(true);
    expect(sendTemplateEmail).toHaveBeenCalledWith(
      "admin-contact-message",
      "",
      expect.objectContaining({ replyTo: "v@example.test" }),
    );
    expect(patches[0]).toMatchObject({
      notify_status: "sent",
      notify_error: null,
    });
    expect(audits[0]).toMatchObject({ action: "contact_message_resend" });
    expect(JSON.stringify(audits.map((a) => a["details"]))).not.toMatch(
      /example\.test/,
    );

    sendTemplateEmail.mockRejectedValue(new Error("down"));
    const f = ctx();
    const failed = await m.handleAdminContactAction(
      "resend_contact_notify",
      { id: ID },
      f.context,
    );
    expect((await failed!.json()).success).toBe(false);
    expect(f.patches[0]).toMatchObject({
      notify_status: "failed",
      notify_error: "down",
    });
  });
});

describe("the pages", () => {
  it("the contact page promises 48 hours, in both languages", () => {
    const src = read("src/pages/Contact.tsx");
    expect(src).toContain("Răspundem în cel mult 48 de ore.");
    expect(src).toContain("We reply within 48 hours at most.");
    expect(src).toContain(
      "Îți răspundem pe emailul lăsat, în cel mult 48 de ore.",
    );
    expect(src).toContain("within 48 hours at most.");
    expect(src).not.toMatch(/aceeași zi|same day|same working day/);
    expect(src).toContain('getRecaptchaToken("contact")');
    expect(src).toContain('"verify-recaptcha"');
  });

  it("the admin has a Mesaje tab with the unhandled badge", () => {
    const admin = read("src/pages/Admin.tsx");
    expect(admin).toContain('value: "messages"');
    expect(admin).toContain("badge: unhandledMessages");
    expect(admin).toContain('<TabsContent value="messages"');
    const c = read("src/components/admin/ContactMessagesAdmin.tsx");
    for (const s of [
      "Răspunde",
      "Rezolvat",
      "Redeschide",
      "Retrimite emailul",
      "Re: mesajul tău către Centrul de Arabă Libaneză",
      "Europe/Bucharest",
    ]) {
      expect(c).toContain(s);
    }
  });
});
