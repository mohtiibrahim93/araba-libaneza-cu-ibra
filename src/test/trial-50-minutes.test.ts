import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadEdgeModule } from "./helpers/edge-handler";

// The free trial lesson lasts 50 minutes (owner, 29 Nov 2026): it starts on
// the hour, 50 minutes of lesson, 10 minutes free before the next one.

const booking = loadEdgeModule("supabase/functions/_shared/booking.ts", {}) as {
  candidateSlotsForDays: (
    days: Array<{ y: number; m: number; d: number }>,
    rules: Array<{ weekday: number; start_time: string; end_time: string }>,
    durationMin: number,
    stepMin?: number,
  ) => string[];
  slotStepFor: (et: { slot_step_min?: number | null }) => number;
};

const read = (p: string) => readFileSync(p, "utf8");
// 2027-01-04 is a Monday (weekday 1).
const monday = [{ y: 2027, m: 1, d: 4 }];
const rules = [{ weekday: 1, start_time: "09:00", end_time: "18:00" }];
const bucharest = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Bucharest",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));

describe("slot_step_min", () => {
  it("falls back to 30 minutes when the event type has none", () => {
    expect(booking.slotStepFor({})).toBe(30);
    expect(booking.slotStepFor({ slot_step_min: null })).toBe(30);
    expect(booking.slotStepFor({ slot_step_min: 0 })).toBe(30);
    expect(booking.slotStepFor({ slot_step_min: 60 })).toBe(60);
  });

  it("offers the trial on the hour, 9:00 to 17:00, and never at 17:30", () => {
    const slots = booking
      .candidateSlotsForDays(
        monday,
        rules,
        50,
        booking.slotStepFor({ slot_step_min: 60 }),
      )
      .map(bucharest);
    expect(slots).toEqual([
      "09:00",
      "10:00",
      "11:00",
      "12:00",
      "13:00",
      "14:00",
      "15:00",
      "16:00",
      "17:00",
    ]);
    expect(slots).not.toContain("17:30");
  });

  it("keeps the 30-minute grid for the other lesson types", () => {
    const slots = booking
      .candidateSlotsForDays(monday, rules, 60, booking.slotStepFor({}))
      .map(bucharest);
    expect(slots.slice(0, 3)).toEqual(["09:00", "09:30", "10:00"]);
    expect(slots.at(-1)).toBe("17:00");
  });

  it("a trial at 9:00 and one at 10:00 do not conflict (buffers 0 and 10)", () => {
    const min = 60_000;
    const first = { start: Date.parse("2027-01-04T09:00:00Z"), dur: 50 };
    const next = Date.parse("2027-01-04T10:00:00Z");
    // booking-availability: the booked lesson blocks [start - before, end + after].
    const busyStart = first.start - 0 * min;
    const busyEnd = first.start + first.dur * min + 10 * min;
    const wantStart = next - 0 * min;
    const wantEnd = next + 50 * min + 10 * min;
    expect(wantStart < busyEnd && busyStart < wantEnd).toBe(false);
  });

  it("every function that lists or validates slots passes the step", () => {
    for (const f of [
      "supabase/functions/booking-availability/index.ts",
      "supabase/functions/_shared/booking.ts",
    ])
      expect(read(f)).toContain("slotStepFor(et)");
    // booking-create and booking-manage validate through offeredSlot (in
    // _shared/booking.ts), so they pass the step through it.
    for (const f of [
      "supabase/functions/booking-create/index.ts",
      "supabase/functions/booking-manage/index.ts",
    ])
      expect(read(f)).toContain("await offeredSlot(");
    expect(read("supabase/functions/_shared/booking.ts")).toContain(
      "slot_step_min,min_notice_hours",
    );
  });
});

describe("migration 20261129130000_trial_50_minutes", () => {
  const sql = read("supabase/migrations/20261129130000_trial_50_minutes.sql");
  it("adds the step column and moves only the trial row", () => {
    expect(sql).toContain("add column if not exists slot_step_min integer");
    expect(sql).toContain("slot_step_min > 0 and slot_step_min <= 240");
    expect(sql).toContain("duration_min = 50");
    expect(sql).toContain("buffer_before_min = 0");
    expect(sql).toContain("buffer_after_min = 10");
    expect(sql).toContain("slot_step_min = 60");
    expect(sql).toContain("O lecție introductivă de 50 de minute, gratuită.");
    expect(sql).toContain("A free 50-minute introductory lesson.");
    expect(sql).toMatch(/where slug = 'trial';/);
    expect(sql).not.toContain("verificare-nivel'\n");
  });
});

describe("the trial is 50 minutes in the copy", () => {
  const files = [
    "src/lib/i18n.tsx",
    "src/lib/seoHead.ts",
    "src/lib/pageMeta.ts",
    "src/lib/pageFinder.ts",
    "src/lib/blogSeedBodies.ts",
    "src/data/faq.ts",
    "src/pages/Trial.tsx",
    "src/pages/Preturi.tsx",
    "src/components/booking/BookingLanding.tsx",
    "src/components/seo/LandingLayout.tsx",
    "src/pages/en/EnLandingLayout.tsx",
    "src/pages/en/Faq.tsx",
    "src/pages/en/ArabicTutor.tsx",
    "src/pages/en/BestArabicCourse.tsx",
    "src/pages/seo/MeditatiiAraba.tsx",
    "src/pages/seo/IntrebariFrecvente.tsx",
    "src/pages/seo/CursuriAraba.tsx",
    "src/pages/blog/CulturaLibaneza.tsx",
    "src/pages/blog/CumAlegiProfesor.tsx",
    "scripts/seoPrerender.ts",
    "public/llms.txt",
    "src/lib/email-templates/arabizi-cheat-sheet.tsx",
    "supabase/functions/_shared/transactional-email-templates/arabizi-cheat-sheet.tsx",
  ];
  it.each(files)("%s never says the trial is 30 minutes", (file) => {
    // The level check ("up to 30 minutes") legitimately keeps 30.
    const bad = read(file)
      .split("\n")
      .filter((l) => !/up to 30|până la 30/i.test(l))
      .filter((l) => /\b30(-| )(min|de minute|minutes?)\b/i.test(l))
      .filter((l) =>
        /(probă|proba|trial|gratuit|free|0 lei|profesor nativ)/i.test(l),
      );
    expect(bad).toEqual([]);
  });
});
