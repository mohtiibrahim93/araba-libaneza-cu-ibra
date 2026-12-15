import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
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
      insert: (row: Record<string, unknown>) => {
        inserts.push(row);
        return {
          select: () => ({
            single: async () => ({ data: { id: "msg-1" }, error: null }),
          }),
        };
      },
      update: (patch: Record<string, unknown>) => {
        updates.push(patch);
        return { eq: async () => ({ error: null }) };
      },
    }),
  },
}));

const inserts: Record<string, unknown>[] = [];
const siteverify = vi.fn();

async function post(
  extra: Record<string, unknown> = { recaptchaToken: "tok" },
) {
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
        ...extra,
      }),
    }),
  });
}

beforeEach(() => {
  sendSiteEmail.mockReset();
  updates.length = 0;
  inserts.length = 0;
  siteverify.mockReset();
  siteverify.mockResolvedValue({ success: true, score: 0.9 });
  vi.stubEnv("RECAPTCHA_SECRET_KEY", "secret");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("recaptcha/api/siteverify"))
        return new Response(JSON.stringify(await siteverify()));
      throw new Error(`unexpected fetch ${url}`);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the contact route's bot check runs on the server (audit D4)", () => {
  it("refuses a message without a reCAPTCHA token and stores nothing", async () => {
    const res = await post({});
    expect(res.status).toBe(403);
    expect(inserts).toEqual([]);
    expect(sendSiteEmail).not.toHaveBeenCalled();
  });

  it("refuses a token Google rejects or scores low", async () => {
    siteverify.mockResolvedValue({ success: true, score: 0.1 });
    expect((await post()).status).toBe(403);
    siteverify.mockResolvedValue({ success: false });
    expect((await post()).status).toBe(403);
    expect(inserts).toEqual([]);
  });

  it("answers 503 when the secret is not configured", async () => {
    vi.stubEnv("RECAPTCHA_SECRET_KEY", "");
    expect((await post()).status).toBe(503);
    expect(inserts).toEqual([]);
  });

  it("the page sends its token to the route and maps each refusal", () => {
    const src = read("src/pages/Contact.tsx");
    expect(src).toContain("recaptchaToken ? { recaptchaToken }");
    expect(src).not.toContain('"verify-recaptcha"');
    expect(src).toContain("response.status === 429");
    expect(src).toContain("c.errTooMany");
    expect(src).toContain("c.errUnavailable");
    expect(src.match(/errTooMany:/g)?.length).toBe(2);
    expect(src.match(/errUnavailable:/g)?.length).toBe(2);
  });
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
      }),
    );
    // Only the language: the confirmation goes to whatever address was typed,
    // so nothing else the visitor wrote may ride along.
    const confirmCall = sendSiteEmail.mock.calls.find(
      ([input]) => input.template === "contact-confirmation",
    );
    expect(confirmCall?.[0].templateData).toEqual({ lang: "en" });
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
      /CREATE POLICY|ALTER TABLE public\.(?!contact_messages)/i,
    );
  });

  it("closes the unused anonymous INSERT path, and only that", () => {
    // The policy and grant it removes, as the first migration made them.
    const first = read(
      "supabase/migrations/20260923151152_052e14ae-0f80-4107-af03-4e97c46e524c.sql",
    );
    expect(first).toContain(
      'CREATE POLICY "Anyone can send a contact message"',
    );
    expect(first).toContain(
      "GRANT INSERT ON public.contact_messages TO anon, authenticated;",
    );
    expect(sql).toContain(
      'DROP POLICY IF EXISTS "Anyone can send a contact message" ON public.contact_messages;',
    );
    expect(sql).toContain(
      "REVOKE INSERT ON public.contact_messages FROM anon, authenticated;",
    );
    // Two drops: that policy, and the per-IP trigger (below).
    expect(sql.match(/DROP /g)).toHaveLength(2);
    expect(sql.match(/REVOKE /g)).toHaveLength(1);
    expect(sql).not.toMatch(/REVOKE[^;]*service_role/i);
  });

  it("drops the per-IP trigger that would cap the whole site once only the server inserts", () => {
    // The trigger keyed its limit on x-forwarded-for; with every insert coming
    // from the site server that is one address, so 5 an hour for everyone.
    expect(sql).toContain(
      "DROP TRIGGER IF EXISTS trg_contact_message_rate_limit ON public.contact_messages;",
    );
    // The route still limits each visitor before inserting.
    const route = read("src/routes/api/public/contact.ts");
    expect(route).toContain("rateLimitClosed(");
    expect(route).toContain("contact_form_ip:");
    expect(route).toContain("contact_form_email:");
  });

  it("nothing but the server route writes to contact_messages", () => {
    const route = read("src/routes/api/public/contact.ts");
    expect(route).toContain(
      'await import("@/integrations/supabase/client.server")',
    );
    expect(read("src/pages/Contact.tsx")).toContain(
      'fetch("/api/public/contact"',
    );
    const writers = readdirSync(resolve(process.cwd(), "src"), {
      recursive: true,
    })
      .map(String)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.startsWith("test"))
      .filter((f) =>
        /from\(\s*["']contact_messages["']\s*\)/.test(read(`src/${f}`)),
      );
    expect(writers).toEqual([join("routes", "api", "public", "contact.ts")]);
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

describe("resending a message that never got its email", () => {
  const { canResendNotify, RESEND_AFTER_MS } = loadEdgeModule(
    "supabase/functions/_shared/contact-resend.ts",
    {},
  ) as {
    canResendNotify: (
      s: string | null,
      createdAt: string | null,
      now?: Date,
    ) => boolean;
    RESEND_AFTER_MS: number;
  };
  const now = new Date("2026-11-30T12:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

  it("offers it for failed, and for stuck pending or no status after 5 minutes", () => {
    expect(RESEND_AFTER_MS).toBe(5 * 60 * 1000);
    expect(canResendNotify("failed", ago(1000), now)).toBe(true);
    for (const status of ["pending", null]) {
      expect(canResendNotify(status, ago(6 * 60 * 1000), now)).toBe(true);
      expect(canResendNotify(status, ago(60 * 1000), now)).toBe(false);
    }
    for (const status of ["sent", "suppressed"]) {
      expect(canResendNotify(status, ago(86_400_000), now)).toBe(false);
    }
  });

  const sendTemplateEmail = vi.fn();
  const audits: Record<string, unknown>[] = [];
  const ID = "22222222-2222-4222-8222-222222222222";
  function run(row: Record<string, unknown>) {
    const patches: Record<string, unknown>[] = [];
    const q = {
      select: () => q,
      eq: () => q,
      update: (p: Record<string, unknown>) => {
        patches.push(p);
        return q;
      },
      maybeSingle: async () => ({
        data: {
          id: ID,
          name: "T",
          email: "v@example.test",
          phone: null,
          message: "Salut tuturor",
          language: "ro",
          ...row,
        },
        error: null,
      }),
      then: (resolve: (v: unknown) => void) => resolve({ error: null }),
    };
    const m = loadEdgeModule("supabase/functions/_shared/admin-contact.ts", {
      "./managed-email.ts": { sendTemplateEmail },
    }) as {
      handleAdminContactAction: (
        a: string,
        b: Record<string, unknown>,
        c: unknown,
      ) => Promise<Response | null>;
    };
    return m
      .handleAdminContactAction(
        "resend_contact_notify",
        { id: ID },
        {
          supabase: {
            from: (t: string) =>
              t === "audit_logs"
                ? {
                    insert: async (r: Record<string, unknown>) =>
                      void audits.push(r),
                  }
                : q,
          },
          callerEmail: "admin@example.test",
          json: (b: unknown, status = 200) =>
            new Response(JSON.stringify(b), { status }),
        },
      )
      .then(async (res) => ({ body: await res!.json(), patches }));
  }

  beforeEach(() => {
    sendTemplateEmail.mockReset();
    sendTemplateEmail.mockResolvedValue({ sent: true });
    audits.length = 0;
  });

  it("the server sends it for a stuck pending and a legacy row, and audits each", async () => {
    const old = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    for (const notify_status of ["pending", null, "failed"]) {
      const { body, patches } = await run({ notify_status, created_at: old });
      expect(body.success).toBe(true);
      expect(patches[0]).toMatchObject({ notify_status: "sent" });
    }
    expect(sendTemplateEmail).toHaveBeenCalledTimes(3);
    expect(audits.map((a) => a["action"])).toEqual([
      "contact_message_resend",
      "contact_message_resend",
      "contact_message_resend",
    ]);
  });

  it("the server refuses one sent, suppressed or still in progress, and writes nothing", async () => {
    const old = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const fresh = new Date().toISOString();
    for (const row of [
      { notify_status: "sent", created_at: old },
      { notify_status: "suppressed", created_at: old },
      { notify_status: "pending", created_at: fresh },
      { notify_status: null, created_at: fresh },
    ]) {
      const { body, patches } = await run(row);
      expect(body.error).toBeTruthy();
      expect(patches).toEqual([]);
    }
    expect(sendTemplateEmail).not.toHaveBeenCalled();
    expect(audits).toEqual([]);
  });

  it("the Mesaje page offers it by the same rule", () => {
    const c = read("src/components/admin/ContactMessagesAdmin.tsx");
    expect(c).toContain("canResendNotify(r.notify_status, r.created_at) && (");
    expect(c).not.toContain('r.notify_status === "failed" && (');
    const server = read("supabase/functions/_shared/admin-contact.ts");
    expect(server).toContain(
      "canResendNotify(row.notify_status, row.created_at)",
    );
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
