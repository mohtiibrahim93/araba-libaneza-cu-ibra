import { useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { WHATSAPP_CONTACT_URL } from "@/lib/social";
import { groupMonthlyPrice } from "@/lib/pricing";
import { lessonNumbersByDate, lessonsHeld } from "@/lib/cohortProgress";
import {
  canStillJoin,
  catchUpFee,
  joinClosesAfter,
} from "../../supabase/functions/_shared/cohort-sessions";
import {
  groupNumberFromTitle,
  groupTitle,
  isRunningCohort,
  startLabel,
} from "@/lib/runningGroupTitle";

/**
 * "Grupe în desfășurare" on a level page (October 2026).
 *
 * A running group's progress, from cohort_sessions — the owner's own calendar,
 * synced in the admin (course length from cohort_calendar): which lesson it is on, the next dates, and the whole
 * calendar on request. Only dates and lesson numbers are public; no names, no
 * meeting links.
 *
 * And whether someone can still join (the owner's rule): on request, until the
 * end of month 2 on a 4-month course, and until 4 months have been missed on a
 * longer course. Catch-up is 200 lei for at most 4 missed lessons, otherwise
 * that group's monthly price per month started, with as much time with Ibra as
 * the catch-up needs.
 *
 * Renders nothing until there is something true to show.
 */
interface Session {
  id: string;
  cohort_id: string;
  lesson_number: number;
  starts_at: string;
  ends_at: string;
}
interface RunningCohort {
  id: string;
  level: string | null;
  format: string | null;
  status: string;
  start_date: string;
  teaching_language: string;
  /** The group's own monthly price, when it differs from the list. */
  price_lei: number | null;
  cohort_calendar:
    | { total_lessons: number; calendar_title: string }
    | Array<{ total_lessons: number; calendar_title: string }>
    | null;
  schedule_label_ro: string | null;
  schedule_label_en: string | null;
}

// Newer than the generated Supabase types; both are public reads (RLS).
type Untyped = {
  from: (t: string) => {
    select: (c: string) => {
      eq: (
        k: string,
        v: string,
      ) => {
        order: (
          k: string,
          o: { ascending: boolean },
        ) => Promise<{ data: RunningCohort[] | null; error: unknown }>;
      };
      in: (
        k: string,
        v: string[],
      ) => {
        order: (
          k: string,
          o: { ascending: boolean },
        ) => Promise<{ data: Session[] | null; error: unknown }>;
      };
    };
  };
};
const db = () => supabase as unknown as Untyped;

const TZ = "Europe/Bucharest";

const COPY = {
  ro: {
    title: "Grupe în desfășurare",
    lead: "Unde a ajuns fiecare grupă, din calendarul lui Ibra.",
    online: "Online",
    fizic: "Fizic",
    langRo: "română",
    langEn: "engleză",
    group: (n: number) => `grupa ${n}`,
    since: (d: string) => `din ${d}`,
    lessonOf: (n: number, t: number) => `Lecția ${n} din ${t}`,
    next: "Următoarele lecții",
    all: "Calendarul complet",
    hide: "Ascunde calendarul",
    joinOpen: (last: number, done: number, fee: string, monthly: string) =>
      done <= 0
        ? `Te mai poți alătura până la lecția ${last}, la cerere.`
        : `Te mai poți alătura până la lecția ${last}, la cerere. Ai pierdut ${done} lecții: recuperarea costă ${fee} lei (200 lei pentru cel mult 4 lecții, apoi ${monthly} lei pe fiecare lună începută). Recuperăm împreună, cât timp e nevoie.`,
    joinCta: "Scrie-i lui Ibra",
    joinClosed:
      "Grupa a trecut de lecția la care se mai poate intra. Te așteptăm la următoarea grupă.",
  },
  en: {
    title: "Groups in progress",
    lead: "Where each group has got to, from Ibra's calendar.",
    online: "Online",
    fizic: "In person",
    langRo: "Romanian",
    langEn: "English",
    group: (n: number) => `Group ${n}`,
    since: (d: string) => `since ${d}`,
    lessonOf: (n: number, t: number) => `Lesson ${n} of ${t}`,
    next: "Next lessons",
    all: "Full calendar",
    hide: "Hide calendar",
    joinOpen: (last: number, done: number, fee: string, monthly: string) =>
      done <= 0
        ? `You can still join until lesson ${last}, on request.`
        : `You can still join until lesson ${last}, on request. You have missed ${done} lessons: the catch-up costs ${fee} lei (200 lei for at most 4 lessons, then ${monthly} lei for each month started). We catch up together for as long as it takes.`,
    joinCta: "Message Ibra",
    joinClosed:
      "This group is past the lesson where you can still join. See you in the next group.",
  },
} as const;

const RunningGroups = ({
  level,
  defaultTotal,
  className = "",
}: {
  level: string;
  defaultTotal: number;
  className?: string;
}) => {
  const { lang } = useI18n();
  const c = COPY[lang];
  const [cohorts, setCohorts] = useState<RunningCohort[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // All cohorts of the level; the public group number comes from the
      // admin/calendar name ("… Grupa 2"), so it matches what the owner
      // calls the group. Groups whose name has no number show none.
      const { data: all, error } = await db()
        .from("group_cohorts")
        .select(
          "id, level, format, status, start_date, teaching_language, price_lei, schedule_label_ro, schedule_label_en, cohort_calendar(total_lessons, calendar_title)",
        )
        .eq("level", level)
        .order("start_date", { ascending: true });
      if (error || !all?.length || cancelled) return;
      const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
      const cs = all.filter((g) =>
        isRunningCohort(g.status, g.start_date, today),
      );
      if (!cs.length || cancelled) return;
      const { data: ss } = await db()
        .from("cohort_sessions")
        .select("id, cohort_id, lesson_number, starts_at, ends_at")
        .in(
          "cohort_id",
          cs.map((x) => x.id),
        )
        .order("starts_at", { ascending: true });
      if (cancelled) return;
      setCohorts(all);
      setSessions(ss ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [level]);

  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const shown = cohorts.filter(
    (g) =>
      isRunningCohort(g.status, g.start_date, today) &&
    sessions.some((s) => s.cohort_id === g.id),
  );
  if (shown.length === 0) return null;

  const now = Date.now();
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "ro-RO", {
      timeZone: TZ,
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  const hour = (iso: string) =>
    new Date(iso).toLocaleTimeString(lang === "en" ? "en-GB" : "ro-RO", {
      timeZone: TZ,
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <section
      className={`rounded-3xl border border-[#E7E1D6] bg-card p-6 sm:p-8 dark:border-border ${className}`}
    >
      <h2 className="font-display text-2xl font-bold text-foreground">
        {c.title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{c.lead}</p>
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        {shown.map((g) => {
          const mine = sessions.filter((s) => s.cohort_id === g.id);
          // Lessons held, counted, and each lesson numbered by date — not
          // the highest title number held, which stopped at "6 din 32" with
          // L8 next when a moved lesson kept its old number (QA, 28 Nov
          // 2026; src/lib/cohortProgress.ts).
          const done = lessonsHeld(mine, now);
          const numbers = lessonNumbersByDate(mine);
          const link = Array.isArray(g.cohort_calendar)
            ? g.cohort_calendar[0]
            : g.cohort_calendar;
          const total = link?.total_lessons ?? defaultTotal;
          const upcoming = mine.filter((s) => Date.parse(s.ends_at) > now);
          const pct = Math.min(100, Math.round((done / total) * 100));
          const label =
            lang === "en" ? g.schedule_label_en : g.schedule_label_ro;
          const joinable = canStillJoin(done, total);
          const groupNo = groupNumberFromTitle(link?.calendar_title ?? null);
          return (
            <article
              key={g.id}
              className="flex flex-col gap-4 rounded-2xl bg-cream p-5"
            >
              <div>
                <p className="font-semibold text-foreground">
                  {groupTitle([
                    level,
                    g.format === "online" ? c.online : c.fizic,
                    g.teaching_language === "en" ? c.langEn : c.langRo,
                    groupNo !== null ? c.group(groupNo) : null,
                    c.since(startLabel(g.start_date, lang)),
                  ])}
                </p>
                {label && (
                  <p className="text-sm text-muted-foreground">{label}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <div
                  className="h-2.5 overflow-hidden rounded-full bg-[#E7E1D6]"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuenow={done}
                  aria-label={c.lessonOf(done, total)}
                >
                  <div
                    className="h-full rounded-full bg-brand-green"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="font-display text-lg font-bold text-foreground">
                  {c.lessonOf(done, total)}
                </p>
              </div>

              {upcoming.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    {c.next}
                  </p>
                  <ul className="space-y-1 text-sm text-foreground">
                    {upcoming.slice(0, 4).map((s) => (
                      <li
                        key={s.id}
                        className="flex justify-between gap-3 tabular-nums"
                      >
                        <span>
                          {day(s.starts_at)} · {hour(s.starts_at)}
                        </span>
                        <span className="text-muted-foreground">
                          L{numbers.get(s.id) ?? s.lesson_number}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                type="button"
                onClick={() => setOpen(open === g.id ? null : g.id)}
                aria-expanded={open === g.id}
                className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold text-brand-green hover:underline"
              >
                <CalendarDays className="h-4 w-4" aria-hidden />{" "}
                {open === g.id ? c.hide : c.all}
              </button>
              {open === g.id && (
                <LessonCalendar
                  sessions={mine}
                  numbers={numbers}
                  lang={lang}
                  now={now}
                />
              )}

              <div className="border-t border-[#E7E1D6] pt-4 text-sm dark:border-border">
                {joinable ? (
                  <>
                    <p className="text-foreground/85">
                      {c.joinOpen(
                        joinClosesAfter(total),
                        done,
                        catchUpFee(
                          done,
                          groupMonthlyPrice(g.level, g.format, g.price_lei),
                        ).toLocaleString(lang === "en" ? "en-GB" : "ro-RO"),
                        groupMonthlyPrice(
                          g.level,
                          g.format,
                          g.price_lei,
                        ).toLocaleString(lang === "en" ? "en-GB" : "ro-RO"),
                      )}
                    </p>
                    <a
                      href={WHATSAPP_CONTACT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-green px-4 font-semibold text-white hover:opacity-90"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden />{" "}
                      {c.joinCta}
                    </a>
                  </>
                ) : (
                  <p className="text-muted-foreground">{c.joinClosed}</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

/** Local (Bucharest) YYYY-MM-DD of an instant. */
const dayKey = (iso: string | number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));

/**
 * The group's lessons on a month calendar: held ones in red, the ones still to
 * come in green. A lesson turns red once it has ended, so the calendar fills in
 * by itself as the course goes on. Colour is never the only signal: held
 * lessons also carry a tick.
 */
const LessonCalendar = ({
  sessions,
  numbers,
  lang,
  now,
}: {
  sessions: Session[];
  /** Each lesson's number in date order (lessonNumbersByDate). */
  numbers: Map<string, number>;
  lang: "ro" | "en";
  now: number;
}) => {
  const label = (s: Session) => `L${numbers.get(s.id) ?? s.lesson_number}`;
  const todayKey = dayKey(now);
  const [y0, m0] = todayKey.split("-").map(Number) as [number, number];
  const [offset, setOffset] = useState(0);
  const first = new Date(Date.UTC(y0, m0 - 1 + offset, 1, 12));
  const year = first.getUTCFullYear();
  const month = first.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0, 12)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const byDay = new Map<string, Session[]>();
  for (const s of sessions) {
    const k = dayKey(s.starts_at);
    byDay.set(k, [...(byDay.get(k) ?? []), s]);
  }
  const months = sessions.map((s) => dayKey(s.starts_at).slice(0, 7)).sort();
  const thisMonth = `${year}-${String(month + 1).padStart(2, "0")}`;
  const canPrev = months.length > 0 && months[0]! < thisMonth;
  const canNext = months.length > 0 && months[months.length - 1]! > thisMonth;
  const title = first.toLocaleDateString(lang === "en" ? "en-GB" : "ro-RO", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const names =
    lang === "en"
      ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
      : ["Lu", "Ma", "Mi", "Jo", "Vi", "Sâ", "Du"];
  const t =
    lang === "en"
      ? {
          prev: "Previous month",
          next: "Next month",
          done: "Held",
          todo: "Coming up",
          today: "Today",
        }
      : {
          prev: "Luna trecută",
          next: "Luna viitoare",
          done: "Făcută",
          todo: "Urmează",
          today: "Azi",
        };

  return (
    <div className="rounded-2xl border border-[#E7E1D6] bg-card p-3 sm:p-4 dark:border-border">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setOffset((o) => o - 1)}
          disabled={!canPrev}
          aria-label={t.prev}
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-muted disabled:opacity-30"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <p className="font-semibold capitalize text-foreground">{title}</p>
        <button
          type="button"
          onClick={() => setOffset((o) => o + 1)}
          disabled={!canNext}
          aria-label={t.next}
          className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-muted disabled:opacity-30"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {names.map((n) => (
          <span key={n} className="pb-1 font-semibold text-muted-foreground">
            {n}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const d = i + 1;
          const k = `${thisMonth}-${String(d).padStart(2, "0")}`;
          const lessons = byDay.get(k) ?? [];
          const held =
            lessons.length > 0 &&
            lessons.every((s) => Date.parse(s.ends_at) <= now);
          const isToday = k === todayKey;
          return (
            <span
              key={k}
              className={`flex min-h-11 flex-col items-center justify-center rounded-lg leading-tight ${
                lessons.length
                  ? held
                    ? "bg-primary font-semibold text-primary-foreground"
                    : "bg-brand-green font-semibold text-white"
                  : "text-foreground"
              } ${isToday ? "ring-2 ring-foreground ring-offset-1" : ""}`}
              title={lessons.map(label).join(", ") || undefined}
            >
              <span className="flex items-center gap-0.5">
                {held && <Check className="h-3 w-3" aria-hidden />}
                {d}
              </span>
              {lessons.length > 0 && (
                <span className="text-[10px] font-medium opacity-90">
                  {lessons.map(label).join(" ")}
                </span>
              )}
            </span>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="flex h-4 w-4 items-center justify-center rounded bg-primary text-primary-foreground">
            <Check className="h-3 w-3" aria-hidden />
          </span>
          {t.done}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded bg-brand-green" /> {t.todo}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-4 w-4 rounded ring-2 ring-foreground" /> {t.today}
        </span>
      </div>
    </div>
  );
};

export default RunningGroups;
