import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { loadEdgeHandler, loadEdgeModule } from "./helpers/edge-handler";

type Row = Record<string, unknown>;
const REG = "11111111-2222-4333-8444-555555555555";
const SESSION = "cs_test_12345678abcdef";

function checkoutCase(
  registration: Row | null,
  signedInEmail = "student@example.test",
) {
  let handler!: (req: Request) => Promise<Response>;
  const getUser = vi.fn(async () => ({
    data: {
      user: {
        email: signedInEmail,
        email_confirmed_at: "2026-01-01T00:00:00Z",
        is_anonymous: false,
      },
    },
    error: null,
  }));
  const retrieve = vi.fn(async (id: string) => ({
    id,
    status: "complete",
    payment_status: "paid",
    amount_total: 50000,
    currency: "ron",
    customer_email: "student@example.test",
    customer_details: { email: "student@example.test" },
    metadata: {
      registration_id: registration?.["id"],
      course_type: "group",
    },
    line_items: {
      data: [{ description: "Curs", quantity: 1, amount_total: 50000 }],
    },
  }));
  class FakeStripe {
    checkout = { sessions: { retrieve } };
  }
  const query = {
    select: () => query,
    or: () => query,
    limit: () => query,
    maybeSingle: async () => ({ data: registration, error: null }),
  };
  const db = {
    from: (table: string) => {
      expect(table).toBe("registrations");
      return query;
    },
    auth: { getUser },
  };
  loadEdgeHandler(
    "supabase/functions/get-checkout-session/index.ts",
    {
      "https://deno.land/std@0.190.0/http/server.ts": {
        serve: (fn: typeof handler) => {
          handler = fn;
        },
      },
      "https://esm.sh/stripe@18.5.0": { default: FakeStripe },
      "https://esm.sh/@supabase/supabase-js@2.57.2": {
        createClient: () => db,
      },
      "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
      "../_shared/verified-registration-owner.ts": loadEdgeModule(
        "supabase/functions/_shared/verified-registration-owner.ts",
        {},
      ),
    },
    { STRIPE_SECRET_KEY: "sk_test" },
  );
  return {
    retrieve,
    getUser,
    call: () =>
      handler(
        new Request(
          `https://example.test/get-checkout-session?session_id=${SESSION}`,
          { headers: { authorization: "Bearer valid-token" } },
        ),
      ),
  };
}

describe("checkout session lookup ownership", () => {
  it("does not call Stripe when the signed-in email belongs to someone else", async () => {
    const s = checkoutCase(
      { id: REG, email: "student@example.test" },
      "other@example.test",
    );
    const res = await s.call();
    expect(res.status).toBe(403);
    expect(s.retrieve).not.toHaveBeenCalled();
  });

  it("does not call Stripe or Auth for an unknown stored session", async () => {
    const s = checkoutCase(null);
    const res = await s.call();
    expect(res.status).toBe(404);
    expect(s.retrieve).not.toHaveBeenCalled();
    expect(s.getUser).not.toHaveBeenCalled();
  });

  it("returns only the verified owner's Stripe session", async () => {
    const s = checkoutCase({ id: REG, email: "student@example.test" });
    const res = await s.call();
    expect(res.status).toBe(200);
    expect(s.retrieve).toHaveBeenCalledOnce();
    expect(s.getUser).toHaveBeenCalledWith("valid-token");
    expect(await res.json()).toMatchObject({
      id: SESSION,
      paymentStatus: "paid",
      customerEmail: "s***@example.test",
    });
  });
});

function icsCase(registration: Row, requests: Row[]) {
  const tables: Record<string, Row[]> = {
    registrations: [registration],
    cancellation_requests: requests,
    group_cohorts: [
      {
        id: "c1",
        start_date: "2027-01-09",
        schedule_label_ro: "Sâmbătă la 12:00",
        level: "A1",
        start_time: "12:00",
        end_time: "13:30",
        duration_minutes: 90,
      },
    ],
  };
  const from = (table: string) => {
    const tests: Array<(row: Row) => boolean> = [];
    const rows = () =>
      (tables[table] ?? []).filter((row) => tests.every((test) => test(row)));
    const query: Row = {
      select: () => query,
      eq: (key: string, value: unknown) => {
        tests.push((row) => row[key] === value);
        return query;
      },
      in: (key: string, values: unknown[]) => {
        tests.push((row) => values.includes(row[key]));
        return query;
      },
      limit: () => query,
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (ok: (value: unknown) => void, bad: (reason: unknown) => void) =>
        Promise.resolve({ data: rows(), error: null }).then(ok, bad),
    };
    return query;
  };
  const handler = loadEdgeHandler(
    "supabase/functions/registration-ics/index.ts",
    {
      "https://esm.sh/@supabase/supabase-js@2.57.2": {
        createClient: () => ({ from }),
      },
      "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
      "../_shared/registration-access.ts": {
        verifyRegistrationSignature: async () => true,
      },
    },
    { ZOOM_MEETING_URL: "https://zoom.example.test/course" },
  );
  return () =>
    handler(
      new Request(`https://example.test/registration-ics?id=${REG}&sig=valid`),
    );
}

const activeRegistration = (): Row => ({
  id: REG,
  form_type: "group",
  name: "Ana",
  format: "online",
  cohort_id: "c1",
  kids_slot_id: null,
  level: "A1",
  canceled_at: null,
  anonymized_at: null,
});

describe("signed calendar links after withdrawal", () => {
  it.each(["withdrawal", "cancellation"])(
    "revokes the schedule and Zoom link after a %s request",
    async (kind) => {
      const res = await icsCase(activeRegistration(), [
        { id: "q1", registration_id: REG, kind },
      ])();
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain("zoom.example.test");
    },
  );

  it("revokes an owner-cancelled registration too", async () => {
    const res = await icsCase(
      { ...activeRegistration(), canceled_at: "2026-12-15T08:00:00Z" },
      [],
    )();
    expect(res.status).toBe(404);
  });

  it("keeps access for an active student and for a transfer request", async () => {
    const res = await icsCase(activeRegistration(), [
      { id: "q2", registration_id: REG, kind: "transfer" },
    ])();
    expect(res.status).toBe(200);
    const calendar = await res.text();
    expect(calendar).toContain("BEGIN:VCALENDAR");
    expect(calendar).toContain("https://zoom.example.test/course");
  });
});

describe("fixed test-email destination", () => {
  it("sends only to the authenticated admin and uses a fixed same-site link", () => {
    const src = readFileSync(
      "supabase/functions/admin-registrations/index.ts",
      "utf8",
    );
    const block = src.slice(
      src.indexOf('if (action === "send_test_email")'),
      src.indexOf('if (action === "update_email_settings")'),
    );
    expect(block).toContain("recipient !== callerEmail");
    expect(block).not.toContain("body.status_url");
    expect(block).toContain(
      '"https://centruldearabalibaneza.com/private-status/exemplu"',
    );
  });

  it("uses the student's real Auth session on the payment return page", () => {
    const src = readFileSync("src/pages/ThankYou.tsx", "utf8");
    expect(src).toContain("supabase.auth.getSession()");
    expect(src).toContain("Bearer ${session.access_token}");
    expect(src).not.toContain(
      'Bearer ${import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]}',
    );
  });
});
