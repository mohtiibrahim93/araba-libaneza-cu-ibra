import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as scheduleRules from "../../supabase/functions/_shared/schedule-rules";
import {
  pickSurvivor,
  type DedupeRow,
} from "../../supabase/functions/_shared/trial-dedupe";
import { bookingRefusalMessage } from "@/lib/bookingFields";
import { loadEdgeHandler, loadEdgeModule } from "./helpers/edge-handler";

/**
 * Package C of the 15 Dec 2026 audit: booking, free trial and level check.
 * Each block names the finding it pins down.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const booking = loadEdgeModule("supabase/functions/_shared/booking.ts", {
  "./schedule-rules.ts": scheduleRules,
}) as {
  parseAvailabilityRange: (
    from: string | null,
    to: string | null,
    max: number | null | undefined,
  ) => { days: Array<{ y: number; m: number; d: number }> } | { error: string };
};

describe("booking-availability validates the dates (finding 5)", () => {
  const p = booking.parseAvailabilityRange;
  it("refuses anything that is not a real YYYY-MM-DD day", () => {
    expect(p("2026-12-1", "2026-12-20", 30)).toEqual({ error: "invalid_date" });
    expect(p("2026-02-30", "2026-03-02", 30)).toEqual({
      error: "invalid_date",
    });
    expect(p(null, "2026-12-20", 30)).toEqual({ error: "invalid_date" });
    expect(p("2026-12-20", "2026-12-01", 30)).toEqual({
      error: "invalid_range",
    });
  });
  it("refuses more than 62 days, trims to max_advance_days below that", () => {
    expect(p("2026-01-01", "2026-03-05", 30)).toEqual({
      error: "range_too_long",
    });
    const r = p("2026-12-15", "2027-01-14", 14);
    expect("days" in r && r.days.length).toBe(15);
    const full = p("2026-12-15", "2027-01-14", 30);
    expect("days" in full && full.days.length).toBe(31);
  });
  it("is used by the function before any slot is generated", () => {
    const fn = read("supabase/functions/booking-availability/index.ts");
    expect(fn).toContain(
      "parseAvailabilityRange(dateFrom, dateTo, et.max_advance_days)",
    );
    expect(fn).toContain(
      'json({ error: "invalid date range", code: range.error }, 400)',
    );
  });
});

describe("booking-availability sees a lesson already running (finding 15)", () => {
  it("selects by end_at, not start_at >= windowStart", () => {
    const fn = read("supabase/functions/booking-availability/index.ts");
    expect(fn).not.toContain('.gte("start_at", windowStart)');
    expect(fn).toContain('.gt(\n          "end_at",');
  });
});

describe("booking-create (findings 6, 7, 10, 11, 12)", () => {
  const fn = read("supabase/functions/booking-create/index.ts");
  it("checks a public time with offeredSlot and against group lessons", () => {
    expect(fn).toContain(
      "await offeredSlot(supabase, et.slug, format, startISO",
    );
    expect(fn).toContain("cohortBusyForDays(cohorts ?? []");
    expect(fn).toContain('found.push("group_lesson")');
  });
  it("answers codes, not visitor text in one language", () => {
    for (const code of [
      'code: "rate_limited"',
      'code: "not_verified"',
      'code: "too_soon"',
      'code: "too_far"',
      'code: "slot_not_offered"',
    ])
      expect(fn).toContain(code);
    expect(fn).not.toContain("Cardul a mai fost folosit");
    expect(fn).not.toContain("Proba gratuită a fost deja folosită");
    expect(fn).not.toContain("Ziua nu este disponibilă");
    expect(fn).not.toContain("Lecția la centru nu se poate programa");
  });
  it("lets only the owner's forced booking overlap, and maps the guard to a conflict", () => {
    expect(fn).toContain(
      "internalCall && body.force === true && found.length > 0",
    );
    expect(fn).toContain('insErr?.code === "23P01"');
  });
});

describe("the overlap guard (finding 7)", () => {
  const sql = read(
    "supabase/migrations/20261215030000_booking_overlap_guard.sql",
  );
  it("refuses an overlapping confirmed insert, unless the row allows it", () => {
    expect(sql).toContain("BEFORE INSERT ON public.bookings");
    expect(sql).toContain("NEW.status <> 'confirmed' OR NEW.allow_overlap");
    expect(sql).toContain("b.start_at < NEW.end_at");
    expect(sql).toContain("b.end_at > NEW.start_at");
    expect(sql).toContain("ERRCODE = '23P01'");
    expect(sql).toContain("pg_advisory_xact_lock");
  });
  it("the reschedule and the calendar import can opt out", () => {
    expect(sql).toContain("p_allow_overlap boolean DEFAULT false");
    expect(read("supabase/functions/booking-manage/index.ts")).toContain(
      "p_allow_overlap: admin && body.force === true",
    );
    const cal = read("supabase/functions/_shared/calendar-reconciliation.ts");
    expect(cal.match(/allow_overlap: true/g)?.length).toBe(2);
  });
});

describe("booking-manage (findings 8, 12)", () => {
  const fn = read("supabase/functions/booking-manage/index.ts");
  it("uses gcalBusyOrNull and offeredSlot", () => {
    expect(fn).not.toContain("gcalFreebusy");
    expect(fn).toContain("gcalBusyOrNull(checkStart, checkEnd)");
    expect(fn).toContain("const outsideAvailability = !(await offeredSlot(");
    expect(fn).not.toContain("candidateSlotsForDays(");
  });
});

describe("trial-followup (finding 4)", () => {
  const fn = read("supabase/functions/trial-followup/index.ts");
  it("counts completed trials, never lost, excused or cancelled ones", () => {
    expect(fn).toContain('["confirmed", "completed"]');
    expect(fn).toContain('.in("status", [...FOLLOWUP_STATUSES])');
    expect(fn).toContain(
      '.or("trial_outcome.is.null,trial_outcome.not.in.(lost,excused)")',
    );
    expect(fn).not.toContain('.eq("status", "confirmed")');
  });
});

describe("refusals are shown in the visitor's language (findings 9, 10)", () => {
  it("maps codes in RO and EN, and unknown codes to the fallback", () => {
    expect(bookingRefusalMessage("rate_limited", "en", "x")).toBe(
      "Too many attempts in a short time. Please try again later.",
    );
    expect(bookingRefusalMessage("day_off", "ro", "x")).toMatch(/Ziua/);
    expect(bookingRefusalMessage("nope", "ro", "fallback")).toBe("fallback");
    expect(bookingRefusalMessage("toString", "ro", "fallback")).toBe(
      "fallback",
    );
    expect(bookingRefusalMessage(undefined, "en", "fallback")).toBe("fallback");
  });
  it("the scheduler never shows the server's text", () => {
    const s = read("src/components/NativeScheduler.tsx");
    expect(s).not.toContain("errPayload?.error ?? t.schedulerBookingFailed");
    expect(s).not.toContain("payload?.error ??");
    const hook = read("src/hooks/useTrialRegistration.ts");
    expect(hook).not.toContain('from "sonner"');
  });
});

describe("Bucharest dates in the scheduler (finding 14, already so)", () => {
  it("formats the range with Europe/Bucharest", () => {
    const s = read("src/components/NativeScheduler.tsx");
    expect(s).toContain('const TZ = "Europe/Bucharest";');
    expect(s).toMatch(
      /function localDateKey\(d: Date\) \{\s+const fmt = new Intl\.DateTimeFormat\("en-CA", \{\s+timeZone: TZ,/,
    );
  });
});

// ---------------------------------------------------------------------------
// trial-registration (findings 13, 16, 17), run against a fake database.

type Row = Record<string, unknown>;
function fakeDb(raceRow?: Row) {
  const rows: Row[] = [];
  const rpcs: Array<Record<string, unknown>> = [];
  const deleted: string[] = [];
  let clock = 0;
  const db = {
    rpc: async (_: string, params: Record<string, unknown>) => {
      rpcs.push(params);
      return { data: true, error: null };
    },
    from: (table: string) => {
      const filters: Array<(r: Row) => boolean> = [];
      let op: "select" | "update" | "delete" = "select";
      let patch: Row = {};
      const q = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
        ilike: (k: string, v: string) => (
          filters.push((r) => String(r[k] ?? "").toLowerCase() === v),
          q
        ),
        in: () => q,
        update: (p: Row) => ((op = "update"), (patch = p), q),
        delete: () => ((op = "delete"), q),
        insert: async (r: Row) => {
          // Another tab's row lands in the same moment, just before ours.
          if (raceRow) rows.push(raceRow);
          rows.push({
            ...r,
            created_at: `2026-12-15T10:00:0${clock++}Z`,
            payment_status: "unpaid",
            anonymized_at: null,
          });
          return { error: null };
        },
        single: async () => ({ data: run()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) =>
          Promise.resolve({ data: run(), error: null }).then(res),
      };
      const run = () => {
        if (table === "bookings") return [];
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (op === "update") hit.forEach((r) => Object.assign(r, patch));
        if (op === "delete")
          for (const r of hit) {
            deleted.push(String(r["id"]));
            rows.splice(rows.indexOf(r), 1);
          }
        return hit;
      };
      return q;
    },
  };
  return { db, rows, rpcs, deleted };
}

function handlerFor(db: unknown) {
  return loadEdgeHandler("supabase/functions/trial-registration/index.ts", {
    "https://esm.sh/@supabase/supabase-js@2.57.2": { createClient: () => db },
    "../_shared/cors.ts": { buildCorsHeaders: () => ({}) },
    "../_shared/trial-dedupe.ts": loadEdgeModule(
      "supabase/functions/_shared/trial-dedupe.ts",
      {},
    ),
    "../_shared/rate-limit.ts": loadEdgeModule(
      "supabase/functions/_shared/rate-limit.ts",
      {},
    ),
  });
}
const post = (body: Row, headers: Record<string, string> = {}) =>
  new Request("https://example.test/trial-registration", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
const base = {
  form_type: "trial",
  name: "Test Visitor",
  email: "visitor@example.test",
  phone: "+40722123456",
  format: "online",
  language: "ro",
};

describe("trial-registration", () => {
  it("without a client IP, counts in one shared bucket with a higher cap (16)", async () => {
    const { db, rpcs } = fakeDb();
    await handlerFor(db)(post(base));
    expect(rpcs[0]).toMatchObject({
      p_bucket: "registration_insert:noip",
      p_max: 60,
    });
    const other = fakeDb();
    await handlerFor(other.db)(post(base, { "x-forwarded-for": "1.2.3.4" }));
    expect(other.rpcs[0]).toMatchObject({
      p_bucket: "registration_insert:1.2.3.4",
      p_max: 10,
    });
  });

  it("keeps the older row when two tabs insert at once (17)", async () => {
    const other = {
      id: "other-tab",
      form_type: "trial",
      email: "visitor@example.test",
      lead_status: "incomplete",
      payment_status: "unpaid",
      anonymized_at: null,
      created_at: "2026-12-15T09:59:59Z",
    };
    const { db, rows, deleted } = fakeDb(other);
    const res = await (await handlerFor(db)(post(base))).json();
    expect(res.id).toBe("other-tab");
    expect(deleted).toHaveLength(1);
    expect(rows.map((r) => r["id"])).toEqual(["other-tab"]);
  });

  it("both racing requests agree on the oldest row, ties by id", () => {
    const r = (id: string, at: string) =>
      ({
        id,
        form_type: "trial",
        email: "v@x.test",
        lead_status: "incomplete",
        payment_status: "unpaid",
        created_at: at,
      }) as DedupeRow;
    const rows = [
      r("b", "2026-12-15T10:00:01Z"),
      r("a", "2026-12-15T10:00:01Z"),
      r("c", "2026-12-15T10:00:02Z"),
    ];
    expect(pickSurvivor(rows, "v@x.test", "trial", [])?.id).toBe("a");
    expect(pickSurvivor([...rows].reverse(), "v@x.test", "trial", [])?.id).toBe(
      "a",
    );
  });

  it("takes the level check's callback with notes, as 'fizic', email optional (13)", async () => {
    const { db, rows } = fakeDb();
    const res = await handlerFor(db)(
      post({
        ...base,
        form_type: "level_check",
        email: null,
        format: "fizic",
        notes: "Vrea să fie sunat pentru verificarea de nivel.",
      }),
    );
    expect(res.status).toBe(200);
    expect(rows[0]).toMatchObject({
      form_type: "level_check",
      email: null,
      format: "fizic",
      lead_status: "new",
      notes: "Vrea să fie sunat pentru verificarea de nivel.",
    });
  });

  it("still requires the email for a booking, and notes only for the level check", async () => {
    const { db } = fakeDb();
    const h = handlerFor(db);
    expect((await h(post({ ...base, email: null }))).status).toBe(400);
    expect((await h(post({ ...base, notes: "x" }))).status).toBe(400);
  });

  it("the callback form goes through the function, not a browser insert", () => {
    const page = read("src/pages/VerificareNivel.tsx");
    expect(page).not.toContain('from("registrations")');
    expect(page).toContain('invoke<{ id?: string }>("trial-registration"');
    expect(page).toContain('format: where === "physical" ? "fizic" : "online"');
  });
});
