import { PRICE } from "@/lib/pricing";
/**
 * Per-page <head> data, server-rendered.
 *
 * scripts/seoPrerender.ts used to bake each page's title, description,
 * canonical, Open Graph tags, hreflang and JSON-LD into its own static HTML
 * file. Under TanStack Start the server renders every route on request, so the
 * same head belongs in each route's `head()` instead — otherwise the HTML a
 * crawler reads carries the site-wide head from src/routes/__root.tsx and only
 * the browser ever sees the page's own.
 *
 * The table below is copied from that script, value for value: no SEO copy was
 * rewritten in the move. This module is now the only source: the script is no
 * longer run, and src/test/route-heads.test.ts checks this table on its own
 * (limits, canonicals, reciprocal hreflang), not against the script.
 *
 * Every tag carries data-rh="true", the attribute react-helmet-async marks its
 * own tags with, and the same stamp the retired scripts/seoPrerender.ts wrote
 * — which is why it stays. It does not dedupe anything: under React 19 Helmet renders
 * through React rather than patching the head itself, so a component that
 * renders a <title> adds one next to the served one instead of replacing it,
 * on the server as well as in the browser. That is where the duplicate titles
 * and descriptions came from. The head is served from here and from nowhere
 * else; src/test/single-head.test.ts keeps it that way.
 */
import { BLOG_POSTS } from "@/lib/blogPosts";
import { getBlogCover } from "@/lib/blogCovers";
import { getCurriculum } from "@/data/curriculum";
import {
  LEVEL_TITLE_RO,
  LEVEL_TITLE_EN,
  LEVEL_A1_DESCRIPTION,
} from "@/lib/levelMeta";
import {
  LEARN_CLUSTER,
  LEARN_X_DEFAULT,
  isLearnClusterPath,
} from "@/lib/hreflangCluster";
import { allFaqs, faqJsonLd, featuredFaqs } from "@/data/faq";
import {
  CURSURI_ARABA_META,
  EN_LEVEL_TEST_META,
  EN_PLAY_META,
  EN_PLAY_SCORE_META,
  HOME_META,
  JOACA_META,
  JOC_SCOR_META,
  QUIZ_META,
  TEST_NIVEL_META,
} from "@/lib/pageMeta";

const BASE = "https://centruldearabalibaneza.com";

export interface SeoRoute {
  path: string;
  title: string;
  description: string;
  /** Canonical override (root-relative) when this page consolidates into another. */
  canonical?: string;
  /** Exclude a retired client-side redirect from indexing until hosting can return a real 301. */
  noindex?: boolean;
  /** og:locale language. Defaults to ro, or en for /en/* paths. */
  lang?: "ro" | "en" | "de";
  /** og:type — "article" for blog posts, "website" everywhere else. */
  type?: "website" | "article";
  /** ISO publish date; blog posts only (drives article:published_time + JSON-LD). */
  published?: string;
  /** ISO date of the last content change; blog posts only. Defaults to published. */
  modified?: string;
}

