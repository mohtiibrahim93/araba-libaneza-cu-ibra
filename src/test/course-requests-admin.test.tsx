import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEdgeHandler } from "./helpers/edge-handler";

/**
 * "Cereri de curs" (owner's plan, Dec 2026): new waiting-list requests get an
 * unread badge in the admin nav, like the contact messages on "Mesaje", and
 * each request with a phone gets a WhatsApp link with a greeting in its own
 * language. Unread needs no new column: course_requests.status is 'new' until
 * someone looks at it (20261005130000_course_requests_accept_new.sql), and
 * marking it seen moves it to 'open'.
 */
const api = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/lib/adminAuth", () => ({ invokeAdmin: api.invoke }));

const {
  default: CourseRequestsAdmin,
  courseRequestMessage,
  courseRequestWhatsAppUrl,
  requestedCourse,
  unreadCount,
} = await import("@/components/admin/CourseRequestsAdmin");
const { whatsAppDigits, waMeUrl } = await import("@/lib/whatsapp");

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const ID = "11111111-1111-4111-8111-111111111111";

const row = (over: Record<string, unknown> = {}) =>
  ({
    id: ID,
    created_at: "2026-12-01T10:00:00Z",
    name: "Test Parent",
    phone: "0712 345 678",
    email: null,
    level: null,
    format: null,
    preferred_language: "ro",
    lesson_type: "group",
    status: "new",
    notes: "Cerere „anunță-mă”: Grupă copii (6–11 ani)",
    ...over,
  }) as Parameters<typeof courseRequestWhatsAppUrl>[0] & {
    id: string;
    status: string;
  };

beforeEach(() => api.invoke.mockReset());
afterEach(cleanup);

