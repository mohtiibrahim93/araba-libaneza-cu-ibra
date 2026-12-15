import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEdgeHandler, loadEdgeModule } from "./helpers/edge-handler";
import {
  forceDeleteConfirmed,
  forceDeletePhrase,
  forceDeleteWarnings,
  type DeletePreview,
} from "@/components/admin/ForceDeleteDialog";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const { moneyReceived, paymentsReceivedLei } = loadEdgeModule(
  "supabase/functions/_shared/money-received.ts",
  {},
) as {
  moneyReceived: (
    r: Record<string, unknown>,
    p: Record<string, unknown>[],
  ) => {
    blocked: boolean;
    receivedLei: number;
    stripeWithoutRows: boolean;
    reasons: string[];
  };
  paymentsReceivedLei: (p: Record<string, unknown>[]) => number;
};

describe("money received rule", () => {
  it("does not block a bare subscription id or an abandoned checkout", () => {
    for (const payment_status of [
      "pending",
      "unpaid",
      "expired",
      "failed",
      "free",
      "card_saved",
    ]) {
      expect(
        moneyReceived({ payment_status }, []).blocked,
        payment_status,
      ).toBe(false);
    }
    for (const subscription_status of [
      "incomplete",
      "incomplete_expired",
      "canceled",
    ]) {
      expect(
        moneyReceived({ payment_status: "pending", subscription_status }, [])
          .blocked,
      ).toBe(false);
    }
  });

  it("blocks when money was received or is being charged", () => {
    const blocked = [
      { payment_status: "paid" },
      { payment_status: "refunded" },
      { payment_status: "past_due" },
      { paid_at: "2026-11-01T10:00:00Z" },
      { refunded_at: "2026-11-01T10:00:00Z" },
      { refunded_amount: 10 },
      { no_show_fee_status: "paid" },
      { subscription_status: "active" },
      { subscription_status: "trialing" },
      { subscription_status: "past_due" },
      { subscription_status: "unpaid" },
    ];
    for (const r of blocked) expect(moneyReceived(r, []).blocked).toBe(true);
    expect(
      moneyReceived({}, [{ amount_lei: 250, kind: "month" }]).blocked,
    ).toBe(true);
  });

  it("ignores granted months and sums real payments", () => {
    expect(
      moneyReceived({}, [{ amount_lei: 0, kind: "credit", method: "credit" }])
        .blocked,
    ).toBe(false);
    expect(
      paymentsReceivedLei([
        { amount_lei: "100.50", kind: "month", method: "cash" },
        { amount_lei: 200, kind: "full", method: "transfer" },
        { amount_lei: 0, kind: "credit", method: "credit" },
      ]),
    ).toBe(300.5);
  });

  it("flags a Stripe payment with no payment rows", () => {
    expect(
      moneyReceived({ payment_status: "paid" }, []).stripeWithoutRows,
    ).toBe(true);
  });

  it("names each reason it blocks for, and none when it does not", () => {
    const reasons = (r: Record<string, unknown>, p: unknown[] = []) =>
      moneyReceived(r, p as Record<string, unknown>[]).reasons;
    expect(reasons({}, [{ amount_lei: 250, kind: "month" }])).toEqual([
      "payments",
    ]);
    expect(reasons({ payment_status: "paid" })).toEqual(["stripe"]);
    expect(reasons({ refunded_amount: 10 })).toEqual(["refund"]);
    expect(reasons({ no_show_fee_status: "paid" })).toEqual(["no_show_fee"]);
    expect(reasons({ subscription_status: "active" })).toEqual([
      "subscription",
    ]);
    expect(
      reasons({ payment_status: "paid", subscription_status: "trialing" }, [
        { amount_lei: 100, kind: "month" },
      ]),
    ).toEqual(["payments", "subscription"]);
    expect(reasons({ payment_status: "unpaid" })).toEqual([]);
  });
});