const STATIC_ROUTES: SeoRoute[] = [
  // Head from src/lib/pageMeta.ts, shared with the component so the static and
  // runtime <title> cannot drift apart. Brand-first: the transactional "cursuri
  // de arabă libaneză" query belongs to /cursuri-araba, not here.
  {
    path: "/",
    title: HOME_META.ro.title,
    description: HOME_META.ro.description,
  },
  // The English homepage: same bilingual component as /, at its own URL, so
  // the English nav's home link and the hreflang pair have somewhere to go.
  {
    path: "/en",
    title: HOME_META.en.title,
    description: HOME_META.en.description,
    lang: "en",
  },
  // The placement test on its own page. /quiz used to carry this query in its
  // title while being a course chooser; this page is the test, so the two stop
  // competing. Twinned at /en/level-test: the placement bank is bilingual.
  {
    path: "/test-de-nivel",
    title: TEST_NIVEL_META.title,
    description: TEST_NIVEL_META.description,
  },
  {
    path: "/en/level-test",
    title: EN_LEVEL_TEST_META.title,
    description: EN_LEVEL_TEST_META.description,
  },
  // Where a visitor who arrived at a dead address is sent: search plus the
  // courses, resources and articles. The 404 page shows a shortlist of the same
  // recommendations, but a 404 has no URL anyone can link to — this does.
  // The free level check with Ibra: a call or a meeting, booked three ways.
  {
    path: "/verificare-nivel",
    title: "Verificare de nivel gratuită cu Ibra | Arabă libaneză",
    description:
      "Află gratuit ce nivel ai la araba libaneză: până la 30 de minute cu Ibra, pe Zoom sau la centru. Scrie pe WhatsApp, cere să te sune sau alege o oră.",
  },
  {
    path: "/preturi",
    title: "Prețuri cursuri arabă libaneză | Grup, private, probă",
    description: `Toate prețurile: grup A1–C2 de la ${PRICE.groupFromOnline} lei/lună online, lecții private ${PRICE.privateOnline} lei, −15% la plata integrală sau la 20 de lecții. Prima lecție e gratuită.`,
  },
  {
    path: "/te-ajutam",
    title: "Te ajutăm să găsești pagina potrivită | Arabă libaneză",
    description:
      "Caută în site, vezi cursurile de arabă libaneză, resursele gratuite, jocul Yalla și articolele din blog — toate într-un singur loc.",
  },
  {
    path: "/en/find-your-page",
    title: "Find the right page | Lebanese Arabic with Ibra",
    description:
      "Search the site and browse every Lebanese Arabic course, free resource, the Yalla game and the blog — all in one place.",
    lang: "en",
  },
  // Contact: a written message form next to the WhatsApp/email/address details,
  // for visitors who would rather not start on a phone number.
  {
    path: "/contact",
    title: "Contact — Arabă libaneză cu Ibra | București",
    description:
      "Scrie-ne despre cursurile de arabă libaneză: orare, niveluri, grupe pentru copii. Formular, WhatsApp, email și adresa centrului din București.",
  },
  {
    path: "/en/contact",
    title: "Contact — Lebanese Arabic with Ibra | Bucharest",
    description:
      "Message us about Lebanese Arabic courses: schedules, levels, children's groups. Contact form, WhatsApp, email and our Bucharest address.",
    lang: "en",
  },
  {
    path: "/despre-noi",
    title: "Despre noi — Profesor nativ Ibra | Arabă libaneză",
    description:
      "Ibra, profesor nativ din Liban: experiență, metodă conversațională fără alfabet arab și recenzii. Cursuri online pe Zoom și în București.",
  },
  {
    path: "/en/about-us",
    title: "About us — Native teacher Ibra | Lebanese Arabic",
    description:
      "Ibra, a native teacher from Lebanon: experience, a conversation-first method without the Arabic alphabet, and reviews. Online on Zoom and in Bucharest.",
    lang: "en",
  },
  {
    path: "/recenzii",
    title: "Recenzii cursanți — Arabă libaneză cu Ibra",
    description:
      "Ce spun cursanții care au învățat arabă libaneză cu Ibra: recenzii reale de la lecții online și din București.",
  },
  {
    path: "/en/reviews",
    title: "Student reviews — Lebanese Arabic with Ibra",
    description:
      "What students who learned Lebanese Arabic with Ibra say: real reviews from online lessons and our Bucharest centre.",
    lang: "en",
  },
  {
    path: "/rezervari",
    title: "Rezervările mele — Arabă Libaneză cu Ibra",
    description:
      "Primește pe email un link privat pentru a vedea, anula sau reprograma lecțiile tale de arabă libaneză, online sau în București.",
  },
  {
    path: "/en/my-bookings",
    title: "My bookings — Lebanese Arabic with Ibra",
    description:
      "Receive a private email link to view, cancel or reschedule your Lebanese Arabic lessons, online or in Bucharest.",
    lang: "en",
  },
  // The student's account (owner, 14 Nov 2026). What it shows is private and
  // different for every student, so it is not a page for search results.
  {
    path: "/contul-meu",
    title: "Contul meu — Arabă Libaneză cu Ibra",
    description:
      "Intră în contul tău de cursant: vezi cursurile la care ești înscris, lunile plătite și lecțiile rezervate și plătește luna următoare cu cardul.",
    noindex: true,
  },
  {
    path: "/en/my-account",
    title: "My account — Lebanese Arabic with Ibra",
    description:
      "Sign in to your student account: see the courses you are enrolled in, the months you have paid and your booked lessons, and pay the next month by card.",
    lang: "en",
    noindex: true,
  },
  // Not a listing — a three-step chooser (who it is for, how to attend, group
  // or private) ending on the courses that match. Titled as the tool it is, so
  // it stops reading like a second copy of /cursuri-limba-araba, which is the
  // guide that covers the same ground in prose.
  {
    path: "/cursuri",
    title: "Găsește cursul de arabă potrivit pentru tine",
    description:
      "Răspunde la trei întrebări scurte — pentru cine, online sau fizic, grup sau privat — și îți arătăm cursurile de arabă libaneză care ți se potrivesc.",
  },
  {
    path: "/cursuri/grup",
    title: "Curs de Grup de Arabă Libaneză (A1–C2) — București & online",
    description: `Curs de grup de arabă libaneză cu profesor nativ. Niveluri A1–C2, grupe mici (max. 6 online, 8 fizic), fizic în București sau online. De la ${PRICE.groupFromOnline} LEI / lună.`,
  },
  {
    path: "/cursuri/private",
    title: "Lecții Private de Arabă Libaneză 1:1 — București & online",
    description: `Lecții 1:1 de arabă libaneză cu profesor nativ. Program flexibil, curriculum adaptat ție, fizic în București sau online. ${PRICE.privateOnline} LEI / lecție online, ${PRICE.privateFizic} LEI fizic.`,
  },
  {
    path: "/cursuri/copii",
    title: "Cursuri de Arabă Libaneză pentru Copii — București",
    description:
      "Cursuri de arabă libaneză pentru copii 6–11 ani, în București. Învățare prin jocuri, activități și povești, cu profesor nativ libanez.",
  },
  {
    path: "/cursuri/adulti",
    title: "Cursuri Arabă Libaneză — Adulți (18+)",
    description: `Cursuri de arabă libaneză pentru adulți (18+): grupe mici A1–C2 de la ${PRICE.groupFromOnline} lei/lună sau lecții private 1:1, online sau fizic în București.`,
  },
  {
    path: "/cursuri/tineri",
    title: "Curs de Arabă pentru Adolescenți | Pagina Actualizată",
    description:
      "Pagina cursului pentru adolescenți s-a mutat. Vezi programul actual, opțiunile din București și online și rezervă o lecție de probă.",
    canonical: "/cursuri-araba-adolescenti",
  },
  {
    path: "/cursuri-araba",
    title: "Cursuri de arabă: pagina s-a mutat | Ibra",
    description:
      "Adresa /cursuri-araba s-a mutat. Vezi pagina actualizată cu niveluri A1–C2, prețuri, grupe și lecții private de arabă libaneză.",
    canonical: "/cursuri-limba-araba",
  },
  {
    path: "/cursuri-limba-araba",
    title: CURSURI_ARABA_META.title,
    description: CURSURI_ARABA_META.description,
  },
  // Free practice, not a sixth course page. Twinned at /en/play now that the
  // card bank, the drills and the level test all follow the site language.
  {
    path: "/joc",
    title: JOACA_META.title,
    description: JOACA_META.description,
  },
  {
    path: "/en/play",
    title: EN_PLAY_META.title,
    description: EN_PLAY_META.description,
  },
  // The game score read from the visitor's own browser, with the A1/A2/B1 it
  // suggests.
  {
    path: "/joc/scor",
    title: JOC_SCOR_META.title,
    description: JOC_SCOR_META.description,
  },
  {
    path: "/en/play/score",
    title: EN_PLAY_SCORE_META.title,
    description: EN_PLAY_SCORE_META.description,
  },
  {
    path: "/araba-pentru-incepatori",
    title: "Arabă Libaneză pentru Începători | Curs de la Zero",
    description:
      "Învață arabă libaneză de la zero cu profesor nativ. Cursuri pentru începători, în București sau online. Vorbești din primele lecții.",
    canonical: "/cursuri-limba-araba",
  },
  {
    path: "/araba-online",
    title: "Cursuri de Arabă Libaneză Online | Profesor Nativ",
    description:
      "Cursuri live de arabă libaneză online cu profesor nativ. Grupe A1–C2 și lecții private 1:1. Vorbești din primele lecții. Probă gratuită.",
    canonical: "/cursuri-limba-araba",
  },
  {
    path: "/meditatii-araba",
    title: `Meditații Arabă 1:1 București & Online | de la ${PRICE.privateOnline} lei/oră`,
    description: `Meditații de arabă libaneză 1:1 cu profesor nativ, în București sau online: ${PRICE.privateOnline} lei/lecție online, ${PRICE.privateFizic} lei fizic (60 min). Prima lecție de probă e gratuită.`,
  },
  {
    path: "/intrebari-frecvente",
    title: "Întrebări frecvente — cursuri de arabă libaneză | Ibra",
    description:
      "Răspunsuri despre araba libaneză: preț, orar, format online sau fizic, cât durează până vorbești, ce dialect să înveți și cum arată gramatica.",
  },
  {
    path: "/invata-araba",
    title: "Învață Arabă Libaneză de la Zero | Ghid și Cursuri",
    description:
      "Ghid pas cu pas pentru a învăța araba libaneză de la zero: ce dialect alegi, cât durează, ce metodă folosești. Plus cursuri cu profesor nativ, online sau fizic.",
    canonical: "/cursuri-limba-araba",
  },
  {
    path: "/cursuri-araba-bucuresti",
    title: "Cursuri Arabă București 2026 | Prima Lecție Gratuită",
    description: `Cursuri de arabă în București, str. Icoanei 80: grupe mici A1–C2 de la ${PRICE.groupFromFizic} lei/lună, meditații 1:1 și curs pentru copii. Prima lecție de probă e gratuită.`,
  },
  // Retired: merged into /cursuri/copii and 301-redirected there (Dec 2026).
  // The canonical keeps it out of the sitemap, like the other retired aliases.
  {
    path: "/curs-araba-copii",
    title: "Curs de Arabă pentru Copii în București | 6–11 ani",
    description:
      "Curs de arabă libaneză pentru copii de 6–11 ani în București. Lecții prin joc, cântece și povești, în grupă mică, cu profesor nativ libanez.",
    canonical: "/cursuri/copii",
  },
  {
    path: "/arabizi",
    title: "Arabizi: ce înseamnă 2, 3, 5 și 7 în arabă",
    description:
      "Învață ce înseamnă cifrele 2, 3, 5, 7 și 8 în Arabizi, cu tabel complet, exemple din mesaje și cheat-sheet PDF gratuit.",
  },
  {
    path: "/invata-araba-gratis",
    title: "Învață Arabă Libaneză Gratis: PDF-uri și Lecții",
    description:
      "Învață arabă libaneză gratuit cu PDF-uri, 100 de expresii utile, un plan de 30 de zile și o mini-lecție de pronunție pentru începători.",
  },
  {
    path: "/resurse",
    title: "Resurse Gratuite Arabă Libaneză | PDF-uri de Descărcat",
    description:
      "Descarcă gratuit fișe Arabizi, 100 de expresii libaneze și un plan de 30 de zile. Primești PDF-urile pe email, fără costuri ascunse.",
  },
  {
    path: "/fara-alfabet-arab",
    title: "Pot Învăța Araba Fără Alfabet? Ghid Practic",
    description:
      "Învață araba libaneză fără alfabet: vorbești din prima lecție cu arabizi. Vezi ce înveți în 4 săptămâni și când merită alfabetul.",
  },
  {
    path: "/dialecte-arabe",
    title: "Dialecte Arabe: Levantin, Egiptean, Golf și Maghreb",
    description:
      "Ghid clar al dialectelor arabe: levantin, egiptean, din Golf, maghrebin și irakian. Vezi cine pe cine înțelege și ce dialect merită învățat.",
  },
  // The nine dialect comparisons, one level below /dialecte-arabe. Nested in the
  // URL because the hierarchy is real: /ce-araba-sa-inveti decides, the survey
  // maps the families, each comparison takes one pair in depth.
  {
    path: "/dialecte-arabe/libaneza-vs-egipteana",
    title: "Araba Libaneză vs Egipteană: Toate Diferențele",
    description:
      "Libaneză sau egipteană? Comparație pe pronunție, gramatică și vocabular, cu aceeași propoziție în ambele și un răspuns clar la „pe care s-o învăț”.",
  },
  {
    path: "/dialecte-arabe/libaneza-vs-siriana",
    title: "Araba Libaneză vs Siriană, Palestiniană, Iordaniană",
    description:
      "Cât de diferită e libaneza de siriană, palestiniană și iordaniană? Pronunție, negație, vocabular și ce înțelegi dacă înveți una dintre ele.",
  },
  {
    path: "/dialecte-arabe/levantina-vs-golf",
    title: "Araba Levantină vs Araba din Golf (Khaliji)",
    description:
      "Levantină sau khaliji? Compară pronunția, verbele și vocabularul, vezi cine pe cine înțelege și ce dialect îți folosește dacă lucrezi în Golf.",
  },
  {
    path: "/dialecte-arabe/levantina-vs-irakiana",
    title: "Araba Levantină vs Araba Irakiană (Mesopotamiană)",
    description:
      "Cât de diferită e araba irakiană de cea levantină? Pronunție, prefixe verbale, împrumuturi turcești și persane și cât se înțeleg vorbitorii între ei.",
  },
  {
    path: "/dialecte-arabe/levantina-vs-maghrebina",
    title: "Araba Levantină vs Araba Maghrebină (Darija)",
    description:
      "De ce nu se înțeleg un libanez și un marocan? Vocale, conjugări, împrumuturi berbere și franceze — și ce dialect îți trebuie pentru Maroc sau Tunisia.",
  },
  {
    path: "/dialecte-arabe/levantina-vs-peninsulara",
    title: "Araba Levantină vs Araba din Peninsula Arabică",
    description:
      "Hijazi, najdi, yemenită: ce se vorbește în Arabia Saudită și Yemen, prin ce diferă de levantină și cât te ajută libaneza dacă ajungi acolo.",
  },
  {
    path: "/dialecte-arabe/libaneza-vs-palestiniana",
    title: "Araba Libaneză vs Palestiniană: Ce Schimbă Accentul",
    description:
      "Libaneză sau palestiniană? Pronunție, negație cu -sh, cuvinte de zi cu zi și cât de ușor treci de la una la alta. Ghid de la un profesor nativ libanez.",
  },
  {
    path: "/dialecte-arabe/libaneza-vs-iordaniana",
    title: "Araba Libaneză vs Iordaniană: Diferențe și Asemănări",
    description:
      "Cât de diferită e araba din Iordania de cea libaneză? Amman, accent beduin, negație cu -sh și ce înțelegi dacă înveți libaneza. Ghid practic, pe înțeles.",
  },
  {
    path: "/dialecte-arabe/levantina-de-sud",
    title: "Levantina de Sud vs Nord: Cele 4 Accente Shami",
    description:
      "Nord sau sud? Libaneză și siriană în nord, palestiniană și iordaniană în sud. Diferențele de pronunție, negație și vocabular — și pe care s-o înveți.",
  },
  {
    path: "/ce-araba-sa-inveti",
    title: "Ce Arabă Să Înveți în 2026: Libaneză, Standard sau Egipteană",
    description:
      "Compară araba libaneză, standard și egipteană. Vezi ce se vorbește în familie, la muncă sau în călătorii și alege varianta potrivită în 5 minute.",
  },
  {
    path: "/araba-pentru-partener",
    title: "Arabă Libaneză pentru Partener și Familie | Curs 1:1",
    description:
      "Învață expresii libaneze pentru partener și familie, de la alintări la urări la masă. Curs 1:1 cu profesor nativ, online sau în București.",
  },
  {
    path: "/araba-in-familie",
    title: "Arabă Libaneză în Familie — Copii Bilingvi și Părinți | Ghid",
    description:
      "Cum crești un copil bilingv româno-libanez: rutine zilnice, expresii de acasă și cursuri pentru copii și părinți, în București sau online.",
  },
  // Self-canonical, unlike the retired aliases above. This is a comparison
  // guide ("which course should I pick"), not another way to say "Arabic
  // courses": it carries its own tables, competitor price ranges and criteria,
  // and it is the reciprocal half of /en/best-arabic-course. Canonicalising it
  // into the hub meant it could never rank for the comparison queries it was
  // written for, while still costing a crawl.
  {
    path: "/cel-mai-bun-curs-de-araba",
    title: "Cel mai bun curs de arabă în 2026 | Ghid de alegere",
    description:
      "Compară cursurile de arabă: libaneză sau standard, grup, privat, online ori aplicații. Vezi prețuri, criterii și greșeli de evitat înainte să alegi.",
  },
  {
    path: "/cursuri-araba-adolescenti",
    title: "Arabă Libaneză pentru Adolescenți | Curs 12–17 ani",
    description:
      "Arabă libaneză pentru 12–17 ani, online sau în București. Cursul nu e încă deschis: cere să fii anunțat. De la 16 ani, grupele de adulți.",
  },
  {
    path: "/blog",
    title: "Blog — ghiduri și articole despre araba libaneză",
    description:
      "Articole despre învățarea arabei libaneze: alfabet, expresii uzuale, cultură, cât durează să înveți și cum alegi un profesor de arabă.",
  },
  // English twins of the course pages. The components are the same bilingual
  // ones the Romanian URLs render; only the URL and this head differ.
  // English twins of the remaining bilingual pages. The components already
  // carry both languages; these give the English side an address.
  // English twins of the nine dialect comparisons, nested under the guide the
  // same way the Romanian ones are nested under /dialecte-arabe.
  {
    path: "/en/arabic-dialects-guide/lebanese-vs-egyptian-arabic",
    title: "Lebanese vs Egyptian Arabic: Differences & Which to Learn",
    description:
      "The same sentence in Lebanese and Egyptian Arabic, side by side: pronunciation, grammar and everyday words, plus a straight answer on which to learn first.",
    lang: "en",
  },
  {
    path: "/en/arabic-dialects-guide/lebanese-vs-syrian-arabic",
    title: "Lebanese vs Syrian Arabic: How Different Are They?",
    description:
      "Lebanese and Syrian Arabic are close, but not identical. See the real differences in sounds, words and phrases, side by side, from a native Lebanese teacher.",
    lang: "en",
  },
  {
    path: "/en/arabic-dialects-guide/levantine-vs-gulf-arabic",
    title: "Levantine vs Gulf Arabic (Khaliji): The Differences",
    description:
      "Levantine or khaliji? Compare pronunciation, verbs and vocabulary, see who understands whom, and find out which dialect helps if you work in the Gulf.",
    lang: "en",
  },
  {
    path: "/en/arabic-dialects-guide/levantine-vs-iraqi-arabic",
    title: "Levantine vs Iraqi (Mesopotamian) Arabic",
    description:
      "How different is Iraqi Arabic from Levantine? Pronunciation, verb prefixes, Turkish and Persian loanwords, and how much speakers actually understand.",
    lang: "en",
  },
  {
    path: "/en/arabic-dialects-guide/levantine-vs-maghrebi-arabic",
    title: "Levantine vs Maghrebi Arabic (Darija)",
    description:
      "Why can't a Lebanese and a Moroccan understand each other? Vowels, conjugation, Berber and French loanwords, and which Arabic you need for Morocco or Tunisia.",
    lang: "en",
  },
  {
    path: "/en/arabic-dialects-guide/levantine-vs-peninsular-arabic",
    title: "Levantine vs Peninsular Arabic: Hijazi and Najdi",
    description:
      "Hijazi, Najdi, Yemeni: what is spoken in Saudi Arabia and Yemen, how it differs from Levantine, and how far Lebanese Arabic gets you if you go there.",
    lang: "en",
  },
  {
    path: "/en/arabic-dialects-guide/lebanese-vs-palestinian-arabic",
    title: "Lebanese vs Palestinian Arabic: What Actually Differs",
    description:
      "Lebanese or Palestinian Arabic? The qaf, the -sh negation, everyday words and how easily one dialect carries you into the other. By a native teacher.",
    lang: "en",
  },
  {
    path: "/en/arabic-dialects-guide/lebanese-vs-jordanian-arabic",
    title: "Lebanese vs Jordanian Arabic: The Real Differences",
    description:
      "How far is Jordanian Arabic from Lebanese? Amman speech, the Bedouin g, the -sh negation and what learning Lebanese gets you in Jordan.",
    lang: "en",
  },
  {
    path: "/en/arabic-dialects-guide/south-levantine-arabic",
    title: "South vs North Levantine Arabic: The Four Accents",
    description:
      "North or south? Lebanese and Syrian in the north, Palestinian and Jordanian in the south. The differences in sound, negation and words — and what to learn.",
    lang: "en",
  },
  {
    path: "/en/level-check",
    title: "Free Lebanese Arabic level check with Ibra",
    description:
      "Find out your Lebanese Arabic level for free: up to 30 minutes with Ibra, on Zoom or at the centre. Message on WhatsApp, ask for a call or pick a time.",
    lang: "en",
  },
  {
    path: "/en/prices",
    title: "Lebanese Arabic course prices | Group, private, trial",
    description: `All prices: group courses A1–C2 from ${PRICE.groupFromOnline} lei a month online, private lessons ${PRICE.privateOnline} lei, −15% when paying in full or for 20 lessons. The first lesson is free.`,
    lang: "en",
  },
  {
    path: "/en/trial",
    title: "Free Lebanese Arabic Trial Lesson | Ibra",
    description:
      "Book a free Lebanese Arabic trial lesson with a native teacher — online or in person in Bucharest. 50 minutes, 0 lei; a card confirms the spot.",
    lang: "en",
  },
  {
    path: "/en/booking",
    title: "Book a Lesson — Lebanese Arabic with Ibra",
    description:
      "Book a free 50-minute trial lesson or enrol on a Lebanese Arabic course with a native teacher — online, or in person in Bucharest. The trial remains free.",
    lang: "en",
  },
  {
    path: "/en/quiz",
    title: QUIZ_META.en.title,
    description: QUIZ_META.en.description,
    lang: "en",
  },
  {
    path: "/en/privacy",
    title: "Privacy Policy — Lebanese Arabic with Ibra",
    description:
      "How the Lebanese Arabic Center collects, uses, stores and protects your personal data, in line with GDPR — and how to ask for a copy or its deletion.",
    lang: "en",
  },
  {
    path: "/en/data-deletion",
    title: "Data deletion (GDPR) — Lebanese Arabic with Ibra",
    description:
      "Ask for your personal data to be deleted from the Lebanese Arabic Center's records, under GDPR. We confirm by email within 30 days at the latest.",
    lang: "en",
    noindex: true,
  },
  {
    path: "/en/terms",
    title: "Terms and Conditions — Lebanese Arabic with Ibra",
    description:
      "The terms for enrolling on a Lebanese Arabic course with Ibra: bookings, payment, rescheduling, cancellations and refunds, and how the lessons run.",
    lang: "en",
  },
  {
    path: "/en/courses",
    title: "Lebanese Arabic Courses — Group, 1-on-1 & Kids",
    description:
      "Lebanese Arabic courses with a native teacher: small groups A1–C2, private 1-on-1 lessons and a children's course. Online or in person in Bucharest.",
    lang: "en",
  },
  {
    path: "/en/courses/group",
    title: "Lebanese Arabic Group Course (A1–C2) — Online & Bucharest",
    description: `Small-group Lebanese Arabic classes with a native teacher. Levels A1 to C2, max 6 online, 8 in person, from ${PRICE.groupFromOnline} LEI a month. Free trial lesson.`,
    lang: "en",
  },
  {
    path: "/en/courses/private",
    title: "Private 1-on-1 Lebanese Arabic Lessons — Online & Bucharest",
    description: `One-to-one Lebanese Arabic lessons with a native teacher. Flexible schedule, a curriculum built around you, online or in Bucharest. ${PRICE.privateOnline} LEI per lesson.`,
    lang: "en",
  },
  {
    path: "/en/courses/children",
    title: "Lebanese Arabic for Children (6–11) — Bucharest",
    description:
      "Lebanese Arabic classes for children aged 6 to 11 in Bucharest. Learning through games, songs and stories with a native Lebanese teacher.",
    lang: "en",
  },
  {
    path: "/en/courses/adults",
    title: "Lebanese Arabic Courses for Adults (18+)",
    description:
      "Lebanese Arabic for adults: A1–C2 group classes or private 1-on-1 lessons, online or in person in Bucharest, with a native teacher.",
    lang: "en",
  },
  {
    path: "/en/blog",
    title: "Blog — guides and articles about Lebanese Arabic",
    description:
      "Articles about learning Lebanese Arabic: the alphabet, everyday phrases, culture, how long it takes and how to choose an Arabic teacher.",
    lang: "en",
  },
  {
    path: "/en/learn-lebanese-arabic",
    title: "Learn Lebanese Arabic Online | Native Teacher & Free Trial",
    description:
      "Learn Lebanese (Levantine) Arabic online with a native teacher. Live 1-on-1 and small-group lessons from A1 to C2. Speak from lesson one—book a free trial.",
  },
  {
    path: "/en/learn-levantine-arabic",
    title: "Learn Levantine Arabic Online | Native Lebanese Teacher",
    description:
      "Learn Levantine Arabic online with native Lebanese teacher Ibra. Join live private or small-group lessons and start speaking from lesson one.",
    lang: "en",
    canonical: "/en/learn-lebanese-arabic",
  },
  {
    path: "/en/arabic-tutor",
    title: "Arabic Tutor Online — 1-on-1 Lessons | Native Teacher",
    description: `Private Lebanese Arabic tutor — 1-on-1 lessons with a native teacher, 6+ years experience. CEFR A1–C2, free trial. ${PRICE.privateOnline} LEI online / ${PRICE.privateFizic} LEI in person, 60 min.`,
  },
  {
    path: "/en/faq",
    title: "Lebanese Arabic Course FAQ | Price, Schedule, Levels",
    description:
      "Answers about learning Lebanese Arabic: price, schedule, online or in person, how long until you can hold a conversation, and which dialect to learn.",
  },
  {
    path: "/en/arabic-dialects-guide",
    title: "Arabic Dialects & Map: Levantine, Egyptian, Gulf & More",
    description:
      "Explore Arabic dialects with a clear map of Levantine, Egyptian, Gulf, Maghrebi and Iraqi Arabic, plus MSA, explained by a native Lebanese teacher.",
  },
  {
    path: "/en/levantine-arabic-dialects-map",
    title: "Arabic Dialects & Map: Levantine, Egyptian, Gulf & More",
    description:
      "Explore Arabic dialects with a clear map of Levantine, Egyptian, Gulf, Maghrebi and Iraqi Arabic, plus MSA, explained by a native Lebanese teacher.",
    lang: "en",
    canonical: "/en/arabic-dialects-guide",
  },
  {
    path: "/en/arabic-classes-near-me",
    title: "Arabic Classes Near Me — Bucharest & Online | Native Teacher",
    description:
      "Arabic classes in Bucharest or live online with a native Lebanese teacher. Small groups, CEFR A1–C2, practical conversation, free trial. From €100/month.",
  },
  {
    path: "/en/lebanese-arabic-vs-msa-vs-egyptian",
    title: "Lebanese vs MSA vs Egyptian Arabic — Full Comparison (2026)",
    description:
      "Compare Lebanese Arabic, MSA/Fusha, and Egyptian Arabic by pronunciation, grammar, reach, and learning goals. A practical guide from a native teacher.",
  },
  {
    path: "/en/how-to-learn-lebanese-arabic",
    title: "How to Learn Lebanese Arabic — Step-by-Step Guide (2026)",
    description:
      "Learn Lebanese Arabic step by step in 2026 with a weekly routine, level-by-level timeline, and practical guidance from native Lebanese teacher Ibra.",
  },
  {
    path: "/en/best-arabic-course",
    title: "Best Arabic Course 2026 — How to Choose | Lebanese vs MSA",
    description:
      "Compare Lebanese Arabic, MSA, group, private and online courses. See prices, common mistakes and choose the best Arabic course for your goals.",
  },
  {
    path: "/en/arabic-for-teenagers",
    title: "Lebanese Arabic Classes for Teenagers | Bucharest & Online",
    description:
      "Lebanese Arabic for ages 12–17 with a native teacher, online or in Bucharest. Groups coming soon: ask to be notified. From 16, join the adult groups.",
  },
  // Retired alias, like the four below it. It was the only one without
  // noindex, which also made it the only indexable page missing from the
  // sitemap — an inconsistency, not a decision.
  {
    path: "/cursuri/privat",
    title: "Lecții Private de Arabă Libaneză 1:1 — București & online",
    description: `Lecții 1:1 de arabă libaneză cu profesor nativ. Program flexibil, curriculum adaptat ție, fizic în București sau online. ${PRICE.privateOnline} LEI / lecție online, ${PRICE.privateFizic} LEI fizic.`,
    canonical: "/cursuri/private",
  },
  {
    path: "/trial",
    title: "Lecție gratuită de arabă libaneză | Ibra",
    description:
      "Rezervă o lecție de probă gratuită de arabă libaneză cu profesor nativ — online sau fizic în București. Fără nicio obligație.",
  },
  {
    path: "/booking",
    title: "Rezervă o lecție — Arabă Libaneză cu Ibra",
    description:
      "Rezervă o lecție de probă gratuită de 50 de minute sau înscrie-te la un curs de arabă libaneză cu profesor nativ — online sau fizic în București.",
  },
  {
    path: "/quiz",
    title: QUIZ_META.ro.title,
    description: QUIZ_META.ro.description,
  },
  {
    path: "/privacy",
    title: "Politica de confidențialitate — Arabă Libaneză cu Ibra",
    description:
      "Cum colectează, folosește, stochează și protejează Centrul de Arabă Libaneză datele tale personale, conform GDPR — și cum ceri o copie sau ștergerea lor.",
  },
  // Both of these are app routes that had no prerendered page. Anything not
  // prerendered falls back to the SPA shell, which is the homepage's HTML —
  // so a crawler asking for them got the homepage's <head>, canonical and
  // body under a different URL. /stergere-date is the worse of the two: it is
  // linked from the footer of all 62 pages, so it was guaranteed to be
  // crawled. Neither is an SEO target, hence noindex.
  {
    path: "/stergere-date",
    title: "Ștergerea datelor (GDPR) — Arabă Libaneză cu Ibra",
    description:
      "Cere ștergerea datelor tale personale din evidențele Centrului de Arabă Libaneză, conform GDPR. Îți confirmăm pe email în cel mult 30 de zile.",
    noindex: true,
  },
  {
    path: "/cursuri/online",
    title: "Cursuri de Arabă Libaneză Online — Arabă Libaneză cu Ibra",
    description:
      "Pagina cursurilor online s-a mutat. Vezi toate cursurile de arabă libaneză — grup A1–C2, lecții private și curs pentru copii, online sau în București.",
    canonical: "/cursuri",
  },
  {
    path: "/terms",
    title: "Termeni și condiții — Arabă Libaneză cu Ibra",
    description:
      "Termenii înscrierii la cursurile de arabă libaneză cu Ibra: rezervări, plată, reprogramare, anulare și politica de rambursare, plus cum se desfășoară lecțiile.",
  },
];

