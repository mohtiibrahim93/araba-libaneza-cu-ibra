import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  hasLessonNumberIssues,
  lessonNumberIssues,
  lessonNumbersByDate,
  lessonsHeld,
} from "@/lib/cohortProgress";
import { getCurriculum } from "@/data/curriculum";

/**
 * "Lecția 6 din 32" while the next lesson was L8 (QA, 28 Nov 2026, item 7).
 *
 * The A1 online group from 7 November, as its calendar read: L1–L4, then L6
 * on Sunday 22 Nov, L5 on Saturday 28 Nov (a moved lesson that kept its old
 * number), and L8 on Sunday 29 Nov — no L7. The counter took the highest
 * number held, 6. It now counts the lessons held and numbers them by date.
 */
const lesson = (id: string, n: number, start: string, minutes = 90) => ({
  id,
  lesson_number: n,
  starts_at: start,
  ends_at: new Date(Date.parse(start) + minutes * 60_000).toISOString(),
});
const group = [
  lesson("a", 1, "2026-11-07T12:00:00Z"),
  lesson("b", 2, "2026-11-08T13:00:00Z"),
  lesson("c", 3, "2026-11-14T12:00:00Z"),
  lesson("d", 4, "2026-11-15T13:00:00Z"),
  lesson("e", 6, "2026-11-22T13:30:00Z"),
  lesson("f", 5, "2026-11-28T13:00:00Z"),
  lesson("g", 8, "2026-11-29T12:30:00Z"),
];
const at = (iso: string) => Date.parse(iso);

describe("the public lesson counter", () => {
  it("counts the lessons held, whatever their titles", () => {
    // The evening of 28 Nov, when QA looked: six held, the seventh next.
    expect(lessonsHeld(group, at("2026-11-28T21:30:00Z"))).toBe(6);
    expect(lessonsHeld(group, at("2026-11-30T09:00:00Z"))).toBe(7);
    // A lesson in progress is not held yet.
    expect(lessonsHeld(group, at("2026-11-29T13:00:00Z"))).toBe(6);
  });

  it("numbers the lessons in date order, so the next one is the seventh", () => {
    const n = lessonNumbersByDate(group);
    expect(n.get("e")).toBe(5);
    expect(n.get("f")).toBe(6);
    expect(n.get("g")).toBe(7);
  });

  it("agrees with the titles when they are in order", () => {
    const tidy = group
      .slice(0, 4)
      .concat(lesson("x", 5, "2026-11-21T12:00:00Z"));
    expect(lessonsHeld(tidy, at("2026-12-01T00:00:00Z"))).toBe(5);
    expect(
      [...lessonNumbersByDate(tidy).entries()].every(
        ([id, n]) => tidy.find((s) => s.id === id)!.lesson_number === n,
      ),
    ).toBe(true);
    expect(hasLessonNumberIssues(lessonNumberIssues(tidy))).toBe(false);
  });

  it("is what the running groups show", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/components/RunningGroups.tsx"),
      "utf8",
    );
    expect(src).toContain("const done = lessonsHeld(mine, now);");
    expect(src).toContain("const numbers = lessonNumbersByDate(mine);");
    expect(src).not.toContain("Math.max(m, s.lesson_number)");
    expect(src).not.toMatch(/`L\$\{s\.lesson_number\}`/);
  });
});

describe("the admin warning about the calendar's titles", () => {
  it("names the lesson out of order and the missing one", () => {
    const issues = lessonNumberIssues(group);
    expect(issues.outOfOrder).toEqual([
      { number: 5, startsAt: "2026-11-28T13:00:00Z", after: 6 },
    ]);
    expect(issues.missing).toEqual([7]);
    expect(issues.duplicates).toEqual([]);
    expect(hasLessonNumberIssues(issues)).toBe(true);
  });

  it("names a number used twice, and lessons missing from the start", () => {
    const twice = [
      lesson("a", 2, "2026-11-07T12:00:00Z"),
      lesson("b", 3, "2026-11-08T12:00:00Z"),
      lesson("c", 3, "2026-11-09T12:00:00Z"),
    ];
    const issues = lessonNumberIssues(twice);
    expect(issues.duplicates).toEqual([3]);
    expect(issues.missing).toEqual([1]);
    expect(issues.outOfOrder).toEqual([]);
  });

  it("shows on the admin's group lessons, after every sync", () => {
    const admin = readFileSync(
      resolve(process.cwd(), "src/components/admin/CohortSessionsAdmin.tsx"),
      "utf8",
    );
    expect(admin).toContain('.from("cohort_sessions")');
    expect(admin).toContain("lessonNumberIssues(");
    expect(admin).toContain("}, [rows]);");
    for (const s of [
      "Numerele lecțiilor din calendar nu se potrivesc cu datele.",
      "vine după",
      "Același număr la mai multe lecții",
      "Nicio lecție cu numărul",
      "Corectează titlurile în Google Calendar",
    ])
      expect(admin.replace(/\s+/g, " ")).toContain(s);
  });
});

describe("the A1 page's online line (QA item 10)", () => {
  it("no longer calls groups already running 'new'", () => {
    const ro = getCurriculum("ro").find((l) => l.id === "a1")!;
    const en = getCurriculum("en").find((l) => l.id === "a1")!;
    expect(ro.schedule?.join(" ")).not.toMatch(/grupe noi/i);
    expect(en.schedule?.join(" ")).not.toMatch(/new groups/i);
    expect(ro.schedule).toContain("Online: grupe în română și în engleză");
    expect(en.schedule).toContain(
      "Online: groups taught in Romanian and in English",
    );
  });
});
