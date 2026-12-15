import {
  Briefcase,
  Ear,
  HeartHandshake,
  Sprout,
  MapPin,
  MessagesSquare,
  Mic,
  Plane,
  Sparkles,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Link } from "@/components/LocalizedLink";

/**
 * "De ce să înveți cu Ibra?" — the owner's reasons, grouped into six cards.
 *
 * Replaces three older sections that said the same things several times
 * (the "3 simple steps", the six-benefit grid and the culture cards). The
 * wording is the owner's: the only centre in Bucharest teaching Lebanese
 * Arabic, a neutral ("white") Lebanese close to Beirut's, pronunciation work,
 * and the things other courses leave out. Card 2 is shown in practice by the
 * "Scrii cum auzi" section that follows.
 */

type Card = { Icon: LucideIcon; title: string; text: string };

const RO: Card[] = [
  {
    Icon: MapPin,
    title: "Singurul centru din București",
    text: "Dedicat arabei libaneze: dialectul care se vorbește, înțeles în mare parte din lumea arabă.",
  },
  {
    Icon: Ear,
    title: "Ușor de început",
    text: "Scrii cum auzi, în Arabizi, fără alfabet înainte. Întâi vorbești, apoi gramatica.",
  },
  {
    Icon: MessagesSquare,
    title: "Libaneza „albă”, ca la Beirut",
    text: "Fără accente regionale, dar cu sinonimele și variantele de scriere, ca să le recunoști oriunde.",
  },
  {
    Icon: Mic,
    title: "Pronunție corectă",
    text: "Sunetele 2, 3, 5, 7, 8: respirație, silabe, poziția limbii, până le spui corect.",
  },
  {
    Icon: Sparkles,
    title: "Ce alții nu predau",
    text: "Cultură, umor, expresii de zi cu zi și argou — chiar și cuvintele evitate, ca să știi ce auzi și cum să reacționezi.",
  },
  {
    Icon: TrendingUp,
    title: "Structurat și personal",
    text: "A1 → C2, cu obiective clare pe fiecare nivel și atenție personală, chiar și în grup.",
  },
];

const EN: Card[] = [
  {
    Icon: MapPin,
    title: "The only centre in Bucharest",
    text: "Dedicated to Lebanese Arabic: the dialect people speak, understood across much of the Arab world.",
  },
  {
    Icon: Ear,
    title: "Easy to start",
    text: "You write what you hear, in Arabizi, with no alphabet first. You speak first, grammar comes after.",
  },
  {
    Icon: MessagesSquare,
    title: "Neutral Lebanese, like Beirut's",
    text: "No regional accents, but with the synonyms and spellings, so you recognise them anywhere.",
  },
  {
    Icon: Mic,
    title: "Correct pronunciation",
    text: "The sounds 2, 3, 5, 7, 8: breathing, syllables, tongue position, until you say them right.",
  },
  {
    Icon: Sparkles,
    title: "What others don't teach",
    text: "Culture, humour, everyday phrases and slang — even the words others avoid, so you know what you hear and how to react.",
  },
  {
    Icon: TrendingUp,
    title: "Structured and personal",
    text: "A1 → C2, with clear goals at every level and personal attention, even in a group.",
  },
];

const WhySection = () => {
  const { lang } = useI18n();
  const en = lang === "en";
  const cards = en ? EN : RO;

  return (
    <section
      id="why"
      className="py-section px-gutter bg-background scroll-mt-20"
    >
      <div className="w-full max-w-content mx-auto">
        <div className="mb-10 max-w-3xl">
          <span className="mb-2 block text-sm font-bold uppercase tracking-[0.1em] text-foreground">
            {en
              ? "Why the Lebanese Arabic Centre"
              : "De ce Centrul de Arabă Libaneză"}
          </span>
          <h2 className="font-display text-display-lg font-bold tracking-tight text-foreground">
            {en ? "Why learn with Ibra?" : "De ce să înveți cu Ibra?"}
          </h2>
        </div>

        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(({ Icon, title, text }, i) => (
            <li
              key={title}
              className="flex flex-col gap-3 rounded-3xl border border-hairline bg-card p-6 sm:p-7 dark:border-border"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-green/10 text-brand-green">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-sm font-bold tracking-[0.1em] text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
              </div>
              <h3 className="font-display text-xl font-bold leading-snug text-foreground">
                {title}
              </h3>
              <p className="text-[15px] leading-relaxed text-foreground/80">
                {text}
              </p>
            </li>
          ))}
        </ol>

        <div className="mt-8 flex flex-col gap-5 rounded-3xl bg-brand-green px-6 py-6 text-white sm:px-8">
          <h3 className="font-display text-lg font-bold text-white">
            {en ? "Who is it for?" : "Pentru cine?"}
          </h3>
          <ul className="grid gap-3 sm:grid-cols-3">
            {(en
              ? [
                  { Icon: Sprout, title: "Lebanese roots", text: "" },
                  {
                    Icon: HeartHandshake,
                    title: "A Lebanese partner or family",
                    text: "",
                  },
                  {
                    Icon: Briefcase,
                    title: "Work",
                    text: "To talk with Arabic-speaking colleagues, partners and clients. (For journalism, diplomacy or official translation you need Standard Arabic.)",
                  },
                  {
                    Icon: Plane,
                    title: "Travel",
                    text: "For anyone who wants to visit Lebanon and get by with the locals.",
                  },
                  {
                    Icon: Users,
                    title: "The Arab community in Romania",
                    text: "Friends, neighbours, university classmates.",
                  },
                ]
              : [
                  { Icon: Sprout, title: "Rădăcini libaneze", text: "" },
                  {
                    Icon: HeartHandshake,
                    title: "Partener sau familie din Liban",
                    text: "",
                  },
                  {
                    Icon: Briefcase,
                    title: "Carieră",
                    text: "Pentru a vorbi cu colegi, parteneri și clienți vorbitori de arabă. (Pentru jurnalism, diplomație sau traduceri oficiale ai nevoie de araba standard.)",
                  },
                  {
                    Icon: Plane,
                    title: "Călătorii",
                    text: "Pentru cine vrea să viziteze Libanul și să se descurce cu localnicii.",
                  },
                  {
                    Icon: Users,
                    title: "Comunitatea arabă din România",
                    text: "Prieteni, vecini, colegi de facultate.",
                  },
                ]
            ).map(({ Icon, title, text }) => (
              <li
                key={title}
                className="flex items-start gap-3 rounded-2xl bg-white/10 p-4"
              >
                <Icon
                  className="mt-0.5 h-5 w-5 shrink-0 text-white"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-white">{title}</p>
                  {text && (
                    <p className="mt-1 text-sm leading-relaxed text-white/85">
                      {text}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="text-sm leading-relaxed text-white/85">
            {en
              ? "Official papers are in Standard Arabic, but daily life happens in dialect."
              : "Actele oficiale sunt în araba standard, dar viața de zi cu zi e în dialect."}
          </p>
          <Link
            to="/trial"
            className="inline-flex h-12 shrink-0 self-start items-center justify-center rounded-xl bg-white px-6 font-semibold text-brand-green transition-opacity hover:opacity-90"
          >
            {en ? "Book the free trial →" : "Rezervă lecția gratuită →"}
          </Link>
        </div>
      </div>
    </section>
  );
};

export default WhySection;