function levelRoutes(): SeoRoute[] {
  const ro = getCurriculum("ro");
  return (["a1", "a2", "b1", "b2", "c1", "c2"] as const)
    .map((id) => {
      const lvl = ro.find((l) => l.id === id);
      if (!lvl) return null;
      return id === "a1"
        ? {
            path: "/cursuri/grup/a1",
            title: LEVEL_TITLE_RO.a1,
            description: LEVEL_A1_DESCRIPTION.ro,
          }
        : {
            path: `/cursuri/grup/${id}`,
            // Shared with CursGrupLevel.tsx so the static head and the head
            // React renders cannot disagree.
            title: LEVEL_TITLE_RO[id],
            description: lvl.objective.slice(0, 155),
          };
    })
    .filter((r): r is SeoRoute => r !== null);
}

/**
 * The same six level pages in English, at /en/courses/group/<id>.
 *
 * Title and objective come from LEVEL_TITLE_EN and the English curriculum —
 * the same data the component renders — so these cannot drift from the page
 * any more than the Romanian ones can.
 */
function levelRoutesEn(): SeoRoute[] {
  const en = getCurriculum("en");
  return (["a1", "a2", "b1", "b2", "c1", "c2"] as const)
    .map((id): SeoRoute | null => {
      const lvl = en.find((l) => l.id === id);
      if (!lvl) return null;
      return {
        path: `/en/courses/group/${id}`,
        title: LEVEL_TITLE_EN[id],
        // A1 carries the same commercial copy its Romanian twin does; the rest
        // fall back to the CEFR objective.
        description:
          id === "a1" ? LEVEL_A1_DESCRIPTION.en : lvl.objective.slice(0, 155),
        lang: "en" as const,
      };
    })
    .filter((r): r is SeoRoute => r !== null);
}