describe("the unread count", () => {
  it("counts status 'new', preferring the server's number", () => {
    const rows = [{ status: "new" }, { status: "open" }, { status: "new" }];
    expect(unreadCount(rows)).toBe(2);
    expect(unreadCount(rows, 5)).toBe(5);
    // An older deployed function sends no count: fall back to the rows.
    expect(unreadCount(rows, undefined)).toBe(2);
    expect(unreadCount([], 0)).toBe(0);
  });

  it("the nav shows it on Cereri de curs, the way Mesaje shows its own", () => {
    const admin = read("src/pages/Admin.tsx");
    const item = admin.slice(admin.indexOf('value: "course-requests"'));
    expect(item.slice(0, 200)).toContain("badge: unreadRequests");
    expect(admin).toContain(
      "<CourseRequestsAdmin onUnreadChange={setUnreadRequests} />",
    );
    // Loaded with the panel, so the badge is there before the tab is opened.
    expect(admin).toContain('action: "list_course_requests"');
    expect(admin).toMatch(/setUnreadRequests\(unreadCount\(/);
  });
});

describe("the WhatsApp link", () => {
  it("normalises Romanian numbers to 40…, and other formats to digits", () => {
    expect(whatsAppDigits("0712 345 678")).toBe("40712345678");
    expect(whatsAppDigits("+40 712-345-678")).toBe("40712345678");
    expect(whatsAppDigits("0040712345678")).toBe("40712345678");
    expect(whatsAppDigits("+961 3 123 456")).toBe("9613123456");
    expect(waMeUrl("12")).toBeNull();
  });

  it("is wa.me/<digits> with a Romanian greeting naming the course", () => {
    const url = courseRequestWhatsAppUrl(row())!;
    expect(url.startsWith("https://wa.me/40712345678?text=")).toBe(true);
    const text = decodeURIComponent(url.split("?text=")[1]!);
    expect(text).toBe(
      "Bună, Test! Îți scriem de la Centrul de Arabă Libaneză cu Ibra, în legătură cu cererea ta pentru cursul de arabă pentru copii.",
    );
  });

  it("greets in English when the request was made in English", () => {
    const r = row({
      preferred_language: "en",
      phone: "+44 7700 900123",
      notes: "Cerere „anunță-mă”: Grupă A2 online — următoarea serie",
      level: "A2",
      format: "online",
    });
    const url = courseRequestWhatsAppUrl(r)!;
    expect(url.startsWith("https://wa.me/447700900123?text=")).toBe(true);
    expect(courseRequestMessage(r)).toBe(
      "Hi Test! We're writing from the Lebanese Arabic Center with Ibra about your request for the A2 online group.",
    );
  });

  it("names the common courses in either language", () => {
    const kidsPrivate = {
      notes: "Cerere „anunță-mă”: Lecții private copii (6–11 ani)",
      lesson_type: "group",
      level: null,
      format: null,
    };
    expect(requestedCourse(kidsPrivate, "ro")).toBe(
      "lecțiile private de arabă pentru copii",
    );
    expect(requestedCourse(kidsPrivate, "en")).toBe(
      "private Arabic lessons for kids",
    );
    expect(
      requestedCourse(
        {
          notes: "Cerere „anunță-mă”: kids_group",
          lesson_type: "group",
          level: null,
          format: null,
        },
        "en",
      ),
    ).toBe("the Arabic course for kids");
    expect(
      requestedCourse(
        {
          notes: "Cerere „anunță-mă”: Grupă adolescenți 12–17",
          lesson_type: "group",
          level: null,
          format: null,
        },
        "ro",
      ),
    ).toBe("grupa de adolescenți (12–17 ani)");
    expect(
      requestedCourse(
        {
          notes: "Cerere „anunță-mă”: Grupă B1",
          lesson_type: "group",
          level: "B1",
          format: "physical",
        },
        "ro",
      ),
    ).toBe("grupa B1 fizic");
  });

  it("is left out for a row without a phone", () => {
    expect(courseRequestWhatsAppUrl(row({ phone: "" }))).toBeNull();
    expect(courseRequestWhatsAppUrl(row({ phone: "   " }))).toBeNull();
  });
});

describe("the Cereri de curs screen", () => {
  it("reports the unread count, links WhatsApp and marks a request seen", async () => {
    const rows = [
      row(),
      row({
        id: "22222222-2222-4222-8222-222222222222",
        status: "open",
        phone: "",
      }),
    ];
    api.invoke.mockImplementation(async (body?: { action: string }) =>
      body?.action === "list_course_requests"
        ? { data: { data: rows, unread: 1 }, error: null }
        : { data: { success: true, status: "open" }, error: null },
    );
    const onUnread = vi.fn();
    render(<CourseRequestsAdmin onUnreadChange={onUnread} />);
    await waitFor(() => expect(onUnread).toHaveBeenCalledWith(1));

    const links = screen.getAllByRole("link", { name: /WhatsApp/ });
    // Only the row that has a phone.
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toMatch(
      /^https:\/\/wa\.me\/40712345678\?text=/,
    );
    expect(screen.getByText("Nouă")).toBeTruthy();
    expect(screen.getByText("Văzută")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Marchează văzută/ }));
    });
    expect(api.invoke).toHaveBeenCalledWith({
      action: "set_course_request_seen",
      id: ID,
      seen: true,
    });
    expect(screen.getByRole("button", { name: /Marchează nouă/ })).toBeTruthy();
  });
});