describe("force delete: server", () => {
  const fn = read("supabase/functions/admin-registrations/index.ts");

  it("has a read-only preview_delete behind the admin gate", () => {
    const i = fn.indexOf('action === "preview_delete"');
    expect(i).toBeGreaterThan(fn.indexOf("if (!isAdmin)"));
    const block = fn.slice(i, i + 400);
    expect(block).toContain("loadDeleteFacts");
    expect(block).not.toMatch(/\.(delete|update|insert)\(/);
  });

  it("deletes registrations, then credits by id, and audits counts only", () => {
    const reg = fn.indexOf('.from("registrations")\n          .delete()');
    const cred = fn.indexOf('.from("student_credits")\n            .delete()');
    expect(reg).toBeGreaterThan(0);
    expect(cred).toBeGreaterThan(reg);
    expect(fn.slice(cred, cred + 120)).toContain('.in("id", creditIds)');
    expect(cred).toBeLessThan(fn.indexOf("force_delete", cred));
    const audit = fn.slice(
      fn.indexOf("payments_count"),
      fn.indexOf("payments_count") + 400,
    );
    expect(audit).toContain("credits_lei");
    expect(audit).not.toMatch(/name|email|phone/);
  });
});

describe("force delete: UI", () => {
  const admin = read("src/pages/Admin.tsx");
  const dlg = read("src/components/admin/ForceDeleteDialog.tsx");

  it("is shown only to the owner and no longer hidden behind DEV", () => {
    expect(admin).toContain("{isOwner && (");
    expect(admin).toContain("data?.isOwner === true");
    expect(admin).not.toContain("import.meta.env.DEV");
    expect(admin).toContain("au primit bani");
  });

  it("previews the loss and warns about money", () => {
    expect(dlg).toContain('action: "preview_delete"');
    expect(dlg).toContain("forceDeleteWarnings(previews ?? [])");
    expect(dlg).toContain("Termeni, secțiunea 4");
    expect(dlg).toContain("disabled={!ok}");
  });

  const preview = (p: Partial<DeletePreview>) =>
    ({
      id: "abcdef12-3456-4789-8abc-def012345678",
      name: "X",
      blocked: false,
      money_received_lei: 0,
      paid_by_stripe_without_rows: false,
      credits_unspent_lei: 0,
      block_reasons: [],
      ...p,
    }) as DeletePreview;

  it("words the warning by its actual reason", () => {
    expect(
      forceDeleteWarnings([
        preview({
          blocked: true,
          money_received_lei: 250,
          block_reasons: ["payments"],
        }),
      ]),
    ).toEqual(["A plătit 250 lei."]);
    expect(
      forceDeleteWarnings([
        preview({
          blocked: true,
          paid_by_stripe_without_rows: true,
          block_reasons: ["stripe"],
        }),
      ]),
    ).toEqual(["A plătit prin Stripe (suma nu e în evidență)."]);
    expect(
      forceDeleteWarnings([
        preview({ blocked: true, block_reasons: ["subscription"] }),
      ]),
    ).toEqual(["Are un abonament Stripe în curs: ștergerea nu îl anulează."]);
    expect(
      forceDeleteWarnings([
        preview({ blocked: true, block_reasons: ["refund"] }),
      ]),
    ).toEqual(["Are o rambursare înregistrată."]);
    // An older server without block_reasons still gets a true sentence.
    const legacy = preview({ blocked: true });
    delete legacy.block_reasons;
    expect(forceDeleteWarnings([legacy])).toEqual([
      "Are plăți, o rambursare sau un abonament care oprește ștergerea obișnuită.",
    ]);
    expect(forceDeleteWarnings([preview({})])).toEqual([]);
  });

  it("warns about unspent credit, even with no money received", () => {
    expect(
      forceDeleteWarnings([preview({ credits_unspent_lei: 120 })]),
    ).toEqual(["Are credit nefolosit: 120 lei."]);
    expect(
      forceDeleteWarnings([
        preview({ money_received_lei: 100.1, credits_unspent_lei: 50 }),
        preview({ money_received_lei: 200.2, credits_unspent_lei: 25.5 }),
      ]),
    ).toEqual([
      "Au plătit în total 300.3 lei.",
      "Au credit nefolosit: 75.5 lei în total.",
    ]);
  });

  it("asks for the name for one record and the count for several", () => {
    const one = [{ name: " Ana Pop " }] as DeletePreview[];
    expect(forceDeleteConfirmed("ana pop", one, 1)).toBe(true);
    expect(forceDeleteConfirmed("ana", one, 1)).toBe(false);
    expect(forceDeleteConfirmed("", one, 1)).toBe(false);
    const many = [{ name: "A" }, { name: "B" }] as DeletePreview[];
    expect(forceDeleteConfirmed("2", many, 2)).toBe(true);
    expect(forceDeleteConfirmed("A", many, 2)).toBe(false);
  });

  it("shows the server's reason for a refused delete, not a generic error", async () => {
    const { adminErrorText } = await import("@/lib/adminAuth");
    const refused = {
      context: new Response(
        JSON.stringify({
          error:
            "Ștergerea forțată este doar pentru proprietar. (lipsește OWNER_EMAIL)",
        }),
        { status: 403 },
      ),
    };
    expect(await adminErrorText(refused)).toBe(
      "Ștergerea forțată este doar pentru proprietar. (lipsește OWNER_EMAIL)",
    );
    expect(
      await adminErrorText({ context: new Response("x", { status: 500 }) }),
    ).toBeNull();
    expect(await adminErrorText(new Error("Neautorizat"))).toBe("Neautorizat");
    const handler = admin.slice(admin.indexOf("const handleDelete"));
    expect(handler.slice(0, 1800)).toContain("await adminErrorText(err)");
  });

  it("asks for the short id when the one record has no name", () => {
    for (const name of ["", "   "]) {
      const one = [preview({ name })];
      expect(forceDeletePhrase(one, 1)).toBe("abcdef12");
      expect(forceDeleteConfirmed("ABCDEF12", one, 1)).toBe(true);
      expect(forceDeleteConfirmed("", one, 1)).toBe(false);
    }
    expect(dlg).toContain("primele 8 caractere ale ID-ului");
  });
});

/**
 * The owner gate, run through the real handler: a non-owner admin, or any
 * admin while OWNER_EMAIL is unset, gets 403 and nothing is deleted; the
 * owner's force delete removes the registrations, then their credits by id.
 */
describe("force delete: the owner gate, end to end", () => {
  const REG = "aaaaaaaa-0000-4000-8000-000000000001";
  const CREDIT = "cccccccc-0000-4000-8000-000000000001";
  type Row = Record<string, unknown>;
  type Table =
    | "registrations"
    | "registration_payments"
    | "bookings"
    | "cancellation_requests"
    | "lesson_excusals"
    | "student_credits"
    | "student_credit_uses"
    | "audit_logs";

  function setup(
    caller: string,
    env: Record<string, string>,
    opts: {
      failRegistrationDelete?: boolean;
      failCreditDelete?: boolean;
    } = {},
  ) {
    const tables: Record<Table, Row[]> = {
      registrations: [
        { id: REG, name: "Test Student", payment_status: "paid" },
      ],
      registration_payments: [
        {
          registration_id: REG,
          amount_lei: 250,
          kind: "month",
          method: "card",
        },
      ],
      bookings: [],
      cancellation_requests: [],
      lesson_excusals: [],
      student_credits: [
        {
          id: CREDIT,
          registration_id: REG,
          amount_lei: 100,
          created_at: "2026-11-01T00:00:00Z",
          expires_at: "2027-11-01T00:00:00Z",
          refund_at_expiry: true,
          reminder_sent_at: null,
        },
      ],
      student_credit_uses: [],
      audit_logs: [],
    };
    const writes: { table: string; op: string; filters: unknown[] }[] = [];
    const from = (table: Table) => {
      let op = "select";
      let payload: unknown;
      const filters: [string, string, unknown][] = [];
      const matches = (r: Row) =>
        filters.every(([kind, col, val]) =>
          kind === "in"
            ? (val as unknown[]).includes(r[col])
            : kind === "eq"
              ? r[col] === val
              : r[col] != null,
        );
      const run = () => {
        const rows = tables[table];
        if (op === "select") return { data: rows.filter(matches), error: null };
        writes.push({ table, op, filters: [...filters] });
        if (op === "insert") {
          rows.push(
            ...((Array.isArray(payload) ? payload : [payload]) as Row[]),
          );
          return { data: null, error: null };
        }
        if (table === "registrations" && opts.failRegistrationDelete)
          return { data: null, error: new Error("refused") };
        if (table === "student_credits" && opts.failCreditDelete)
          return { data: null, error: new Error("refused") };
        const gone = rows.filter(matches);
        tables[table] = rows.filter((r) => !matches(r));
        // student_credits.registration_id is ON DELETE SET NULL.
        if (table === "registrations")
          for (const c of tables.student_credits)
            if (gone.some((g) => g["id"] === c["registration_id"]))
              c["registration_id"] = null;
        return { data: null, error: null };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        in: (c: string, v: unknown) => (filters.push(["in", c, v]), q),
        eq: (c: string, v: unknown) => (filters.push(["eq", c, v]), q),
        not: (c: string) => (filters.push(["not", c, null]), q),
        delete: () => ((op = "delete"), q),
        insert: (p: unknown) => ((op = "insert"), (payload = p), q),
        then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) =>
          Promise.resolve(run()).then(ok, bad),
      };
      return q;
    };
    const db = {
      auth: {
        getUser: async () => ({
          data: { user: { email: caller, email_confirmed_at: "2026-01-01" } },
        }),
      },
      from,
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
      env,
    );
    const call = (body: unknown) =>
      handler(
        new Request("https://example.test/admin", {
          method: "POST",
          headers: {
            Authorization: "Bearer synthetic-admin",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }),
      );
    return { call, tables, writes };
  }

  const ADMINS = "admin@example.test,owner@example.test";
  const force = { action: "delete", ids: [REG], force: true };
  const deletes = (w: { table: string; op: string; filters: unknown[] }[]) =>
    w.filter((x) => x.op === "delete");

  it("refuses a non-owner admin with 403 and deletes nothing", async () => {
    const s = setup("admin@example.test", {
      ADMIN_EMAILS: ADMINS,
      OWNER_EMAIL: "owner@example.test",
    });
    const res = await s.call(force);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe(
      "Ștergerea forțată este doar pentru proprietar.",
    );
    expect(deletes(s.writes)).toEqual([]);
    expect(s.tables.registrations).toHaveLength(1);
    expect(s.tables.student_credits).toHaveLength(1);
  });

  it("refuses everyone with 403 while OWNER_EMAIL is unset, and says so", async () => {
    const s = setup("owner@example.test", { ADMIN_EMAILS: ADMINS });
    const res = await s.call(force);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe(
      "Ștergerea forțată este doar pentru proprietar. (lipsește OWNER_EMAIL)",
    );
    expect(deletes(s.writes)).toEqual([]);
  });

  it("a normal delete by a non-owner still refuses the paid record", async () => {
    const s = setup("admin@example.test", {
      ADMIN_EMAILS: ADMINS,
      OWNER_EMAIL: "owner@example.test",
    });
    const res = await s.call({ action: "delete", ids: [REG] });
    expect(await res.json()).toEqual({ success: true, deleted: 0, blocked: 1 });
    expect(deletes(s.writes)).toEqual([]);
  });

  it("lets the owner delete: registrations first, then their credits by id", async () => {
    const s = setup("Owner@Example.test", {
      ADMIN_EMAILS: ADMINS,
      OWNER_EMAIL: " owner@example.test ",
    });
    const res = await s.call(force);
    expect(await res.json()).toEqual({ success: true, deleted: 1, blocked: 0 });
    expect(deletes(s.writes)).toEqual([
      { table: "registrations", op: "delete", filters: [["in", "id", [REG]]] },
      {
        table: "student_credits",
        op: "delete",
        filters: [["in", "id", [CREDIT]]],
      },
    ]);
    expect(s.tables.registrations).toEqual([]);
    expect(s.tables.student_credits).toEqual([]);
    const audit = s.tables.audit_logs[0] as Row;
    expect(audit).toMatchObject({
      actor: "owner@example.test",
      action: "force_delete",
      registration_id: REG,
      details: {
        payments_count: 1,
        payments_lei: 250,
        credits_count: 1,
        credits_lei: 100,
        cancellation_requests: 0,
        bookings: 0,
      },
    });
    expect(JSON.stringify(audit["details"])).not.toContain("Test Student");
  });

  it("keeps the credits when the registration delete is refused", async () => {
    const s = setup(
      "owner@example.test",
      { ADMIN_EMAILS: ADMINS, OWNER_EMAIL: "owner@example.test" },
      { failRegistrationDelete: true },
    );
    const res = await s.call(force);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(deletes(s.writes).map((w) => w.table)).toEqual(["registrations"]);
    expect(s.tables.student_credits).toHaveLength(1);
    expect(s.tables.audit_logs).toEqual([]);
  });

  it("audits and says so when the credits could not follow", async () => {
    const s = setup(
      "owner@example.test",
      { ADMIN_EMAILS: ADMINS, OWNER_EMAIL: "owner@example.test" },
      { failCreditDelete: true },
    );
    const res = await s.call(force);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain("„Credite”");
    expect(s.tables.registrations).toEqual([]);
    expect(s.tables.audit_logs).toHaveLength(1);
  });

  it("the preview says why it is blocked and stays read-only", async () => {
    const s = setup("owner@example.test", {
      ADMIN_EMAILS: ADMINS,
      OWNER_EMAIL: "owner@example.test",
    });
    const res = await s.call({ action: "preview_delete", ids: [REG] });
    const { data } = await res.json();
    expect(data[0]).toMatchObject({
      id: REG,
      blocked: true,
      money_received_lei: 250,
      block_reasons: ["payments"],
      credits: 1,
      credits_unspent_lei: 100,
    });
    expect(s.writes).toEqual([]);
  });
});