export function allSeoRoutes(): SeoRoute[] {
  // Blog articles: RO title/description straight from the shared registry.
  const blog: SeoRoute[] = BLOG_POSTS.map((p) => ({
    path: `/blog/${p.slug}`,
    title: p.title.ro,
    description: p.description.ro,
    type: "article" as const,
    published: p.published,
    ...(p.updated ? { modified: p.updated } : {}),
    // A post that consolidates into another keeps its URL but points its
    // canonical at the survivor, so the two stop competing for one query.
    ...(p.canonicalTo ? { canonical: `/blog/${p.canonicalTo}` } : {}),
  }));
  // The English half of the same articles, at /en/blog/<slug>. The components
  // have always rendered both languages; only the Romanian URL was ever
  // prerendered, so every English translation on the blog was unreachable —
  // twenty articles that could not be indexed, linked to, or paired by
  // hreflang. Titles and descriptions come from the same registry, English
  // side. A post consolidated into another follows it in English too.
  const blogEn: SeoRoute[] = BLOG_POSTS.map((p) => ({
    path: `/en/blog/${p.slug}`,
    title: p.title.en,
    description: p.description.en,
    type: "article" as const,
    published: p.published,
    ...(p.updated ? { modified: p.updated } : {}),
    lang: "en" as const,
    ...(p.canonicalTo ? { canonical: `/en/blog/${p.canonicalTo}` } : {}),
  }));
  return (
    [...STATIC_ROUTES, ...levelRoutes(), ...levelRoutesEn(), ...blog, ...blogEn]
      .map((route) =>
        route.path === "/cursuri/grup/b2"
          ? {
              ...route,
              title: "Curs B2 de Arabă Libaneză — Grup, București & Online",
            }
          : route,
      )
      // Everything under /en/ is English whether or not the entry says so — only
      // two of the ten did. Deriving it here means the body prerender picks the
      // right UI language too, instead of wrapping English copy in Romanian
      // navigation.
      .map((route) =>
        route.lang
          ? route
          : { ...route, lang: route.path.startsWith("/en/") ? "en" : "ro" },
      )
  );
}

