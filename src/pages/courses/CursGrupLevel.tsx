import { isOpenLevel } from "@/lib/openLevels";
import GroupStartRule from "@/components/GroupStartRule";
import FormingGroups from "@/components/courses/FormingGroups";
import { useMemo } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Link } from "@/lib/router-compat";
import {
  ChevronRight,
  MessageCircle,
  CheckCircle2,
  BookOpen,
  Clock,
  GraduationCap,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import WhatsAppButton from "@/components/WhatsAppButton";
import ScrollToTop from "@/components/ScrollToTop";
import RegistrationFormSection from "@/components/RegistrationFormSection";
import NotifyMeForm from "@/components/NotifyMeForm";
import { useGroupCohorts } from "@/hooks/useGroupCohorts";
import RunningGroups from "@/components/RunningGroups";
import { WHATSAPP_CONTACT_URL } from "@/lib/social";
import {
  courseMonths,
  joinClosesAfter,
  lastJoinableMonth,
} from "../../../supabase/functions/_shared/cohort-sessions";
import { useI18n } from "@/lib/i18n";
import { getCurriculum } from "@/data/curriculum";
import { ONLINE_PRICES, physicalPrice, formatLei } from "@/lib/pricing";
import {
  COURSE_PROVIDER,
  GROUP_WEEKLY_WORKLOAD,
  courseInstances,
  groupMonthlyOffers,
} from "@/lib/courseSchema";
import type { LevelType } from "@/components/RegistrationForm/types";
import posterA1Fizic from "@/assets/poster-a1-fizic-sep2026.webp";
import posterA1Online from "@/assets/poster-a1-online.webp.asset.json";
import posterA2Fizic from "@/assets/poster-a2-fizic-sep2026.webp";

// Posters of the groups already running at each level. `started` marks a group
// that can no longer be joined: its poster stays on the page under "în
// desfășurare" rather than advertising a start date that has passed. Whether a
// format can be joined is read from the open cohorts in the database, not from
// this list.
type PosterFormat = "online" | "fizic";
const LEVEL_POSTERS: Partial<
  Record<
    string,
    { src: string; alt: string; format: PosterFormat; started?: boolean }[]
  >
> = {
  a1: [
    {
      src: posterA1Fizic,
      alt: "Poster curs A1 de arabă libaneză, fizic la Raduga Creative Center — start miercuri, 2 septembrie 2026 · lecții luni și miercuri, 19:00–20:30, Strada Icoanei 80",
      format: "fizic",
      started: true,
    },
    {
      src: posterA1Online.url,
      alt: "Poster A1 online — sâmbătă 12:00–13:30 și duminică 17:30–19:00",
      format: "online",
      started: true,
    },
  ],
  a2: [
    {
      src: posterA2Fizic,
      alt: "Poster curs A2 de arabă libaneză, fizic la Raduga Creative Center — start marți, 1 septembrie 2026 · lecții marți și joi, 19:00–20:30, Strada Icoanei 80",
      format: "fizic",
      started: true,
    },
  ],
};

const BASE_URL = "https://centruldearabalibaneza.com";
const WHATSAPP_URL = "https://wa.me/40763124514";
const VALID = ["a1", "a2", "b1", "b2", "c1", "c2"] as const;

/**
 * True for a level this page exists for (any casing). The route's beforeLoad
 * answers anything else with a 301 to the group hub, on the server.
 */
export const isGroupLevel = (level: string) =>
  (VALID as readonly string[]).includes(level.toLowerCase());
const isAvailable = (level: LevelType) => isOpenLevel(level);

const CursGrupLevel = () => {
  const { t, lang } = useI18n();
  const { level } = useParams({ strict: false });
  const slug = (level || "").toLowerCase();
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const modeParam = search.mod ?? null;
  const paramFormat: PosterFormat | null =
    modeParam === "online" || modeParam === "fizic" ? modeParam : null;

  // Hooks must run on every render (before any early return) so the hook
  // order stays stable. Otherwise navigating from a valid level to an invalid
  // one while this route stays mounted throws "rendered fewer hooks than
  // expected" and blanks the whole app.
  const curriculum = useMemo(
    () => getCurriculum(lang).find((l) => l.id === slug),
    [lang, slug],
  );
  // Groups at this level still open to join, in every teaching language.
  const { cohorts: openCohorts, loading: cohortsLoading } = useGroupCohorts(
    "group",
    slug.toUpperCase(),
    null,
    null,
  );

  // Unknown levels never render: the route 301s them to the hub first.
  if (!isGroupLevel(slug) || !curriculum) return null;
  const upperLevel = slug.toUpperCase() as LevelType;
  const online = ONLINE_PRICES.groupMonthly[upperLevel];
  const fizic = physicalPrice(online);
  const available = isAvailable(upperLevel);

  // Format toggle. A format is offered when it has a poster (a running group)
  // or an open cohort; the default is the first format someone can join.
  const posters = LEVEL_POSTERS[slug] || [];
  const openIn = (fmt: PosterFormat) =>
    openCohorts.some((c) => !c.format || c.format === fmt);
  const openFormats = (["online", "fizic"] as PosterFormat[]).filter(openIn);
  const availableFormats: PosterFormat[] = Array.from(
    new Set([...posters.map((p) => p.format), ...openFormats]),
  );
  const selectedFormat: PosterFormat =
    paramFormat && availableFormats.includes(paramFormat)
      ? paramFormat
      : (openFormats[0] ?? availableFormats[0] ?? "fizic");
  const poster = posters.find((p) => p.format === selectedFormat);
  // Joinable when an open cohort exists in this format. Until the cohorts
  // load (and on the server render, which has none) fall back to the poster:
  // a running group means no.
  const hasOpenGroup = cohortsLoading
    ? !poster?.started
    : openIn(selectedFormat);
  const cohortStarted = !hasOpenGroup && Boolean(poster?.started);
  const canEnrol = available && hasOpenGroup;

  const pickFormat = (fmt: PosterFormat) => {
    navigate({
      to: ".",
      search: (prev) => ({ ...prev, mod: fmt }),
      replace: true,
    });
  };

  // Still needed below, for the breadcrumb's last step.
  const canonical = `${BASE_URL}${lang === "en" ? "/en/courses/group" : "/cursuri/grup"}/${slug}`;
  // The head — including A1's keyword-optimised title, the one that carries
  // "curs araba incepatori bucuresti" — comes from the route table alone
  // (src/lib/seoHead.ts, via src/lib/levelMeta.ts). It used to be rebuilt here
  // too, and the English A1 description had already drifted from the served one.

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: t.courseBreadcrumbHome,
        item: `${BASE_URL}/`,
      },
      // /cursuri, not /#programs: a breadcrumb step should name a page, and
      // the sibling breadcrumb on /cursuri/grup already points there. A
      // fragment on the homepage made the same trail read two different ways.
      {
        "@type": "ListItem",
        position: 2,
        name: t.courseBreadcrumbCourses,
        item: `${BASE_URL}/cursuri`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: t.courseGrupH1,
        item: `${BASE_URL}/cursuri/grup`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: curriculum.title,
        item: canonical,
      },
    ],
  };

  /**
   * The level itself, as a Course.
   *
   * These six pages are the ones a search or an AI answer lands on for "curs
   * arabă A1 București", and they were the only course pages with no Course
   * markup at all — only a breadcrumb. Everything here is read from what the
   * page already shows: the curriculum module for the title, aim and workload,
   * and src/lib/pricing.ts for the monthly fee, so the markup cannot claim a
   * level or a price the page does not.
   */
  const courseJsonLd = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: curriculum.title,
    description: curriculum.objective,
    url: canonical,
    inLanguage: lang === "en" ? "en" : "ro",
    educationalLevel: `CEFR ${upperLevel}`,
    teaches: "Arabă libaneză (dialect levantin)",
    timeRequired: `PT${curriculum.hours}H`,
    numberOfCredits: curriculum.lessons,
    provider: COURSE_PROVIDER,
    offers: groupMonthlyOffers(upperLevel, canonical),
    hasCourseInstance: courseInstances({
      workload: GROUP_WEEKLY_WORKLOAD,
      repeatFrequency: "Weekly",
    }),
  };

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <script type="application/ld+json">
          {JSON.stringify(courseJsonLd)}
        </script>
        <script type="application/ld+json">
          {JSON.stringify(breadcrumbJsonLd)}
        </script>
      </Helmet>
      <Navbar />

      <main id="main-content" className="pt-16">
        {/* Breadcrumb */}
        <nav className="w-full max-w-content mx-auto px-gutter pt-6 pb-2 text-xs text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1">
            <li>
              <Link to="/" className="hover:text-foreground">
                {t.courseBreadcrumbHome}
              </Link>
            </li>
            <li aria-hidden>
              <ChevronRight className="w-3.5 h-3.5 inline -mt-0.5" />
            </li>
            <li>
              <Link to="/cursuri/grup" className="hover:text-foreground">
                {t.courseGrupH1}
              </Link>
            </li>
            <li aria-hidden>
              <ChevronRight className="w-3.5 h-3.5 inline -mt-0.5" />
            </li>
            <li className="text-foreground font-medium" aria-current="page">
              {upperLevel}
            </li>
          </ol>
        </nav>

        {/* Hero */}
        <section className="w-full max-w-content mx-auto px-gutter pt-4 pb-8">
          {/* Label and heading in the homepage's style. */}
          <span className="mb-2 block text-sm font-bold uppercase tracking-[0.1em] text-foreground">
            {lang === "en" ? "Group course" : "Curs de grup"} · CEFR{" "}
            {upperLevel}
          </span>
          <h1 className="font-display text-display-xl font-bold tracking-tight text-foreground mb-4">
            {curriculum.title}
          </h1>
          <p className="text-lg text-muted-foreground leading-relaxed max-w-3xl mb-8">
            {curriculum.objective}
          </p>

          {/* One summary card: what the level is, when it runs, what it costs,
              and the way to the form. These used to be three small boxes, a
              schedule block and a price pill, one under the other. */}
          <div className="grid gap-6 rounded-3xl border border-hairline bg-card p-6 sm:p-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] dark:border-border">
            <div>
              <dl className="flex flex-wrap gap-x-10 gap-y-4">
                <div>
                  <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <BookOpen className="w-4 h-4" aria-hidden="true" />{" "}
                    {t.levelPageStatLessons}
                  </dt>
                  <dd className="font-display text-3xl font-bold text-foreground">
                    {curriculum.lessons}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Clock className="w-4 h-4" aria-hidden="true" />{" "}
                    {t.levelPageStatHours}
                  </dt>
                  <dd className="font-display text-3xl font-bold text-foreground">
                    {curriculum.hours}
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <GraduationCap className="w-4 h-4" aria-hidden="true" />{" "}
                    {t.levelPageStatTrack}
                  </dt>
                  <dd className="pt-2 font-semibold text-foreground">
                    {curriculum.trackLabel}
                  </dd>
                </div>
              </dl>

              {curriculum.schedule && (
                <div className="mt-6 border-t border-hairline pt-5 dark:border-border">
                  <span className="text-sm font-bold uppercase tracking-[0.1em] text-foreground">
                    {t.levelPageScheduleLabel}
                  </span>
                  {curriculum.schedule.map((line, i) => (
                    <p
                      key={i}
                      className="text-[15px] text-foreground/85 mt-1.5"
                    >
                      {line}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between gap-5 rounded-2xl bg-cream p-6">
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
                <span>
                  <span className="block text-sm text-muted-foreground">
                    {t.priceOnlineShort}
                  </span>
                  <span className="font-display text-3xl font-bold text-foreground">
                    {formatLei(online, lang)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {" "}
                    {t.priceLeiPerMonth}
                  </span>
                </span>
                <span>
                  <span className="block text-sm text-muted-foreground">
                    {t.priceFizicShort}
                  </span>
                  <span className="font-display text-3xl font-bold text-foreground">
                    {formatLei(fizic, lang)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {" "}
                    {t.priceLeiPerMonth}
                  </span>
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {t.priceSurchargeNote}
              </p>
              <div className="flex flex-wrap gap-3">
                <a
                  href="#register"
                  className="inline-flex h-12 items-center justify-center rounded-xl bg-primary px-6 font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  {lang === "en" ? "Sign up →" : "Înscrie-te →"}
                </a>
                <Link
                  to="/trial"
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-hairline bg-card px-6 font-semibold text-foreground transition-colors hover:bg-background dark:border-border"
                >
                  {lang === "en" ? "Free trial lesson" : "Lecție gratuită"}
                </Link>
              </div>
              {LEVEL_POSTERS[slug] && availableFormats.length > 0 && (
                <div className="mt-6">
                  {/* Says what it switches (audit, 1 Nov 2026: an unlabelled
                      Fizic / Online toggle above the poster). */}
                  <p
                    id="poster-format-label"
                    className="mb-2 text-sm font-medium text-muted-foreground"
                  >
                    {lang === "en"
                      ? "Show the group poster for:"
                      : "Vezi afișul grupei pentru:"}
                  </p>
                  <div
                    role="group"
                    aria-labelledby="poster-format-label"
                    className="mb-3 inline-flex rounded-full border border-border bg-muted/40 p-1 text-sm"
                  >
                    {(["fizic", "online"] as PosterFormat[]).map((fmt) => {
                      const enabled = availableFormats.includes(fmt);
                      const active = selectedFormat === fmt;
                      const label =
                        fmt === "fizic"
                          ? lang === "en"
                            ? "In person"
                            : "Fizic"
                          : "Online";
                      return (
                        <button
                          key={fmt}
                          type="button"
                          disabled={!enabled}
                          onClick={() => enabled && pickFormat(fmt)}
                          className={`rounded-full px-4 py-1.5 font-semibold transition ${
                            active
                              ? "bg-primary text-primary-foreground"
                              : enabled
                                ? "text-foreground hover:bg-background"
                                : "text-muted-foreground cursor-not-allowed"
                          }`}
                          aria-pressed={active}
                        >
                          {label}
                          {!enabled && (
                            <span className="ml-1 text-xs font-normal">
                              ({lang === "en" ? "soon" : "în curând"})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
          {available && <GroupStartRule className="mt-4" />}
          <FormingGroups level={upperLevel} className="mt-6" />
          <RunningGroups
            level={upperLevel}
            defaultTotal={curriculum.lessons}
            className="mt-6"
          />
        </section>

        {/* Body: curriculum + form */}
        <section className="w-full max-w-content mx-auto px-gutter pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            {/* Curriculum */}
            <div className="min-w-0 lg:col-span-3">
              {/* Prose above the curriculum. The pages used to be stats plus a
                  bullet list, which reads as provisional for a course of this
                  length — B1 and B2 were the two thinnest pages on the site. */}
              {curriculum.intro && (
                <div className="mb-8 space-y-4 text-foreground/80 leading-relaxed">
                  {curriculum.intro.map((para, i) => (
                    <p key={i} className="text-base">
                      {para}
                    </p>
                  ))}
                </div>
              )}

              {curriculum.outcomes && (
                <div className="mb-10 rounded-3xl bg-cream p-6 sm:p-7">
                  <h2 className="font-display text-xl font-bold text-foreground mb-4">
                    {t.levelPageOutcomesTitle}
                  </h2>
                  <ul className="space-y-2">
                    {curriculum.outcomes.map((o, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="w-4 h-4 text-brand-green mt-0.5 flex-shrink-0" />
                        <span className="min-w-0 text-foreground">{o}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <h2 className="font-display text-display-md font-bold text-foreground mb-5">
                {t.levelPageCurriculumTitle}
              </h2>

              {/* Flat list (A1, A2, B1, B2) */}
              {curriculum.items && (
                <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 rounded-3xl border border-hairline bg-card p-6 dark:border-border">
                  {curriculum.items.map((it, i) => (
                    <li
                      key={i}
                      className="flex min-w-0 items-start gap-2 text-sm"
                    >
                      <CheckCircle2 className="w-4 h-4 text-brand-green mt-0.5 flex-shrink-0" />
                      <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">
                        {it}
                      </span>
                    </li>
                  ))}
                </ol>
              )}

              {/* C1: two strands */}
              {curriculum.spokenCore && (
                <div className="space-y-4">
                  <div className="rounded-3xl border border-hairline bg-card p-6 dark:border-border">
                    <h3 className="text-sm font-bold text-foreground mb-3">
                      {curriculum.spokenCore.intro}
                    </h3>
                    <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                      {curriculum.spokenCore.items.map((it, i) => (
                        <li
                          key={i}
                          className="flex min-w-0 items-start gap-2 text-sm"
                        >
                          <CheckCircle2 className="w-4 h-4 text-brand-green mt-0.5 flex-shrink-0" />
                          <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">
                            {it}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                  {curriculum.writingStrand && (
                    <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
                      <h3 className="text-sm font-bold text-foreground mb-3">
                        {curriculum.writingStrand.intro}
                      </h3>
                      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                        {curriculum.writingStrand.items.map((it, i) => (
                          <li
                            key={i}
                            className="flex min-w-0 items-start gap-2 text-sm"
                          >
                            <CheckCircle2 className="w-4 h-4 text-brand-green mt-0.5 flex-shrink-0" />
                            <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">
                              {it}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}

              {/* C2: blocks */}
              {curriculum.blocks && (
                <div className="space-y-4">
                  {curriculum.blocks.map((b, i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-border bg-card p-5"
                    >
                      <h3 className="text-sm font-bold text-foreground mb-3">
                        {b.title}
                      </h3>
                      <ul className="space-y-2">
                        {b.items.map((it, j) => (
                          <li
                            key={j}
                            className="flex items-start gap-2 text-sm"
                          >
                            <CheckCircle2 className="w-4 h-4 text-brand-green mt-0.5 flex-shrink-0" />
                            <span className="min-w-0 text-foreground [overflow-wrap:anywhere]">
                              {it}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              {curriculum.note && (
                <p className="mt-4 text-xs text-muted-foreground italic">
                  {curriculum.note}
                </p>
              )}
            </div>

            {/* Sticky form */}
            <aside id="register" className="lg:col-span-2 scroll-mt-24">
              <div className="lg:sticky lg:top-24">
                <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
                  <h2 className="text-xl font-bold text-foreground mb-1">
                    {cohortStarted
                      ? lang === "en"
                        ? "This group has started — you can still join"
                        : "Grupa a început — te mai poți alătura"
                      : available
                        ? t.levelPageRegisterTitle
                        : t.levelPageInPrepTitle}
                  </h2>
                  <p className="text-sm text-muted-foreground mb-4">
                    {cohortStarted
                      ? lang === "en"
                        ? `You can join a running group on request until the end of month ${lastJoinableMonth(curriculum.lessons)} of ${courseMonths(curriculum.lessons)} (lesson ${joinClosesAfter(curriculum.lessons)}). You pay for the months you missed — 200 lei if you missed at most 4 lessons, otherwise this group's monthly price for each month started — and we catch up together for as long as it takes. Where this group is, and what the catch-up costs now, is shown in "Groups in progress" above. Or leave your details and we'll email you when the next group in this format opens.`
                        : `Poți intra la cerere până la sfârșitul lunii ${lastJoinableMonth(curriculum.lessons)} din ${courseMonths(curriculum.lessons)} (lecția ${joinClosesAfter(curriculum.lessons)}). Plătești lunile pierdute — 200 lei dacă ai pierdut cel mult 4 lecții, altfel prețul lunar al acestei grupe pe fiecare lună începută — și recuperăm împreună, cât timp e nevoie. Unde a ajuns grupa și cât costă recuperarea acum vezi mai sus, la „Grupe în desfășurare”. Sau lasă-ți datele și te anunțăm când pornește următoarea grupă în acest format.`
                      : available
                        ? t.levelPageRegisterDesc
                        : t.levelPageInPrepDesc}
                  </p>
                  {cohortStarted && (
                    <a
                      href={WHATSAPP_CONTACT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-green px-4 font-semibold text-white hover:opacity-90"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden />
                      {lang === "en" ? "Message Ibra" : "Scrie-i lui Ibra"}
                    </a>
                  )}
                  {canEnrol ? (
                    <RegistrationFormSection
                      defaultCourseType="group"
                      defaultLevel={upperLevel}
                      defaultFormat={selectedFormat}
                      lockSelection
                      embedded
                    />
                  ) : (
                    // No joinable cohort — either none is scheduled yet, or this
                    // one has already started. Collect interest instead of
                    // showing a payment plan for a group nobody can join.
                    <NotifyMeForm
                      context={
                        cohortStarted
                          ? `Grupă ${upperLevel} ${selectedFormat} — următoarea serie`
                          : `Grupă ${upperLevel}`
                      }
                      label={
                        lang === "en"
                          ? cohortStarted
                            ? `${upperLevel} ${selectedFormat === "fizic" ? "in-person" : "online"} group — next intake`
                            : `${upperLevel} group`
                          : undefined
                      }
                      level={upperLevel}
                    />
                  )}
                </div>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex items-center justify-center gap-2 w-full px-gutter py-2.5 text-sm font-medium rounded-lg border border-border text-foreground hover:bg-muted transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-primary" /> WhatsApp
                </a>
              </div>
            </aside>
          </div>
        </section>
      </main>

      <Footer />
      <WhatsAppButton />
      <ScrollToTop />
    </div>
  );
};

export default CursGrupLevel;