describe("the admin function", () => {
  function setup(opts: { moved?: boolean; authorized?: boolean } = {}) {
    const updates: { patch: unknown; eqs: [string, unknown][] }[] = [];
    const audits: Record<string, unknown>[] = [];
    const counts: [string, unknown][][] = [];
    const db = {
      auth: {
        getUser: async () => ({
          data: {
            user: {
              email:
                opts.authorized === false
                  ? "student@example.test"
                  : "admin@example.test",
              email_confirmed_at: "2026-01-01",
            },
          },
        }),
      },
      from: (table: string) => {
        if (table === "audit_logs")
          return {
            insert: async (r: Record<string, unknown>) => void audits.push(r),
          };
        const eqs: [string, unknown][] = [];
        let head = false;
        let patch: unknown = null;
        const q: Record<string, unknown> = {
          select: (_c: string, o?: { head?: boolean }) => {
            head = !!o?.head;
            return q;
          },
          order: () => q,
          limit: async () => ({
            data: [{ id: ID, status: "new" }],
            error: null,
          }),
          update: (p: unknown) => {
            patch = p;
            updates.push({ patch, eqs });
            return q;
          },
          eq: (k: string, v: unknown) => {
            eqs.push([k, v]);
            if (head) {
              counts.push(eqs);
              return Promise.resolve({ count: 3, error: null });
            }
            return q;
          },
          maybeSingle: async () => ({
            data: opts.moved === false ? null : { id: ID, status: "open" },
            error: null,
          }),
        };
        return q;
      },
    };
    const handler = loadEdgeHandler(
      "supabase/functions/admin-registrations/index.ts",
      {
        "https://esm.sh/@supabase/supabase-js@2.57.2": {
          createClient: () => db,
        },
        "https://esm.sh/stripe@18.5.0": { default: class {} },
        "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
        "../_shared/booking.ts": {},
        "../_shared/cohort-sessions.ts": {},
        "../_shared/calendar-reconciliation.ts": {},
        "../_shared/refund.ts": {},
        "../_shared/prices.ts": {},
        "../_shared/managed-email.ts": {},
        "../_shared/registration-access.ts": {},
      },
      { ADMIN_EMAILS: "admin@example.test" },
    );
    const call = async (body: Record<string, unknown>) =>
      (
        await handler(
          new Request("https://example.test/admin", {
            method: "POST",
            headers: {
              Authorization: "Bearer synthetic-admin",
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          }),
        )
      ).json();
    return { call, updates, audits, counts };
  }

  it("lists the requests with the number still unread", async () => {
    const s = setup();
    const res = await s.call({ action: "list_course_requests" });
    expect(res.unread).toBe(3);
    expect(res.data).toHaveLength(1);
    expect(s.counts[0]).toEqual([["status", "new"]]);
    expect(s.updates).toEqual([]);
  });

  it("marks seen ('new' -> 'open') and back, only from the expected status", async () => {
    const s = setup();
    expect(
      await s.call({ action: "set_course_request_seen", id: ID, seen: true }),
    ).toEqual({ success: true, status: "open" });
    expect(s.updates[0]).toEqual({
      patch: { status: "open" },
      eqs: [
        ["id", ID],
        ["status", "new"],
      ],
    });
    await s.call({ action: "set_course_request_seen", id: ID, seen: false });
    expect(s.updates[1]).toEqual({
      patch: { status: "new" },
      eqs: [
        ["id", ID],
        ["status", "open"],
      ],
    });
    // Audited with the row id only, no personal data.
    expect(s.audits).toHaveLength(2);
    expect(s.audits[0]).toEqual({
      actor: "admin@example.test",
      action: "course_request_seen",
      details: { course_request_id: ID, seen: true },
    });
  });

  it("refuses a bad id, a missing flag, a row already moved on, and a non-admin", async () => {
    const s = setup();
    expect(
      (await s.call({ action: "set_course_request_seen", id: "x", seen: true }))
        .error,
    ).toBeTruthy();
    expect(
      (await s.call({ action: "set_course_request_seen", id: ID })).error,
    ).toBeTruthy();
    expect(s.updates).toEqual([]);
    const moved = setup({ moved: false });
    expect(
      (
        await moved.call({
          action: "set_course_request_seen",
          id: ID,
          seen: true,
        })
      ).error,
    ).toBeTruthy();
    expect(moved.audits).toEqual([]);
    const denied = setup({ authorized: false });
    expect(
      (
        await denied.call({
          action: "set_course_request_seen",
          id: ID,
          seen: true,
        })
      ).error,
    ).toBeTruthy();
    expect(denied.updates).toEqual([]);
  });
});