/**
 * RO <-> EN pairs that get reciprocal hreflang, matching what the old script
 * emitted tag for tag.
 *
 * The script derived the landing-page pairs by parsing `enHref`/`roHref` out of
 * src/pages/seo/* and src/pages/en/* at build time, which a browser bundle
 * cannot do. They are listed literally instead; src/test/route-heads.test.ts
 * re-parses the pages and fails if a pair here stops being reciprocal, or a new
 * reciprocal pair is missing from the list.
 */
const LANDING_PAIRS: Array<[string, string]> = [
  ["/ce-araba-sa-inveti", "/en/lebanese-arabic-vs-msa-vs-egyptian"],
  ["/cel-mai-bun-curs-de-araba", "/en/best-arabic-course"],
  ["/cursuri-limba-araba", "/en/learn-lebanese-arabic"],
  ["/cursuri-araba-adolescenti", "/en/arabic-for-teenagers"],
  ["/cursuri-araba-bucuresti", "/en/arabic-classes-near-me"],
  ["/dialecte-arabe", "/en/arabic-dialects-guide"],
  [
    "/dialecte-arabe/libaneza-vs-egipteana",
    "/en/arabic-dialects-guide/lebanese-vs-egyptian-arabic",
  ],
  [
    "/dialecte-arabe/libaneza-vs-siriana",
    "/en/arabic-dialects-guide/lebanese-vs-syrian-arabic",
  ],
  [
    "/dialecte-arabe/levantina-vs-golf",
    "/en/arabic-dialects-guide/levantine-vs-gulf-arabic",
  ],
  [
    "/dialecte-arabe/levantina-vs-irakiana",
    "/en/arabic-dialects-guide/levantine-vs-iraqi-arabic",
  ],
  [
    "/dialecte-arabe/levantina-vs-maghrebina",
    "/en/arabic-dialects-guide/levantine-vs-maghrebi-arabic",
  ],
  [
    "/dialecte-arabe/levantina-vs-peninsulara",
    "/en/arabic-dialects-guide/levantine-vs-peninsular-arabic",
  ],
  [
    "/dialecte-arabe/libaneza-vs-palestiniana",
    "/en/arabic-dialects-guide/lebanese-vs-palestinian-arabic",
  ],
  [
    "/dialecte-arabe/libaneza-vs-iordaniana",
    "/en/arabic-dialects-guide/lebanese-vs-jordanian-arabic",
  ],
  [
    "/dialecte-arabe/levantina-de-sud",
    "/en/arabic-dialects-guide/south-levantine-arabic",
  ],
  ["/intrebari-frecvente", "/en/faq"],
  ["/joc", "/en/play"],
  ["/joc/scor", "/en/play/score"],
  ["/test-de-nivel", "/en/level-test"],
  ["/meditatii-araba", "/en/arabic-tutor"],
];

