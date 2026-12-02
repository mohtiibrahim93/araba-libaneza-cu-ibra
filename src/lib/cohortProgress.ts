/**
 * How far a running group has got, from its lessons in the calendar
 * (cohort_sessions, synced from the owner's Google Calendar).
 *
 * QA, 28 Nov 2026: the A1 online group from 7 November showed "Lecția 6 din
 * 32" while its next lesson was L8. Its calendar read L1, L2, L3, L4, then L6
 * (Sunday 22 Nov), L5 (Saturday 28 Nov) and L8 (Sunday 29 Nov): a lesson moved
 * to a later Saturday kept its old number, and no event is titled L7. The
 * counter took the highest lesson number already held, so it stopped at 6.
 *
 * The rule now: a lesson is held once it has ended, and the group is on the
 * number of lessons held, counted in date order. The calendar's titles only
 * name the lessons; their order is the dates', which is what actually
 * happened. On 28 Nov that group had held six lessons and its next one was its
 * seventh, whatever the titles say; the public page numbers it L7. Counting is
 * also what the catch-up rule needs: the lessons someone joining has missed.
 *
 * The titles still matter to the owner, so the admin warns when they are out
 * of date order, repeated, or have a gap (lessonNumberIssues), to fix them in
 * Google Calendar.
 */

export interface CohortSessionLike {
  id?: string;
  lesson_number: number;
  starts_at: string;
  ends_at?: string;
}

const byDate = <T extends CohortSessionLike>(a: T, b: T) =>
  Date.parse(a.starts_at) - Date.parse(b.starts_at) ||
  a.lesson_number - b.lesson_number;

/** Lessons that have ended by `now` (ms). One without an end counts from its start. */
export function lessonsHeld(
  sessions: CohortSessionLike[],
  now: number,
): number {
  return sessions.filter((s) => Date.parse(s.ends_at ?? s.starts_at) <= now)
    .length;
}

/**
 * Each lesson's public number: its place among the group's lessons, in date
 * order (1, 2, 3…). Keyed by id, or by start time when there is no id.
 */
export function lessonNumbersByDate(
  sessions: CohortSessionLike[],
): Map<string, number> {
  const numbers = new Map<string, number>();
  [...sessions].sort(byDate).forEach((s, i) => {
    numbers.set(s.id ?? s.starts_at, i + 1);
  });
  return numbers;
}

export interface LessonNumberIssues {
  /** A lesson dated after a lesson with a higher number ("L5" after "L6"). */
  outOfOrder: Array<{ number: number; startsAt: string; after: number }>;
  /** Numbers used by more than one lesson. */
  duplicates: number[];
  /** Numbers missing from L1 to the last lesson: the count would be short. */
  missing: number[];
}

/** What is wrong with a group's lesson titles, if anything. */
export function lessonNumberIssues(
  sessions: CohortSessionLike[],
): LessonNumberIssues {
  const sorted = [...sessions].sort(byDate);
  const outOfOrder: LessonNumberIssues["outOfOrder"] = [];
  let highest = 0;
  for (const s of sorted) {
    if (s.lesson_number < highest)
      outOfOrder.push({
        number: s.lesson_number,
        startsAt: s.starts_at,
        after: highest,
      });
    highest = Math.max(highest, s.lesson_number);
  }
  const counts = new Map<number, number>();
  for (const s of sessions)
    counts.set(s.lesson_number, (counts.get(s.lesson_number) ?? 0) + 1);
  const duplicates = [...counts]
    .filter(([, n]) => n > 1)
    .map(([k]) => k)
    .sort((a, b) => a - b);
  const numbers = [...counts.keys()];
  const missing: number[] = [];
  if (numbers.length) {
    const hi = Math.max(...numbers);
    for (let n = 1; n <= hi; n++) if (!counts.has(n)) missing.push(n);
  }
  return { outOfOrder, duplicates, missing };
}

/** True when the titles need fixing. */
export function hasLessonNumberIssues(issues: LessonNumberIssues): boolean {
  return (
    issues.outOfOrder.length > 0 ||
    issues.duplicates.length > 0 ||
    issues.missing.length > 0
  );
}
