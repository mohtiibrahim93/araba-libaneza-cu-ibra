import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * A withdrawal or cancellation from "Contul meu" frees the seat (owner, 29
 * Nov 2026): unpaid sign-ups at once, paid ones too, and the student stops
 * getting "your seat is waiting" emails. A move request keeps the seat.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const MIGRATION =
  "supabase/migrations/20261129140000_free_seat_on_withdrawal.sql";

describe("the seat count (database)", () => {
  const sql = read(MIGRATION);
  const fn = sql.slice(
    sql.indexOf("create or replace function public.cohort_seats_taken"),
    sql.indexOf("revoke all on function public.cohort_seats_taken"),
  );

  it("is the newest definition of cohort_seats_taken", () => {
    const files = readdirSync(resolve(process.cwd(), "supabase/migrations"))
      .filter((f) =>
        /cohort_seats_taken/i.test(read(`supabase/migrations/${f}`)),
      )
      .filter((f) =>
        /create or replace function public\.cohort_seats_taken/i.test(
          read(`supabase/migrations/${f}`),
        ),
      )
      .sort();
    expect(files[files.length - 1]).toBe(
      "20261129140000_free_seat_on_withdrawal.sql",
    );
  });

  it("leaves out a sign-up with a withdrawal or cancellation request, open or handled", () => {
    expect(fn).toMatch(
      /and not exists \(\s*select 1 from public\.cancellation_requests q\s*where q\.registration_id = r\.id\s*and q\.kind in \('withdrawal', 'cancellation'\)\)/,
    );
    // Not filtered on handled_at: a handled request still frees the seat.
    expect(fn).not.toContain("handled_at");
    // A move request keeps the seat.
    expect(fn).not.toContain("'transfer'");
  });

  it("keeps everything else as it was", () => {
    const before = read(
      "supabase/migrations/20261103090000_group_seat_hold_two_hours.sql",
    );
    const old = before.slice(
      before.indexOf("create or replace function public.cohort_seats_taken"),
      before.indexOf("revoke all on function public.cohort_seats_taken"),
    );
    const added = fn.slice(
      fn.indexOf("        and not exists ("),
      fn.indexOf("        and (r.payment_status in ('paid', 'free')"),
    );
    expect(fn.replace(added, "")).toBe(old);
    expect(sql).toContain(
      "revoke all on function public.cohort_seats_taken(uuid, uuid) from public, anon, authenticated;",
    );
    expect(sql).toContain(
      "grant execute on function public.cohort_seats_taken(uuid, uuid) to service_role;",
    );
  });
});

describe("student-cancel drops the payment hold", () => {
  it("on a withdrawal or cancellation, not on a move, and never sets canceled_at", () => {
    const src = read("supabase/functions/student-cancel/index.ts");
    const block = src.slice(
      src.indexOf('if (kind !== "transfer") {'),
      src.indexOf("// A card subscription stops charging"),
    );
    expect(block).toContain(".update({ seat_hold_until: null })");
    expect(src).not.toMatch(/canceled_at:\s*new Date/);
  });
});

// ---------------------------------------------------------------------------
// The hold emails skip a student who left
// ---------------------------------------------------------------------------
const sent: Array<{ template: string; to: string }> = [];
vi.mock("../../supabase/functions/_shared/managed-email.ts", () => ({
  sendTemplateEmail: async (template: string, to: string) => {
    sent.push({ template, to });
    return { sent: true };
  },
}));
const groupHoldsPath = "../../supabase/functions/_shared/group-holds";

type Row = Record<string, unknown>;
function fakeDb(tables: Record<string, Row[]>) {
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let pending: Row | null = null;
    const q: Record<string, unknown> = {
      select: () => q,
      eq: (k: string, v: unknown) => (
        (rows = rows.filter((r) => r[k] === v)),
        q
      ),
      is: (k: string, v: unknown) => (
        (rows = rows.filter((r) => (r[k] ?? null) === v)),
        q
      ),
      in: (k: string, vs: unknown[]) => (
        (rows = rows.filter((r) => vs.includes(r[k]))),
        q
      ),
      not: (k: string, _op: string, list: string) => {
        const vals = list.replace(/[()"]/g, "").split(",");
        rows = rows.filter((r) => !vals.includes(r[k] as string));
        return q;
      },
      gt: (k: string, v: string) => (
        (rows = rows.filter((r) => (r[k] as string) > v)),
        q
      ),
      lte: (k: string, v: string) => (
        (rows = rows.filter((r) => (r[k] as string) <= v)),
        q
      ),
      update: (p: Row) => ((pending = p), q),
      insert: async () => ({ error: null }),
      then: (ok: (v: unknown) => void) => {
        if (pending) for (const r of rows) Object.assign(r, pending);
        ok({ data: rows, error: null });
      },
    };
    return q;
  };
  return { from, rpc: async () => ({ data: null, error: null }) };
}

describe("seat hold emails", () => {
  const now = new Date("2026-11-28T21:45:00Z");
  const reg = (id: string, over: Row = {}): Row => ({
    id,
    form_type: "group",
    payment_status: "pending",
    lead_status: "new",
    anonymized_at: null,
    canceled_at: null,
    hold_reminder_sent_at: null,
    hold_released_at: null,
    cohort_id: "c1",
    plan: "monthly",
    name: "Student",
    email: `${id}@example.test`,
    contact_email: null,
    language: "ro",
    stripe_session_id: null,
    stripe_subscription_id: null,
    // 20 minutes into a 2-hour hold: due for the reminder.
    seat_hold_until: "2026-11-28T23:25:00Z",
    ...over,
  });

  it("go to a student still paying, never to one who withdrew, cancelled or was marked Retras", async () => {
    sent.length = 0;
    const { processGroupHolds } = (await import(
      /* @vite-ignore */ groupHoldsPath
    )) as {
      processGroupHolds: (
        db: unknown,
        s: unknown,
        n: Date,
      ) => Promise<{ reminded: number }>;
    };
    const db = fakeDb({
      registrations: [
        reg("paying"),
        reg("withdrew"),
        reg("cancelled"),
        reg("moving"),
        reg("retras", { canceled_at: "2026-11-28T21:40:00Z" }),
      ],
      cancellation_requests: [
        { registration_id: "withdrew", kind: "withdrawal", handled_at: null },
        {
          registration_id: "cancelled",
          kind: "cancellation",
          handled_at: "2026-11-28T21:44:00Z",
        },
        { registration_id: "moving", kind: "transfer", handled_at: null },
      ],
      group_cohorts: [
        { id: "c1", level: "A1", format: "online", start_date: "2027-01-09" },
      ],
    });
    const result = await processGroupHolds(db, null, now);
    expect(result.reminded).toBe(2);
    expect(sent.map((s) => s.to).sort()).toEqual([
      "moving@example.test",
      "paying@example.test",
    ]);
  });
});