/** Course pages: one bilingual component, two URLs, generated together. */
const COURSE_PAIRS: Array<[string, string]> = [
  ["/trial", "/en/trial"],
  ["/preturi", "/en/prices"],
  ["/verificare-nivel", "/en/level-check"],
  ["/booking", "/en/booking"],
  ["/quiz", "/en/quiz"],
  ["/te-ajutam", "/en/find-your-page"],
  ["/contact", "/en/contact"],
  ["/despre-noi", "/en/about-us"],
  ["/recenzii", "/en/reviews"],
  ["/rezervari", "/en/my-bookings"],
  ["/contul-meu", "/en/my-account"],
  ["/privacy", "/en/privacy"],
  ["/stergere-date", "/en/data-deletion"],
  ["/terms", "/en/terms"],
  ["/cursuri", "/en/courses"],
  ["/cursuri/grup", "/en/courses/group"],
  ["/cursuri/private", "/en/courses/private"],
  ["/cursuri/copii", "/en/courses/children"],
  ["/cursuri/adulti", "/en/courses/adults"],
  ...(["a1", "a2", "b1", "b2", "c1", "c2"] as const).map(
    (id) =>
      [`/cursuri/grup/${id}`, `/en/courses/group/${id}`] as [string, string],
  ),
];

export function hreflangPairs(): Map<string, { ro: string; en: string }> {
  const pairs = new Map<string, { ro: string; en: string }>();
  const add = (ro: string, en: string) => {
    const pair = { ro, en };
    pairs.set(ro, pair);
    pairs.set(en, pair);
  };
  for (const [ro, en] of LANDING_PAIRS) add(ro, en);
  // A consolidated post is left out — its canonical already points at the
  // survivor, and hreflang on a canonicalised URL is the contradiction this
  // file avoids everywhere else.
  for (const p of BLOG_POSTS) {
    if (p.canonicalTo) continue;
    add(`/blog/${p.slug}`, `/en/blog/${p.slug}`);
  }
  add("/blog", "/en/blog");
  add("/", "/en");
  for (const [ro, en] of COURSE_PAIRS) add(ro, en);
  return pairs;
}

