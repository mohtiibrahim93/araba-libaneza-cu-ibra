import CourseLayout from "@/components/course/CourseLayout";
import NotifyMeForm from "@/components/NotifyMeForm";
import { Link } from "@/components/LocalizedLink";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Helmet } from "react-helmet-async";
import { useI18n } from "@/lib/i18n";
import { canonicalPath } from "@/lib/languageRoutes";
import { ONLINE_PRICES, physicalPrice, formatLei } from "@/lib/pricing";
import {
  Users,
  User,
  Music,
  BookOpen,
  Palette,
  Pencil,
  Globe,
  BellRing,
} from "lucide-react";
import { useState } from "react";
import kidsImg from "@/assets/kids-course.jpg";
import {
  courseInstances,
  kidsCourseOffers,
  KIDS_WEEKLY_WORKLOAD,
} from "@/lib/courseSchema";

const BASE_URL = "https://centruldearabalibaneza.com";

type Track = "group" | "private";

/**
 * Questions parents ask, absorbed from the retired /curs-araba-copii page
 * (it now 301-redirects here) so its answers were not lost in the merge.
 */
const FAQ: Record<"ro" | "en", { q: string; a: string }[]> = {
  ro: [
    {
      q: "De la ce vârstă poate începe un copil să învețe araba?",
      a: "Cursul nostru este pentru 6–11 ani, când copilul citește deja fluent în română și poate sta concentrat 60 min cu pauze. Pentru copii mai mici (3–5 ani) recomandăm expunere acasă (cântece, desene animate în arabă), nu curs structurat.",
    },
    {
      q: "Cum arată o lecție de arabă pentru copii?",
      a: "60 de minute, structurate ca un joc: 10 min salut și rutine, 20 min vocabular nou prin poze/obiecte, 15 min activitate (cântec, poveste, joc de rol), 10 min recap, 5 min încheiere. Fără caiete de gramatică — copiii învață oral, ca prima limbă.",
    },
    {
      q: "Cursul de arabă pentru copii e online sau fizic?",
      a: "Fizic. Momentan nu avem cursuri pentru copii; când pornim, pornim fizic, la centru, iar varianta online o vom adăuga mai târziu, ca opțiune. Lasă-ți datele și te anunțăm.",
    },
    {
      q: "Ce dialect învață copiii — libanez sau standard?",
      a: "Libanez, ca dialect vorbit — ca să poată comunica cu bunicii, familia sau prietenii. La această vârstă araba standard (MSA) e prea abstractă. Pentru scris, părinții aleg traseul: alfabetul arab de la început (araba libaneză scrisă cu litere arabe, nu araba standard) sau arabizi. Celălalt sistem se poate adăuga oricând mai târziu.",
    },
  ],
  en: [
    {
      q: "From what age can a child start learning Arabic?",
      a: "Our course is for ages 6–11, when a child already reads fluently and can stay focused for 60 minutes with breaks. For younger children (ages 3–5) we recommend exposure at home (songs, cartoons in Arabic) rather than a structured course.",
    },
    {
      q: "What does an Arabic lesson for children look like?",
      a: "60 minutes, structured like a game: 10 minutes of greetings and routines, 20 minutes of new vocabulary with pictures and objects, 15 minutes of activity (a song, a story, a role-play), a 10-minute recap and 5 minutes to wrap up. No grammar workbooks — children learn orally, the way they learned their first language.",
    },
    {
      q: "Is the children's course online or in person?",
      a: "In person. We don't have children's courses at the moment; when we start, we start in person at the centre, and we'll add an online option later. Leave your details and we'll let you know.",
    },
    {
      q: "Which dialect do the children learn — Lebanese or Standard Arabic?",
      a: "Lebanese, as a spoken dialect — so they can talk with their grandparents, family or friends. At this age Modern Standard Arabic (MSA) is too abstract. For writing, the parents choose the route: the Arabic alphabet from the start (Lebanese Arabic written in Arabic letters, not Standard Arabic) or Arabizi. The other system can be added at any time later.",
    },
  ],
};