/**
 * FAQPage JSON-LD, on the three pages that show the questions. Only what the
 * page actually shows is marked up, because Google requires the structured data
 * to match the visible content.
 */
const FAQ_ROUTES: Record<string, () => { q: string; a: string }[]> = {
  "/": () => featuredFaqs("ro"),
  "/intrebari-frecvente": () => allFaqs("ro"),
  "/en/faq": () => allFaqs("en"),
};

/**
 * Does the server-rendered head already carry this path's FAQPage?
 *
 * The runtime components below emit their own, and unlike <title> and
 * canonical — which carry data-rh so Helmet replaces them — a JSON-LD <script>
 * is appended. So the three pages in FAQ_ROUTES were shipping the FAQPage
 * twice, which Google reads as invalid and drops. The server copy wins: it is
 * the one a crawler that does not run JavaScript ever sees.
 */
export const seoEmitsFaq = (path: string): boolean => path in FAQ_ROUTES;

let routeIndex: Map<string, SeoRoute> | null = null;

/** The route table, keyed by path. */
export function seoRouteFor(path: string): SeoRoute | undefined {
  if (!routeIndex) routeIndex = new Map(allSeoRoutes().map((r) => [r.path, r]));
  return routeIndex.get(path);
}

const RH = { "data-rh": "true" } as const;

interface HeadResult {
  meta: Record<string, string>[];
  links: Record<string, string>[];
  scripts: { type: string; children: string }[];
}

/**
 * The head for one route, in the shape TanStack Router's `head()` returns.
 *
 * An unknown path yields nothing, which leaves the site-wide head from
 * src/routes/__root.tsx in place rather than a half-built one.
 */
/**
 * The title and description this path is served with.
 *
 * For components that render their own Helmet on a bilingual page. Reading the
 * same table the route's head() reads is what keeps the two heads from saying
 * different things, and it is this table that src/test/meta-length.test.ts
 * holds inside the truncation limits — a component-local string is checked by
 * nothing.
 */
export function seoMeta(
  path: string,
): { title: string; description: string } | undefined {
  const r = seoRouteFor(path);
  return r ? { title: r.title, description: r.description } : undefined;
}

export interface SeoHeadOptions {
  /**
   * Query string to append to the canonical and og:url, "?page=2" style.
   *
   * The table below is keyed by path, so a paginated index would otherwise
   * serve page two a canonical pointing at page one — which is a request to
   * drop the articles only page two lists. Used by the blog index routes.
   */
  canonicalSearch?: string;
  /**
   * Page number of a paginated index: page 2+ gets "— Pagina N" / "— Page N"
   * in its title and description, so it no longer repeats page one's
   * (audit P3 SEO #5).
   */
  page?: number;
}

export function seoHead(path: string, opts?: SeoHeadOptions): HeadResult {
  const route = seoRouteFor(path);
  if (!route) return { meta: [], links: [], scripts: [] };

  const url = BASE + (route.path === "/" ? "/" : route.path);
  const lang = route.lang ?? (route.path.startsWith("/en/") ? "en" : "ro");
  const ogLocale = lang === "en" ? "en_US" : lang === "de" ? "de_DE" : "ro_RO";
  const pageSuffix =
    opts?.page && opts.page > 1
      ? ` — ${(route.lang ?? (route.path.startsWith("/en/") ? "en" : "ro")) === "en" ? "Page" : "Pagina"} ${opts.page}`
      : "";
  const title = route.title + pageSuffix;
  const description = route.description + pageSuffix;
  // Canonical (and og:url) point at the consolidation target when set.
  const canonicalHref =
    (route.canonical ? BASE + route.canonical : url) +
    (opts?.canonicalSearch ?? "");

  // A blog article's own cover photo is its link-preview image, and it has to
  // be served from here. The site-wide card in src/routes/__root.tsx is emitted
  // first, and a second og:image rendered by the component afterwards is never
  // the one a scraper reads — Facebook, WhatsApp and X take the first. Served
  // from the route it replaces the site-wide one instead of queueing behind it.
  const coverSlug = route.path.startsWith("/blog/")
    ? route.path.slice("/blog/".length)
    : route.path.startsWith("/en/blog/")
      ? route.path.slice("/en/blog/".length)
      : "";
  const cover = coverSlug ? getBlogCover(coverSlug) : undefined;
  const socialImage = cover ? BASE + cover.src : `${BASE}/og-image.png`;

  const meta: Record<string, string>[] = [
    { ...RH, title },
    { ...RH, name: "description", content: description },
    { ...RH, property: "og:type", content: route.type ?? "website" },
    { ...RH, property: "og:title", content: title },
    { ...RH, property: "og:description", content: description },
    { ...RH, property: "og:url", content: canonicalHref },
    { ...RH, property: "og:locale", content: ogLocale },
    { ...RH, name: "twitter:title", content: title },
    { ...RH, name: "twitter:description", content: description },
  ];
  if (cover) {
    meta.push({ ...RH, property: "og:image", content: socialImage });
    meta.push({
      ...RH,
      property: "og:image:alt",
      content: lang === "en" ? cover.alt.en : cover.alt.ro,
    });
    meta.push({ ...RH, name: "twitter:image", content: socialImage });
  }
  if (route.noindex)
    meta.push({ ...RH, name: "robots", content: "noindex,follow" });

  const links: Record<string, string>[] = [
    { ...RH, rel: "canonical", href: canonicalHref },
  ];

  // hreflang for reciprocal RO/EN twins only, matching what the layouts render
  // at runtime tag for tag. Romanian is x-default: it is the site's primary
  // language, and the RO page is the right landing spot for unmatched locales.
  const pair = hreflangPairs().get(route.path);
  const alt = (hreflang: string, href: string) =>
    links.push({ ...RH, rel: "alternate", hreflang, href });
  if (pair && !route.canonical) {
    alt("ro", BASE + pair.ro);
    alt("en", BASE + pair.en);
    alt("x-default", BASE + pair.ro);
  } else if (isLearnClusterPath(route.path) && !route.canonical) {
    // A cluster member that is not in an RO/EN annotation pair.
    alt("ro", BASE + LEARN_CLUSTER.ro);
    alt("en", BASE + LEARN_CLUSTER.en);
    alt("x-default", BASE + LEARN_X_DEFAULT);
  }

  const scripts: { type: string; children: string }[] = [];
  const faq = FAQ_ROUTES[route.path];
  if (faq) {
    scripts.push({
      type: "application/ld+json",
      children: JSON.stringify(faqJsonLd(faq())),
    });
  }

  if (route.type === "article") {
    if (route.published) {
      meta.push({
        ...RH,
        property: "article:published_time",
        content: route.published,
      });
    }
    if (route.modified) {
      meta.push({
        ...RH,
        property: "article:modified_time",
        content: route.modified,
      });
    }
    meta.push({
      ...RH,
      property: "article:author",
      content: "Ibra — Centrul de Arabă Libaneză",
    });
    scripts.push({
      type: "application/ld+json",
      children: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Article",
        headline: route.title,
        description: route.description,
        datePublished: route.published,
        dateModified: route.modified ?? route.published,
        inLanguage: lang,
        mainEntityOfPage: canonicalHref,
        image: socialImage,
        author: { "@type": "Person", name: "Ibra — Centrul de Arabă Libaneză" },
        publisher: {
          "@type": "Organization",
          name: "Centrul de Arabă Libaneză cu Ibra",
          url: `${BASE}/`,
          logo: { "@type": "ImageObject", url: `${BASE}/favicon.png` },
        },
      }),
    });
  }

  return { meta, links, scripts };
}