const CursCopii = () => {
  const { t, lang } = useI18n();
  const en = lang === "en";
  // No kids' courses are offered at the moment — neither groups nor private
  // lessons — so the page collects interest instead of sign-ups. The two
  // formats used to be clickable cards, which read like a checkout; they are
  // plain facts now, and one waiting-list button opens the form (owner's plan,
  // Dec 2026). The page loads no data that says whether a kids' group is
  // running (the sign-up form closes the course by rule), so this is not
  // conditional: when the course opens, this panel goes.
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  // Which format the visitor is waiting for, chosen inside the form's dialog
  // and stored with the request so the admin knows.
  const [track, setTrack] = useState<Track>("group");
  // Kids' courses are in person only (online comes later), so only the
  // in-person prices are shown.
  const privFizic = physicalPrice(ONLINE_PRICES.kidsPrivateLesson);
  const grpFizic = physicalPrice(ONLINE_PRICES.kidsGroupMonthly);
  const deposit = Math.round(grpFizic * 0.25);
  const soon = en ? "Coming soon" : "În curând";
  const card = "rounded-3xl border border-[#E7E1D6] bg-card dark:border-border";
  const waitlistLabel = en
    ? "Join the waiting list"
    : "Înscrie-te pe lista de așteptare";
  const faq = FAQ[en ? "en" : "ro"];
  const url = `${BASE_URL}${canonicalPath("/cursuri/copii", lang)}`;

  const courseSchema = {
    name: t.courseCopiiH1,
    description: t.courseCopiiMetaDesc,
    // In person only, two 60-minute lessons a week at most (8 a month).
    hasCourseInstance: courseInstances({
      workload: KIDS_WEEKLY_WORKLOAD,
      repeatFrequency: "Weekly",
      modes: ["onsite"],
    }),
    educationalLevel: "Beginner — Kids ages 6–11",
    audience: {
      "@type": "EducationalAudience",
      educationalRole: "student",
      audienceType: "Children",
    },
    // Waiting list only: PreOrder, never InStock (see kidsCourseOffers).
    offers: kidsCourseOffers(url),
  };

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };

  const formats = [
    {
      id: "group" as const,
      Icon: Users,
      title: t.copiiFormatGroupTitle,
      desc: t.copiiFormatGroupDesc,
      price: `${formatLei(grpFizic, lang)} lei / ${en ? "month" : "lună"}`,
      note: en
        ? `When a group opens, a refundable ${formatLei(deposit, lang)} lei deposit (25%) keeps the place.`
        : `Când se deschide o grupă, un avans rambursabil de ${formatLei(deposit, lang)} lei (25%) păstrează locul.`,
    },
    {
      id: "private" as const,
      Icon: User,
      title: t.copiiFormatPrivateTitle,
      desc: t.copiiFormatPrivateDesc,
      price: `${formatLei(privFizic, lang)} lei / ${en ? "lesson" : "lecție"}`,
      note: en
        ? "60-minute lessons, in person."
        : "Lecții de 60 de minute, fizic.",
    },
  ];

  const waitlistButton = (
    <Button
      type="button"
      size="lg"
      className="h-12 px-6 text-base font-semibold"
      onClick={() => setWaitlistOpen(true)}
    >
      <BellRing className="mr-2 h-5 w-5" aria-hidden="true" />
      {waitlistLabel}
    </Button>
  );

  return (
    <CourseLayout
      path="/cursuri/copii"
      metaTitle={t.courseCopiiMetaTitle}
      metaDescription={t.courseCopiiMetaDesc}
      courseSchema={courseSchema}
      heroImage={kidsImg}
      heroImageAlt={t.courseCopiiH1}
      badge={t.tabKids}
      h1={t.courseCopiiH1}
      intro={t.courseCopiiIntro}
      priceLine={
        en
          ? `Coming soon · in person in Bucharest · group ${formatLei(grpFizic, lang)} lei/month`
          : `În curând · fizic, în București · grupă ${formatLei(grpFizic, lang)} lei/lună`
      }
      features={[
        t.courseCopiiFeat1,
        t.courseCopiiFeat2,
        t.courseCopiiFeat3,
        t.courseCopiiFeat4,
      ]}
      primaryCtaLabel={waitlistLabel}
      primaryCtaHref="#register"
      otherCourses={[
        { to: "/cursuri/grup", label: t.courseGrupH1 },
        { to: "/cursuri/private", label: t.coursePrivateH1 },
      ]}
    >
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(faqJsonLd)}</script>
      </Helmet>

      {/* Waiting list — the course is not open, in either format */}
      <section id="register" className="scroll-mt-24 mt-4 mb-section">
        <div className="rounded-3xl border-2 border-brand-green/40 bg-brand-green/5 p-6 sm:p-8">
          <span className="mb-2 block text-sm font-bold uppercase tracking-[0.1em] text-foreground">
            {soon}
          </span>
          <h2 className="font-display text-display-md font-bold text-foreground mb-2">
            {en
              ? "Kids' courses — not available right now"
              : "Cursuri pentru copii — momentan indisponibile"}
          </h2>
          <p className="text-base text-muted-foreground mb-6">
            {en
              ? "We don't have kids' courses at the moment — neither groups nor private lessons. Leave your details and we'll let you know."
              : "Momentan nu avem cursuri pentru copii — nici grupe, nici lecții private. Lasă-ți datele și te anunțăm."}
          </p>
          <h3 className="text-base font-semibold text-foreground mb-3">
            {t.copiiFormatChoiceTitle}
          </h3>
          <ul className="grid sm:grid-cols-2 gap-4 mb-6">
            {formats.map(({ id, Icon, title, desc, price, note }) => (
              <li key={id} className={`${card} flex flex-col gap-2 p-5`}>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-green/10 text-brand-green">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="font-display text-lg font-bold text-foreground">
                  {title}
                </span>
                <span className="text-[15px] leading-relaxed text-foreground/75">
                  {desc}
                </span>
                <span className="font-display text-xl font-bold text-foreground">
                  {price}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    {en ? "in person" : "fizic"}
                  </span>
                </span>
                <span className="text-sm text-muted-foreground">{note}</span>
              </li>
            ))}
          </ul>
          {waitlistButton}
        </div>
      </section>

      {/* Absorbed from the retired /curs-araba-copii (301 to here). */}
      <section className="mb-section max-w-3xl space-y-4 text-foreground/80 leading-relaxed [&_a]:text-primary [&_a]:underline">
        <h2 className="font-display text-display-md font-bold text-foreground">
          {en ? "Why Arabic at ages 6–11" : "De ce arabă de la 6–11 ani"}
        </h2>
        {en ? (
          <>
            <p>
              Would you like your child to learn <strong>Arabic early</strong>,
              to talk with their grandparents and family, or simply to grow up
              bilingual? At the{" "}
              <Link to="/">Lebanese Arabic Center with Ibra</Link> we have a
              course for children aged 6–11, in person at the centre, through
              games and stories — no grammar workbooks.
            </p>
            <p>
              At this age children pick up a new language naturally, by ear and
              by imitation, with an almost native accent: the brain is still in
              the sensitive window for language acquisition (roughly up to age
              12). With one hour a week plus exposure at home (songs, cartoons),
              a child can understand and speak basic Arabic within 6–12 months.
              More in the{" "}
              <Link to="/blog/araba-pentru-copii-ghidul-parintilor">
                parents' guide
              </Link>
              .
            </p>
          </>
        ) : (
          <>
            <p>
              Vrei ca al tău copil să învețe <strong>araba de mic</strong>, ca
              să comunice cu bunicii, cu familia sau pur și simplu ca să crească
              bilingv? La <Link to="/">Centrul de Arabă Libaneză cu Ibra</Link>{" "}
              avem un curs dedicat copiilor 6–11 ani, fizic, la centru, prin joc
              și povești — fără caiete de gramatică.
            </p>
            <p>
              La această vârstă copilul învață o limbă nouă natural, prin ureche
              și imitație, cu accent aproape nativ. Creierul e încă în fereastra
              sensibilă pentru achiziția lingvistică (aprox. până la 12 ani). Cu
              1 oră/săptămână + expunere acasă (cântece, desene animate),
              copilul poate înțelege și vorbi arabă de bază în 6–12 luni.
              Detalii în{" "}
              <Link to="/blog/araba-pentru-copii-ghidul-parintilor">
                ghidul părinților
              </Link>
              .
            </p>
          </>
        )}
      </section>

      {/* Curriculum — both formats, now that nothing on the page picks one */}
      <section className="mb-10">
        <h2 className="font-display text-display-md font-bold text-foreground mb-5">
          {t.copiiCurriculumTitle}
        </h2>
        <div className="grid sm:grid-cols-2 gap-4 mb-5">
          <div className="rounded-3xl bg-cream p-6 sm:p-7">
            <h3 className="text-base font-semibold text-foreground mb-2">
              {t.copiiCurriculumGroupTitle}
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {t.copiiCurriculumGroupDesc}
            </p>
          </div>
          <div className="rounded-3xl bg-cream p-6 sm:p-7">
            <h3 className="text-base font-semibold text-foreground mb-2">
              {t.copiiCurriculumPrivateTitle}
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {t.copiiCurriculumPrivateDesc}
            </p>
          </div>
        </div>
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            {
              label: t.copiiCurriculumItemGames,
              icon: <Palette className="w-4 h-4" />,
            },
            {
              label: t.copiiCurriculumItemMusic,
              icon: <Music className="w-4 h-4" />,
            },
            {
              label: t.copiiCurriculumItemVocab,
              icon: <BookOpen className="w-4 h-4" />,
            },
            {
              label: t.copiiCurriculumItemStories,
              icon: <BookOpen className="w-4 h-4" />,
            },
            {
              label: t.copiiCurriculumItemWriting,
              icon: <Pencil className="w-4 h-4" />,
            },
            {
              label: t.copiiCurriculumItemCulture,
              icon: <Globe className="w-4 h-4" />,
            },
          ].map((item, i) => (
            <li
              key={i}
              className="flex items-start gap-3 rounded-2xl border border-[#E7E1D6] bg-card px-4 py-3 dark:border-border"
            >
              <span className="flex-shrink-0 w-8 h-8 rounded-full bg-brand-green/10 flex items-center justify-center mt-0.5 text-brand-green">
                {item.icon}
              </span>
              <span className="text-sm text-foreground pt-1">{item.label}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-section max-w-3xl space-y-4 text-foreground/80 leading-relaxed">
        <h2 className="font-display text-display-md font-bold text-foreground">
          {en
            ? "What a typical lesson looks like"
            : "Ce facem la o lecție tipică"}
        </h2>
        <p>
          {en
            ? "We greet each other in Arabic, sing the song of the day (numbers, days of the week), learn 5–8 new words through pictures and real objects, play a simple role-play (at the shop, at the doctor's, at a restaurant) and read a short story. Children leave the lesson smiling, not tired."
            : "Ne salutăm în arabă, cântăm cântecul zilei (numere, zilele săptămânii), învățăm 5–8 cuvinte noi prin poze și obiecte reale, jucăm un joc de rol simplu (la magazin, la doctor, la restaurant), citim o poveste scurtă. Copilul iese din lecție zâmbind, nu obosit."}
        </p>
      </section>

      <section className="mb-section max-w-3xl">
        <h2 className="font-display text-display-md font-bold text-foreground mb-4">
          {en ? "Frequently asked questions" : "Întrebări frecvente"}
        </h2>
        <div className="space-y-4">
          {faq.map(({ q, a }) => (
            <div
              key={q}
              className="rounded-2xl border border-hairline bg-card p-5 dark:border-border"
            >
              <h3 className="font-semibold text-foreground">{q}</h3>
              <p className="text-sm mt-1 text-foreground/80">{a}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-section rounded-3xl bg-brand-green/5 p-6 sm:p-8">
        <h2 className="font-display text-display-md font-bold text-foreground mb-2">
          {en ? "Price and sign-up" : "Preț și înscriere"}
        </h2>
        <p className="text-base text-muted-foreground mb-6">
          {en
            ? `We don't have children's groups at the moment — leave your details and we'll let you know. When a group starts, the price is ${formatLei(grpFizic, lang)} lei a month, in person.`
            : `Momentan nu avem grupe pentru copii — lasă-ți datele și te anunțăm. Când pornește o grupă, prețul este ${formatLei(grpFizic, lang)} lei/lună, fizic.`}
        </p>
        {waitlistButton}
      </section>

      <Dialog open={waitlistOpen} onOpenChange={setWaitlistOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{waitlistLabel}</DialogTitle>
            <DialogDescription>
              {en
                ? "We'll let you know as soon as the kids' course starts. No spam."
                : "Te anunțăm imediat ce pornește cursul pentru copii. Fără spam."}
            </DialogDescription>
          </DialogHeader>
          <div
            role="radiogroup"
            aria-label={en ? "Which format?" : "Ce format te interesează?"}
            className="grid grid-cols-2 gap-2"
          >
            {formats.map(({ id, Icon }) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={track === id}
                onClick={() => setTrack(id)}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                  track === id
                    ? "border-brand-green bg-brand-green/10 text-foreground ring-2 ring-brand-green"
                    : "border-border text-muted-foreground hover:border-brand-green/50"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {id === "group"
                  ? en
                    ? "Group"
                    : "Grupă"
                  : en
                    ? "Private lessons"
                    : "Lecții private"}
              </button>
            ))}
          </div>
          <NotifyMeForm
            context={
              track === "group"
                ? "Grupă copii (6–11 ani)"
                : "Lecții private copii (6–11 ani)"
            }
            label={
              en
                ? track === "group"
                  ? "Kids' group (ages 6–11)"
                  : "Private lessons for kids (ages 6–11)"
                : undefined
            }
            title={waitlistLabel}
          />
        </DialogContent>
      </Dialog>
    </CourseLayout>
  );
};

export default CursCopii;
