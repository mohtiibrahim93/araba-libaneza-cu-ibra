import { PRICE, formatLei } from "@/lib/pricing";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from "react";
import { useSiteTexts } from "@/hooks/useSiteTexts";
import { HOME_META } from "@/lib/pageMeta";
import { languageCounterpart } from "@/lib/languageRoutes";

type Lang = "ro" | "en";

export const translations = {
  ro: {
    siteTitle: "Arabă Libaneză cu Ibra",
    // Nav
    navHome: "Acasă",
    navCourses: "Cursuri",
    navPricing: "Prețuri",
    navTestimonials: "Recenzii",
    navFaq: "FAQ",
    navContact: "Contact",
    navBlog: "Blog",
    languageLabel: "Alege limba site-ului",
    languageRomanian: "Română",
    languageEnglish: "Engleză",
    navOpenMenuLabel: "Deschide meniul de navigare",
    navCloseMenuLabel: "Închide meniul de navigare",
    mobileEnrollmentCta: "Înscrie-te rapid",
    mobileEnrollmentCtaLabel: "Deschide formularul de înscriere",

    // Hero
    heroBadge: "Cursuri de arabă libaneză · Toate nivelurile",
    heroTitle1: "Vorbește araba libaneză cu încredere.",
    heroTitle2: "Trăiește cultura.",
    heroDesc:
      "În București și online, cu Ibra, profesor nativ din Liban. Scrii cum auzi, în Arabizi, și vorbești din prima lecție.",
    heroCta: "Rezervă lecția gratuită de probă",
    heroExplore: "Programează o discuție",
    heroTrialCta: "Vezi cursurile",
    heroCheck1: "Profesor nativ",
    heroCheck2: "Metodă practică",
    heroCheck3: "Grupe mici",
    heroCheck4: "Online și fizic",
    stepsTitle: "3 pași simpli pentru a începe",
    stepsDesc:
      "De la primul click până la prima conversație în arabă libaneză.",
    step1Title: "Alege cursul potrivit",
    step1Desc:
      "Explorează programele noastre — pentru adulți, tineri sau copii, în grup sau individual, online sau fizic în București.",
    step2Title: "Înscrie-te rapid",
    step2Desc:
      "Completează formularul, rezervă-ți locul și plătește în siguranță online.",
    step3Title: "Începe să vorbești",
    step3Desc: "Din primele lecții comunici în arabă libaneză, cu încredere.",
    stepsCta: "Vezi toate cursurile",
    heroStat1: "21 recenzii Preply",
    heroStat2: "Profesor nativ",
    heroLessons: "370+ lecții",
    heroComplete: "Curs complet A1→C2",
    heroJoin: "5.0★ pe Preply",
    heroHappy: "din 21 recenzii reale",

    // Why choose us
    whyBadge: "De ce noi",
    whyTitle: "De ce să înveți cu Ibra?",
    whyDesc:
      "Credem că limba este mai mult decât cuvinte — este cultură, conexiune și comunitate. Cursurile noastre sunt concepute să te facă să vorbești cu încredere din prima zi.",
    benefit1Title: "Metoda Oral First",
    benefit1Desc:
      "Vorbești din primele lecții — conversația vine înaintea gramaticii, exact cum înveți natural o limbă.",
    benefit2Title: "Arabizi, progresiv",
    benefit2Desc:
      "Scrii în arabizi (araba cu litere latine), fără blocaje: la A1 și A2 doar oral, iar de la B1 sau B2 grupa poate adăuga alfabetul arab, dacă toți cursanții vor.",
    benefit3Title: "Dialectul real al Beirutului",
    benefit3Desc:
      "Înveți araba vorbită pe străzile Libanului, nu doar araba clasică din manuale.",
    benefit4Title: "Cultură și context",
    benefit4Desc:
      "Înveți limba împreună cu obiceiurile, umorul și tradițiile Levantului — fără clișee.",
    benefit5Title: "Progresie structurată",
    benefit5Desc:
      "Curriculum clar pe niveluri A1–C2, cu obiective concrete la fiecare pas.",
    benefit6Title: "Atenție personală",
    benefit6Desc:
      "Grupe mici și feedback constant de la un profesor nativ care te știe pe nume.",
    whyStat2Val: "6+ ani",

    // Programs
    programsBadge: "Programele noastre",
    programsTitle: "Alege-ți calea de învățare",
    programsDesc:
      "Fie că preferi să înveți în grup sau individual, avem opțiunea perfectă pentru tine.",
    tabAdults: "Cursuri Adulți",
    tabKids: "Cursuri Copii",
    programFormatLabel: "Format",
    programDurationLabel: "Durată",
    programConditionsLabel: "Condiții",
    groupBadge: "Învățare în grup",
    groupCardTitle: "Cursuri de Grup",
    groupCardDesc:
      "Învață alături de alții într-un mediu distractiv și interactiv. Perfect pentru a-ți face prieteni noi în timp ce înveți araba libaneză.",
    groupFeat1: "Grupuri mici (max. 6 cursanți online, 8 fizic)",
    groupFeat2: "32–72 de lecții pe nivel (90 min, de 2 ori pe săptămână)",
    groupFeat3: "Activități interactive de grup",
    groupRegister: "Înscrie-te la cursul de grup",
    privateBadge: "Lecții individuale",
    privateCardTitle: "Lecții Private",
    privateFormat: "Online sau fizic",
    privateCardSubtitle:
      "Sesiuni individuale 1-la-1 cu profesor nativ. Orar complet flexibil.",
    programScheduleLabel: "Program",
    privateDurationV2: "60 minute / lecție",
    privateSchedule: "Orar flexibil, stabilit cu profesorul",
    privateConditionsV2: "1-la-1 cu profesorul",
    privatePricePerLesson: "lei / lecție (60 minute)",
    privatePriceDiscountNote: "🎁 −15% la 20 de lecții",
    privatePrice20Label: "20 lecții:",
    privateFeat1v2: "Lecții 1-la-1 cu profesor nativ",
    privateFeat2v2: "Orar complet flexibil",
    privateFeat3v2: "Conținut personalizat pe nevoile tale",
    privateFeat4v2: "Online sau fizic",
    privateFeat5v2: "Progres în ritmul tău",
    privateRegisterV2: "Înscriere lecții private",
    kidsGroupCardTitle: "Cursuri de Grup pentru Copii",
    kidsGroupCardSubtitle:
      "Cursuri adaptate pe grupe de vârstă, într-un mediu prietenos.",
    kidsGroupFormat: "Fizic, la centru",
    kidsGroupFormatNote: "Varianta online o vom adăuga mai târziu, ca opțiune",
    kidsGroupDuration: "60 minute / lecție",
    kidsGroupConditions: "Maximum 6 copii per grupă, maximum 8 lecții pe lună",
    kidsGroupAgeGroupsLabel: "Grupe pe vârstă",
    kidsGroupAgeGroupsValue:
      "Adaptate pe categorii de vârstă, nu pe nivel CEFR",
    kidsGroupFeat1: "Grupe mici (maximum 6 copii)",
    kidsGroupFeat2: "Cursuri adaptate pe vârstă",
    kidsGroupFeat3: "Activități ludice și interactive",
    kidsGroupFeat4: "Profesori cu experiență cu copii",
    kidsPrivateBadge: "Lecții individuale pentru copii",
    kidsPrivateCardTitle: "Lecții Individuale pentru Copii",
    kidsPrivateCardSubtitle:
      "Atenție dedicată, conținut adaptat vârstei și nivelului copilului.",
    kidsPrivateFormat: "Fizic, la centru",
    kidsPrivateFormatNote:
      "Varianta online o vom adăuga mai târziu, ca opțiune",
    kidsPrivateDuration: "60 minute / lecție",
    kidsPrivateConditions: "1-la-1 cu profesorul",
    kidsPrivatePricePerLesson: "lei / lecție (60 minute)",
    kidsPrivatePriceDiscountNote: "🎁 −15% la 20 de lecții",
    kidsPrivatePrice20Label: "20 lecții:",
    kidsPrivateFeat1: "Lecții 1-la-1 adaptate copilului",
    kidsPrivateFeat2: "Orar flexibil",
    kidsPrivateFeat3: "Conținut adaptat vârstei",
    kidsPrivateFeat4: "Fizic, la centru",
    kidsPrivateRegister: "Înscriere lecții individuale",

    // Levels
    levelA1Subtitle: "Nivel A0 → A1",
    levelA2Subtitle: "Nivel A1 → A2",
    levelB1Subtitle: "Nivel A2 → B1",
    levelB2Subtitle: "Nivel B1 → B2",
    levelC1Subtitle: "Nivel B2 → C1",
    levelC2Subtitle: "Nivel C1 → C2",
    levelInPrep: "în curând",

    // Pricing
    privateQuantityLabel: "Câte lecții private vrei să rezervi?",
    privateQuantityHelp:
      "Reducere automată la pachet: −15% de la 20 de lecții.",
    privateQuantityDiscountApplied: "✓ Reducere {p}% aplicată",
    privateQuantityDiscountHint: "Mai {n} lecți(i) până la −{p}%",
    privateQuantityQuickPick: "Pachete populare:",
    privateQuantitySaved: "Economisești {amount} lei",
    privateQuantityPerLesson: "{price} lei / lecție",
    groupMonthsLabel: "Plan de plată",
    groupPlanMonthly: "Abonament lunar",
    groupPlanFull: "Plată integrală",
    groupMonthsHelp:
      "Prima lună o plătești la înscriere; următoarele se plătesc automat în fiecare lună, în ziua de început a cursului, iar abonamentul se oprește singur după ultima lună. La plata integrală în avans primești 15% reducere.",

    // Testimonials
    testimonialsTitle: "Ce spun cursanții noștri",
    testimonialsBadge: "Recenzii Preply · 5.0★ din 21 recenzii",
    testimonialsDesc: "Recenzii reale de la cursanții lui Ibra pe Preply.com.",
    testimonialsAllReviews: "Toate cele 21 recenzii pe Preply.com",
    testimonial1:
      "Unul dintre cei mai buni profesori cu care am lucrat. Foarte cald, blând și talentat, te încurajează și te sprijină constant.",
    testimonial1Author: "Anamaria-Bianca",
    testimonial2:
      "Apreciez abordarea lui și modul în care face lucrurile să pară atât de ușor de înțeles. Lecțiile sunt foarte bine pregătite.",
    testimonial2Author: "Andreea Cristina",
    testimonial3:
      "Ibra este foarte atent și un profesor excelent. Are un mod deosebit de a explica lucrurile clar, iar simțul umorului face învățarea plăcută.",
    testimonial3Author: "Laura",
    testimonial4:
      "Ibra este un profesor remarcabil. Cunoștințele sale de arabă sunt impresionante, dar ceea ce îl diferențiază este abordarea relaxată și prietenoasă.",
    testimonial4Author: "Harry",
    testimonial5:
      "Prima lecție de descoperire pentru un începător absolut a fost foarte revelatoare. A făcut o treabă excelentă explicând diferitele aspecte ale limbii.",
    testimonial5Author: "Razvan",
    testimonial6:
      "Am fost foarte mulțumit de explicațiile și atenția pe care profesorul Ibra a arătat-o. Voi relua sesiunile cu el cu siguranță.",
    testimonial6Author: "Cimpan",

    // FAQ
    faqBadge: "FAQ",
    faqTitle: "Întrebări frecvente",
    faqDesc: "Ai întrebări? Avem răspunsuri.",
    faqSeeAll: "Vezi toate cele {n} de întrebări",
    faqSeeAllHint:
      "Preț, orar, nivel, dialect, gramatică — răspunsuri complete, grupate pe teme.",
    faqPageMetaTitle:
      "Întrebări frecvente despre cursurile de arabă libaneză | Centrul de Arabă Libaneză",
    faqPageMetaDesc:
      "Răspunsuri la întrebările despre araba libaneză: preț, orar, format online sau fizic, cât durează până vorbești, ce dialect să înveți și cum arată gramatica.",
    faqPageH1: "Întrebări frecvente",
    faqPageIntro:
      "Tot ce ne întreabă cursanții înainte să se înscrie — despre preț și orar, despre cât durează până vorbești, despre diferența dintre libaneză și araba standard, și despre gramatică. Dacă nu găsești răspunsul aici, scrie-ne.",
    faqPageBackHome: "Înapoi la pagina principală",
    faqStillQuestions: "Nu ai găsit ce căutai?",
    faqStillQuestionsCta: "Rezervă o lecție de probă gratuită",

    // Contact/CTA
    ctaBadge: "Contactează-ne",
    ctaTitle: "Pregătit să-ți începi călătoria?",
    ctaDesc:
      "Înregistrează-ți interesul și te vom contacta pe WhatsApp pentru a discuta cea mai bună opțiune de învățare pentru tine.",
    ctaWhatsapp: "WhatsApp",
    ctaWhatsappDesc: "Contactează-ne oricând",
    ctaPhone: "Telefon",
    ctaPhoneVal: "+40 763 124 514",
    ctaEmail: "Email",
    ctaEmailVal: "marhaba@centruldearabalibaneza.com",
    ctaLocation: "Locație",
    ctaLocationVal: "Raduga Creative Center, Strada Icoanei 80, București",
    ctaButton: "Scrie-ne pe WhatsApp",
    ctaScheduleTitle: "Programul cursurilor",
    ctaScheduleDesc:
      "Alege varianta potrivită și contactează-ne pentru disponibilitate rapidă.",
    ctaScheduleGroupLabel: "Curs de grup",
    ctaSchedulePrivateLabel: "Private individuale",
    ctaSchedulePrivateValue:
      "Program flexibil · sesiuni de 60 minute · online sau fizic",
    ctaScheduleKidsLabel: "Curs copii",
    ctaScheduleKidsValue:
      "Momentan nu avem cursuri pentru copii. Când pornesc, vor fi fizic, la centru.",

    // Group Form
    groupSubmitting: "Se trimite...",
    mainLeadTitle: "Alege cursul și înscrie-te",
    mainLeadDesc:
      "Alege tipul de curs și formatul, apoi lasă-ne datele tale. Pașii următori apar imediat după trimitere.",
    mainLeadCourseTypeLabel: "Tip curs",
    mainLeadCourseTypePlaceholder: "Alege tipul de curs",
    mainLeadLevelLabel: "Nivel CEFR",
    mainLeadLevelPlaceholder: "Alege nivelul tău",
    mainLeadLevelHelp:
      "Nu ești sigur? Alege A1 (începător) sau scrie-ne în mesaj.",
    mainLeadCourseGroup: "Curs de grup",
    mainLeadCoursePrivate: "Lecții private individuale",
    mainLeadCourseKids: "Curs pentru copii",
    mainLeadMessageLabel: "Mesaj opțional",
    mainLeadMessagePlaceholder: "Obiectivul tău sau alte detalii utile",
    mainLeadSubmit: "Trimite cererea și vreau să fiu apelat(ă)",
    mainLeadSuccessTitle: "Cererea a fost trimisă",
    mainLeadSuccessDesc: "Mulțumim! Mai jos vezi pașii următori.",
    mainLeadSuccess: "Înscrierea a fost trimisă!",
    mainLeadError: "A apărut o eroare. Încearcă din nou.",
    mainLeadErrorCourseType:
      "Alege un tip de curs valid (Grup, Privat sau Copii).",
    mainLeadErrorFormat: "Alege un format: față în față sau online.",
    mainLeadErrorKidsFormat:
      "Alege un format. Cursul pentru copii pornește fizic, la centru; varianta online o vom adăuga mai târziu.",
    mainLeadErrorLevel: "Selectează nivelul tău (A1–B2) pentru cursul de grup.",
    mainLeadCallbackNote:
      "Acesta este un formular de contact: după trimitere, te apelăm pentru confirmarea detaliilor.",
    mainLeadLocationLabel: "Locație",
    mainLeadLocationPlaceholder: "Alege orașul / zona",
    mainLeadLocationHelp:
      "Locațiile fizice depind de profesori și centrele disponibile.",
    mainLeadLocationBucharestCentru: "București — Centru (Raduga)",
    mainLeadOnlineInfoTitle: "Cursuri online",
    mainLeadOnlineInfoDesc:
      "Toate sesiunile online se țin pe Zoom. După confirmarea înscrierii, primești pe email linkul, ora exactă și materialele.",
    mainLeadErrorLocation: "Alege o locație fizică pentru curs.",

    // Level assessment quiz
    levelQuizDontKnow: "Nu știu ce nivel am",
    levelQuizTitle: "Descoperă nivelul tău",
    levelQuizDesc:
      "Răspunde la câteva întrebări scurte pentru a afla ce nivel CEFR ți se potrivește.",
    levelQuizQ1: "Poți citi literele arabe?",
    levelQuizQ2: "Poți să te prezinți în arabă?",
    levelQuizQ3: "Poți comanda mâncare la restaurant în arabă?",
    levelQuizQ4: "Poți povesti ce ai făcut ieri?",
    levelQuizYes: "Da",
    levelQuizNo: "Nu",
    levelQuizResultPrefix: "Nivelul tău estimat: {level}",
    levelQuizApply: "Folosește acest nivel",
    levelQuizRestart: "Reîncepe",

    // Private Form
    privateFormatPhysical: "Față în față (fizic)",
    privateFormatOnline: "Online",

    // Kids Form
    kidsParentName: "Numele părintelui",
    kidsChildName: "Numele copilului",
    kidsChildNamePlaceholder: "ex: Maria",
    kidsChildAge: "Vârsta copilului",
    kidsChildAgePlaceholder: "ex: 8 ani",
    kidsFormatNote:
      "Fizic, la centru (varianta online o vom adăuga mai târziu, ca opțiune). Orarul îl stabilim când pornește grupa.",

    // Center select

    // GDPR
    gdprConsent: "Sunt de acord cu prelucrarea datelor personale conform",
    gdprPrivacy: "Politicii de Confidențialitate",
    gdprRequired: "Trebuie să accepți politica de confidențialitate.",
    recaptchaNotice:
      "Acest site este protejat de reCAPTCHA și se aplică Politica de Confidențialitate și Termenii Google.",
    // The two links that have to accompany the sentence above. Short labels:
    // the sentence already names them, these are the places to click.
    recaptchaPrivacyShort: "Politica de confidențialitate",
    recaptchaTermsShort: "Termeni",
    recaptchaFailed:
      "Verificarea de securitate a eșuat. Te rugăm să încerci din nou.",

    // Cookie consent banner
    cookieTitle: "Cookie-uri",
    cookieMessage:
      "Folosim cookie-uri esențiale ca site-ul să funcționeze. Cu acordul tău, folosim și cookie-uri de analiză și publicitate (Google Analytics, Google Ads, Meta Pixel), ca să vedem ce funcționează pe site.",
    cookieAcceptAll: "Acceptă toate",
    cookieEssentialOnly: "Doar esențiale",
    cookiePrivacyLink: "Politica de confidențialitate",

    // Payment instructions
    paymentTitle: "Instrucțiuni de plată",
    paymentDesc: "Poți plăti prin una din următoarele metode:",
    paymentCash:
      "Cash la centru (Raduga Creative Center, București) — doar dacă poți ajunge fizic",
    paymentTransfer: "Transfer bancar",
    paymentIban: "IBAN: contactează-ne pe WhatsApp pentru detalii",
    paymentPaypal: "PayPal (contactează-ne pentru detalii)",
    paymentNote:
      "Dacă plătești cash la centru, prin transfer bancar sau prin PayPal, te contactăm pe WhatsApp în 24–48 de ore după înscriere ca să finalizăm plata.",
    paymentWhatsapp: "Contactează-ne pe WhatsApp",
    paymentPrimaryCta: "Plătește acum cu cardul",
    paymentAlternativesToggle: "Vezi alte metode de plată",
    paymentAlternativesHide: "Ascunde alte metode",
    // Shown with the alternatives while nothing is paid yet. The methods stay
    // available; what changes is that none of them holds the place by itself.
    paymentAlternativesUnpaid:
      "Locul nu e rezervat până nu intră plata. Cu cardul e instant. Prin numerar, transfer sau PayPal ți-l ținem doar după ce confirmăm că banii au ajuns.",
    paymentAlternativesUnpaidSeat:
      "Grupele au locuri limitate, așa că până atunci locul poate fi luat de altcineva.",
    paymentSecure: "Plată securizată · 3D Secure · SSL",
    successNextStepsTitle: "Ce urmează?",
    successStepConfirm:
      "Îți scriem pe WhatsApp în câteva ore (cel mult într-o zi lucrătoare) ca să ne cunoaștem.",
    successStepPay: "Plata este cea care îți confirmă locul.",
    successStepWelcome:
      "În cel mult 24 de ore de la plată primești mesajul de bun venit, cu tot ce îți trebuie înainte de prima lecție.",
    successStepChanges:
      "Orice modificare o anunțăm din timp. Dacă nu primești niciun anunț, totul decurge exact cum a fost stabilit și plătit.",
    successAgain: "Trimite o cerere nouă",

    // Cookie consent

    // Auth page
    authTitle: "Autentificare",
    authDesc: "Continuă cu contul tău Google pentru a-ți accesa panoul.",
    authGoogle: "Continuă cu Google",
    authError: "Autentificarea a eșuat. Te rugăm să încerci din nou.",

    // Common
    labelName: "Nume complet",
    labelPhone: "Telefon",
    labelEmail: "Email",
    labelFormat: "Format dorit",
    placeholderName: "Ion Popescu",
    placeholderPhone: "7XX XXX XXX",
    placeholderEmail: "ion@email.com",

    footer: "© 2026 Arabă Libaneză cu Ibra. Toate drepturile rezervate.",
    footerTagline:
      "Învață arabă libaneză autentică cu un profesor nativ, în București sau online.",
    footerQuickLinks: "Navigare",
    footerContact: "Contact",
    footerLegal: "Legal",
    footerPrivacy: "Politica de confidențialitate",
    footerTerms: "Termeni și condiții",

    instructorBadge: "Profesorul tău",
    instructorPreplyBadge: "Profil Preply 5.0★",
    socialProofPreplyMeta: "5.0★ · 21 recenzii verificate",
    instructorTitle: "Mar7aba! Sunt Ibra.",
    instructorBio1:
      "Sunt vorbitor nativ de arabă libaneză, stabilit în București de peste 10 ani. Cu 6+ ani de experiență în predare pe platforme precum Preply.com și altele, am ajutat zeci de cursanți să descopere frumusețea limbii și culturii libaneze.",
    instructorBio2:
      "Cursurile mele combină conversația practică cu perspective culturale autentice — de la expresii de zi cu zi până la tradițiile culinare libaneze. Abordarea mea se bazează pe comunicare reală, nu doar gramatică.",
    instructorStat1: "10+ ani",
    instructorStat1Label: "În București",
    instructorStat2: "6+ ani",
    instructorStat2Label: "Experiență predare",
    instructorStat3: "5.0★",
    instructorStat3Label: "Rating Preply",

    // Footer extra nav
    navWhy: "De Ce Noi",
    navEnroll: "Înscrie-te",

    // Hero extras
    heroTrustStudents: `de la ${PRICE.groupFromOnline} LEI/lună`,

    // Cultural value section
    cultureBadge: "O Perspectivă Mai Largă",
    cultureTitle: "Mai mult decât o limbă — o cultură",
    cultureDesc:
      "Învățarea arabei libaneze deschide uși spre moștenire, carieră și conexiuni umane reale.",
    culture1Title: "Conexiunea cu Moștenirea",
    culture1Desc:
      "Reconectează-te cu rădăcinile, familia și tradițiile Levantului prin limba lor vie.",
    culture2Title: "Oportunități Profesionale",
    culture2Desc:
      "Diplomație, business, jurnalism și ONG-uri din Orientul Mijlociu — araba deschide piețe.",
    culture3Title: "Fluență Autentică",
    culture3Desc:
      "Vorbește dialectul real al străzilor din Beirut, nu doar araba clasică din manuale.",
    cultureCta: "Începe Călătoria",

    // Curriculum section
    bookingPlaceholder:
      "Calendarul de programări va fi disponibil în curând. Pentru a rezerva o sesiune, contactează-ne pe WhatsApp.",
    // Capacity / waitlist / calendly
    capSeatsLabel: "locuri ocupate",
    capNeedToStart: "Mai e nevoie de {n} pentru a începe grupa",
    capFull: "Grupa este completă",
    capSpotsLeft: "{n} locuri rămase",
    capForming: "Grup în formare — primii {n} cursanți confirmă startul",
    kidsWaitlistTitle: "Lista de așteptare — Curs Copii",
    kidsWaitlistDesc:
      "Grupa începe doar la minimum 4 copii. Plătește un avans rambursabil de 175 LEI (25%) ca să-ți păstrăm locul. Restul de 525 LEI se achită la startul cursului.",
    kidsWaitlistCheckbox:
      "Vreau să plătesc avansul de 175 LEI acum (rambursabil dacă grupa nu pornește)",
    kidsWaitlistRedirect: "Te redirecționez către plata securizată Stripe…",
    kidsDepositFailedDesc:
      "Înscrierea ta a fost înregistrată, dar plata avansului nu a putut fi inițiată. Poți încerca din nou sau ne poți contacta pe WhatsApp.",
    kidsDepositRetryCta: "Încearcă din nou plata avansului",
    bookingIntroTitle: "Ultimul pas: rezervă-ți sesiunea gratuită de probă",
    bookingIntroDesc:
      "50 de minute cu Ibra — vorbim despre obiectivele tale și îți răspund la întrebări. Prima sesiune este gratuită.",
    trialPageTitle: "Lecție gratuită de probă",
    // "Fără obligații" stopped being the whole truth when the scheduler grew a
    // Stripe card confirmation: the visitor met the card only after clicking
    // through, which is the worst place to learn about it. Say it up front.
    trialPageSubtitle:
      "50 de minute, 0 lei. Îți confirmi locul cu cardul, fără nicio plată. Online oricând, sau fizic în București, rezervat cu cel puțin 24 de ore înainte.",
    trialPageSeoTitle: "Lecție gratuită de arabă libaneză | Ibra",
    trialPageSeoDesc:
      "Rezervă o lecție gratuită de 50 de minute cu Ibra. Proba costă 0 lei; locul se confirmă cu cardul, fără plată.",
    // Explanatory copy below the form. /trial was 67 words of visible text —
    // thin enough that Google can decline to index it — while being one of the
    // pages we most want indexed. Every claim here is already stated elsewhere
    // on the site or comes from booking_event_types in the database.
    schedulerPhysicalTrialWeekend:
      "La centrul din București, proba se programează cu cel puțin 24 de ore înainte. Pentru o oră mai apropiată, alege online.",
    quizWhatH2: "Ce face chestionarul",
    quizWhatP:
      "Îți pune trei întrebări scurte: pentru cine este cursul, cum preferi să înveți și ce nivel ai. Apoi îți arată ce format ți se potrivește: grupă pe nivel, lecții private 1:1 sau curs pentru copii. Durează în jur de 30 de secunde și nu cere înregistrare.",
    quizNotH2: "Ce nu este",
    quizNotP:
      "Nu e un test de gramatică și nu îți dă o notă — pentru asta există testul de nivel, cu 24 de întrebări. Chestionarul de aici alege doar formatul de curs; nivelul final se confirmă oricum în lecția de probă, în conversație cu Ibra.",
    quizAfterH2: "După ce termini",
    quizAfterP:
      "Primești o recomandare cu pagina cursului potrivit și poți merge direct la lecția de probă gratuită. Nimic nu se trimite automat și nu ești înscris la nimic: recomandarea e doar un punct de plecare.",
    bookingLandingWhichH2: "Care variantă ți se potrivește",
    bookingLandingTrialH3: "Începe cu proba gratuită dacă…",
    bookingLandingTrialLi1:
      "nu ai mai studiat cu noi și vrei să vezi cum arată o lecție;",
    bookingLandingTrialLi2:
      "nu știi de la ce nivel pornești — îl stabilim împreună în conversație (sau îl afli dinainte cu testul de nivel, ~15 minute);",
    bookingLandingTrialLi3:
      "vrei să întrebi ceva înainte să te decizi: orar, ritm, cât durează până vorbești.",
    bookingLandingEnrollH3: "Mergi direct la înscriere dacă…",
    bookingLandingEnrollLi1:
      "știi deja ce format vrei — grupă, lecții 1:1 sau curs pentru copii;",
    bookingLandingEnrollLi2: "ai făcut deja proba și vrei să continui;",
    bookingLandingEnrollLi3:
      "te înscrii pentru altcineva (copil, partener) și ai datele necesare.",
    bookingLandingFormatsH2: "Formatele disponibile",
    bookingLandingFormatsP:
      "Trei trasee, toate cu același profesor nativ. Grupele merg pe niveluri CEFR (A1–C2), cu maximum 6 cursanți online și 8 fizic și două ședințe de 90 de minute pe săptămână. Lecțiile private 1:1 se programează flexibil, în sesiuni de 60 de minute, cu programa adaptată obiectivului tău. Cursul pentru copii (6–11 ani) merge prin joc, poveste și activitate, nu prin gramatică.",
    bookingLandingPricesH2: "Cât costă",
    bookingLandingPricesP:
      "Grupa pornește de la {groupOnline} lei/lună online, respectiv {groupFizic} lei/lună fizic — prețul crește pe măsură ce urci în nivel. Lecțiile private sunt {priv} lei ședința de 60 de minute online ({privFizic} lei fizic), cu −15% la pachetul de 20 de lecții. Plata se face lunar sau integral; plata integrală a cursului are −15%. Proba rămâne 0 lei; cardul se salvează în siguranță doar pentru confirmarea locului.",
    bookingLandingWhichP:
      "Dacă nu ai mai studiat cu noi, începe cu proba gratuită: 50 de minute în care ne cunoaștem, îți răspund la întrebări și stabilim de unde pornești. Dacă știi deja ce vrei — grupă, lecții 1:1 sau curs pentru copii — mergi direct la înscriere.",
    bookingLandingWhereH2: "Unde au loc lecțiile",
    bookingLandingWhereP:
      "Online pe Zoom, de oriunde, sau fizic la Raduga Creative Center, Strada Icoanei 80, București. Proba fizică se programează în orice zi, cu cel puțin 24 de ore înainte; online, în orice zi cu locuri libere.",
    bookingLandingWhenH2: "Când poți rezerva",
    bookingLandingWhenP:
      "Sloturile se rezervă cu cel puțin 12 ore înainte și cu cel mult 30 de zile în avans. Primești confirmarea pe email, cu un link din care poți anula sau reprograma.",
    trialWhatH2: "Ce se întâmplă în lecția de probă",
    trialWhatP:
      "Sunt 50 de minute cu Ibra, profesor nativ din Liban. Vorbim despre motivul pentru care vrei să înveți arabă libaneză — familie, călătorie, muncă sau curiozitate — și îți răspund la întrebări despre cursuri, ritm și program. Nu e un test: nu ai nevoie de nicio pregătire și nu trebuie să știi niciun cuvânt în arabă.",
    trialWhyH2: "De ce merită înainte să te înscrii",
    trialWhyP:
      "Proba există ca să cunoști instructorul, să testezi metoda și să vezi dacă formatul ți se potrivește înainte de a plăti ceva. Dacă după cele 50 de minute simți că nu e pentru tine, nu se întâmplă nimic — nu ceri anulare, nu explici nimic.",
    trialHowH2: "Cum funcționează programarea",
    // These four describe the order of the page, so they moved when the page
    // did: the times come first now, and the details are asked for last.
    trialHowLi1:
      "Alegi formatul — online în orice zi disponibilă, sau fizic la centrul din București, cu cel puțin 24 de ore înainte.",
    trialHowLi2: "Alegi singur intervalul, din sloturile libere din calendar.",
    trialHowLi3: "Completezi numele, emailul și telefonul.",
    trialHowLi4:
      "Îți confirmi locul cu cardul prin Stripe — 0 lei acum — și primești confirmarea pe email, cu detaliile întâlnirii.",
    trialRulesH2: "Bun de știut",
    trialRulesLi1:
      "Lecția de probă este gratuită și se oferă o singură dată de persoană.",
    trialRulesLi2:
      "Se rezervă cu cel puțin 12 ore înainte și cu cel mult 30 de zile în avans.",
    trialRulesLi3:
      "Poți anula sau reprograma gratuit cu cel puțin 24 de ore înainte, din linkul primit pe email.",
    trialRulesLi4: `Proba costă 0 lei; cardul se salvează în siguranță la confirmarea locului. Dacă nu te prezinți sau anulezi mai târziu de 24 de ore, se încasează de pe card ${PRICE.noShowFee} lei, cât o lecție privată. Taxa poate fi rambursată dacă o contești.`,

    trialFormSubmitting: "Se salvează…",
    trialFormCta: "Continuă spre programare",
    trialQuizCta: "Vrei o lecție gratuită de probă mai întâi?",
    trialFunnelTitle: "Pâlnie de conversie probă",
    trialFunnelSubtitle:
      "Vezi cum trec leadii de la proba gratuită la înscrierea plătită.",
    trialFunnelStepRegistered: "Înscrieri probă",
    trialFunnelStepBooked: "Slot programat",
    trialFunnelStepAttended: "Probă susținută",
    trialFunnelStepConverted: "Convertit la curs plătit",
    // Booking — extra
    navBooking: "Programare",
    navAccount: "Contul meu",
    bookingAddToCalendar: "Adaugă în calendar (.ics)",
    bookingManageButton: "Gestionează programarea",
    bookingRescheduleHelp:
      "Selectează ziua și ora dorită. Programarea va fi mutată automat.",
    bookingGdprRequired:
      "Trebuie să accepți politica de confidențialitate pentru a putea rezerva.",
    bookingFormatOnline: "Online (Zoom)",
    bookingFormatPhysical: "Fizic (București)",
    bookingZoomLinkLabel: "Link-ul Zoom pentru lecție",
    bookingZoomNotice:
      "Te vei conecta prin Zoom. Link-ul va fi trimis pe email.",
    bookingPaidDesc:
      "Alege un slot disponibil pentru lecția ta privată de arabă libaneză. Confirmare pe email. Te vei conecta prin Zoom — link-ul va fi trimis pe email.",
    // Common shared
    // Index page payment toasts & SEO
    paymentSuccessPrivate: "Plata reușită! 🎉 Programează-ți lecția acum.",
    paymentSuccessPrivateCta: "Programează",
    paymentSuccessGeneric:
      "Plata a fost procesată cu succes! 🎉 Te vom contacta în curând.",
    paymentCanceled: "Plata a fost anulată. Poți încerca din nou oricând.",
    referralCodeLabel: "Cod de referință (opțional)",
    referralCodePlaceholder: "Ai un cod de la un prieten?",
    // Thank you page
    thankYouTitle: "Mulțumim pentru înregistrare!",
    thankYouSubtitle:
      "Plata ta a fost confirmată. Abia așteptăm să te avem alături!",
    thankYouSubtitleUnconfirmed:
      "Confirmarea plății și pașii următori îți vin pe email.",
    thankYouSeoTitle: "Mulțumim! — Înregistrare confirmată",
    thankYouSeoDescription:
      "Înregistrarea ta a fost confirmată. Verifică-ți emailul pentru detalii despre cursul de arabă libaneză.",
    thankYouOrderSummary: "Sumar comandă",
    thankYouCourseType: "Tip curs",
    thankYouSchedule: "Program",
    thankYouAmount: "Sumă plătită",
    thankYouEmail: "Email",
    thankYouCourseGroup: "Curs de Grup",
    thankYouCoursePrivate: "Lecție Privată",
    thankYouCourseKids: "Curs Copii (avans)",
    thankYouScheduleGroup: "Vezi orarul în emailul de confirmare",
    thankYouSchedulePrivate: "Programează-ți slotul preferat",
    thankYouScheduleKids: "Te contactăm pentru programare",
    thankYouNextStepsTitle: "Ce urmează:",
    thankYouStep1Title: "Verifică-ți emailul",
    thankYouStep1Desc:
      "Vei primi un email de confirmare cu toate detaliile în câteva minute.",
    thankYouStep2Title: "Îți scriem cu detaliile",
    thankYouStep2Desc:
      "În 24 de ore de la plată îți scriem cu link-ul Zoom (online) sau adresa centrului (fizic) și materialele.",
    thankYouStep3Title: "Prima ta lecție",
    thankYouStep3Desc:
      "Ne vedem la prima lecție! Vino cu întrebări și entuziasm.",
    thankYouInviteTitle: "Învață cu un prieten",
    thankYouInviteDesc:
      "Trimite link-ul unui prieten care vrea să învețe arabă libaneză.",
    thankYouInviteCta: "Invită un prieten",
    thankYouInviteCopied: "Link copiat în clipboard!",
    thankYouShareMessage: "Învăț arabă libaneză cu Ibra. Înscrie-te și tu!",
    thankYouSchedulePrivateCta: "Programează celelalte lecții",
    thankYouBackHome: "Înapoi la pagina principală",
    thankYouLoading: "Se încarcă detaliile...",
    thankYouError:
      "Nu am putut încărca detaliile plății, dar înregistrarea ta a fost primită.",
    // 60 characters is where Google truncates; the old wording was 64 and
    // also disagreed with the title the prerender writes into the static head.
    homeSeoTitle: HOME_META.ro.title,
    homeSeoDescription: HOME_META.ro.description,
    // Booking page (per-type)
    bookingPageTitlePaid: "Programează-ți lecția",
    bookingPageTitleTrial: "Lecție gratuită de probă",
    bookingPageSeoTitlePaid: "Programează-ți lecția",
    bookingPageSeoTitleTrial: "Lecție gratuită de probă",
    bookingPageSubtitlePaid:
      "Alege un slot disponibil. Vei primi confirmarea pe email.",
    bookingPageSubtitleTrial:
      "50 de minute, gratuit. Vei primi confirmarea pe email.",
    bookingTrialSeoDesc:
      "Programează o lecție gratuită de 50 de minute de arabă libaneză. 0 lei; locul se confirmă cu cardul, confirmare pe email.",
    // NativeScheduler
    schedulerNameRequired: "Completează numele și emailul",
    nameRequiredError: "Completează numele.",
    schedulerSlotTaken: "Slotul tocmai a fost rezervat. Alege altul.",
    schedulerSlotNotForFormat:
      "Ora aleasă nu se poate rezerva la centru: proba fizică se programează cu cel puțin 24 de ore înainte. Alege altă oră sau online.",
    schedulerBookingFailed: "Rezervarea a eșuat. Încearcă din nou.",
    schedulerLoadingSlots:
      "Verificăm în calendarul lui Ibra orele libere din următoarele zile… durează câteva secunde.",
    schedulerNoSlots30d:
      "Nu sunt sloturi disponibile în următoarele 30 de zile. Scrie-ne pe WhatsApp.",
    schedulerNoTimesToday: "Nicio oră disponibilă în această zi.",
    tzToggleLabel: "Afișează în fusul meu orar",
    tzYourTime: "Ora ta",
    schedulerBackToSlots: "Înapoi la sloturi",
    schedulerPickDay: "Alege o zi",
    schedulerNamePlaceholder: "Nume complet",
    schedulerPhonePlaceholder: "Telefon",
    schedulerNotesPlaceholder: "Note (opțional)",
    schedulerConfirmButton: "Confirmă programarea",
    confirmedHeading: "Programarea ta a fost confirmată!",
    confirmedEmailNote: "Vei primi un email cu detaliile.",
    confirmedDateLabel: "Data",
    confirmedTimeLabel: "Ora",
    confirmedCourseLabel: "Curs",
    confirmedFormatLabel: "Format",
    confirmedBackHome: "Înapoi la pagina principală",
    icsTitlePrefix: "Lecție Arabă Libaneză",
    icsManageLabel: "Gestionează",
    icsZoomLabel: "Zoom",
    // BookingManage page
    manageHeading: "Programarea ta",
    manageLoading: "Se încarcă…",
    manageNotFound: "Programarea nu a fost găsită.",
    manageStatusConfirmed: "Confirmată",
    manageStatusCancelled: "Anulată",
    manageStatusRescheduled: "Reprogramată",
    manageStatusCompleted: "Finalizată",
    manageRescheduleButton: "Reprogramează",
    manageCancelButton: "Anulează",
    manageRescheduleBack: "Înapoi, păstrez ora",
    manageCancelledNotice: "Această programare a fost anulată.",
    manageConfirmCancel: "Sigur anulezi programarea?",
    manageCancelKeep: "Înapoi, păstrez programarea",
    manageCancelYes: "Da, anulez",
    manageCancelledToast: "Programare anulată",
    manageRescheduledToast: "Programare reprogramată",
    manageSlotTaken: "Slotul tocmai a fost rezervat.",
    manageGenericError: "A apărut o eroare. Încearcă din nou.",
    manageRescheduleDialogTitle: "Reprogramează lecția",
    manageRescheduleConfirmTitle: "Confirmă reprogramarea",
    manageRescheduleFromLabel: "Muți lecția de la",
    manageRescheduleToLabel: "la",
    manageRescheduleConfirmQuestion: "Vrei să confirmi?",
    manageCurrentSlotBadge: "Programarea ta actuală",
    manageConfirmCta: "Confirmă",
    manageTooLateTitle: "Prea târziu pentru modificări online",
    manageTooLateBody:
      "Lecția ta începe în mai puțin de 24 de ore, așa că nu mai poate fi anulată sau reprogramată de aici. Ora rămâne rezervată pentru tine.",
    manageTooLateEmergency:
      "Dacă a apărut o urgență reală, scrie-ne pe WhatsApp și explică pe scurt ce s-a întâmplat. Fiecare situație este analizată individual.",
    manageWhatsAppCta: "Scrie-ne pe WhatsApp",
    manageTooLateToast:
      "Lecția începe în mai puțin de 24 de ore. Scrie-ne pe WhatsApp.",
    manageSlotNotBookable:
      "Intervalul ales nu mai poate fi rezervat. Alege altul din listă.",
    // Legal pages SEO
    termsSeoTitle: "Termeni și Condiții — Centrul de Arabă Libaneză",
    termsSeoDescription:
      "Termenii și condițiile de utilizare a serviciilor educaționale oferite de Centrul de Arabă Libaneză.",
    privacySeoTitle:
      "Politica de Confidențialitate — Centrul de Arabă Libaneză",
    privacySeoDescription:
      "Cum colectăm, folosim și protejăm datele tale personale conform GDPR la Centrul de Arabă Libaneză.",
    // Find your track quiz
    quizBadge: "Găsește cursul potrivit",
    programsQuizLink: "Nu ești sigur? Fă quiz-ul →",
    programsLevelTestLink:
      "Știi deja ceva arabă libaneză? Fă testul de nivel (15 min) →",
    quizBackToCourses: "Înapoi la cursuri",
    quizTitle: "În 30 de secunde îți recomandăm cursul potrivit pentru tine",
    quizDesc:
      "Răspunde la câteva întrebări scurte și îți arătăm exact ce ți se potrivește.",
    quizStepLabel: "Pasul {n} din {total}",
    quizBack: "← Înapoi",
    quizRestart: "Începe din nou",
    quizQ1: "Ce vrei să înveți?",
    quizQ1OptSelf: "Arabă pentru mine",
    quizQ1OptSelfDesc: "Vreau să învăț arabă libaneză pentru mine.",
    quizQ1OptKids: "Arabă pentru copilul meu",
    quizQ1OptKidsDesc: "Caut un curs pentru copilul meu.",
    quizQ2: "Cum preferi să înveți?",
    quizQ2OptGroup: "Într-un grup mic, la preț mai bun",
    quizQ2OptGroupDesc:
      "Înveți alături de alți cursanți, cu un preț mai accesibil.",
    quizQ2OptPrivate: "Doar eu și profesorul",
    quizQ2OptPrivateDesc: "Atenție 100% pe ritmul și obiectivele tale.",
    quizQ3: "Ce nivel ai?",
    quizQ3OptA1: "Încep de la zero",
    quizQ3OptA2: "Știu bazele",
    quizQ3OptB1: "Pot conversa simplu",
    quizQ3OptB2: "Conversație fluentă",
    quizQ3NotSure: "Nu știi ce nivel ai?",
    quizQ3Placement: "Fă testul de nivel (~15 min)",
    quizLevelTestPrompt: "Cauți testul de nivel, nu o recomandare de curs?",
    quizLevelTestCta: "Fă testul de nivel — 24 de întrebări, ~15 minute",
    quizResultTitle: "Cursul potrivit pentru tine",
    quizResultGroupTitle: "Curs de Grup — nivel {level}",
    quizResultGroupDesc:
      "Grupuri mici, un profesor nativ și un preț prietenos.",
    quizResultPrivateTitle: "Lecții Private 1-la-1",
    quizResultPrivateDesc:
      "Program flexibil și atenție 100% pe obiectivele tale.",
    quizResultKidsTitle: "Arabă pentru Copii",
    quizResultKidsDesc:
      "Cursul pentru copii nu s-a deschis încă. Lasă-ne datele și te anunțăm când pornește.",
    quizResultPriceFromGroup: "de la {price} LEI / lună",
    quizResultPricePrivate: `${PRICE.privateOnline} LEI online · ${PRICE.privateFizic} LEI fizic / ședință`,
    quizResultPriceKids: "Te anunțăm când se deschide",
    quizContinueCta: "Continuă la înscriere",
    quizCompareAll: "Sau compară toate opțiunile →",
    // Comparison panel
    compareTitle: "Compară toate opțiunile",
    compareSubtitle:
      "Vezi diferențele între cursul de grup, lecțiile private și cursul pentru copii.",
    compareRowPrice: "Preț / lună (de la)",
    compareRowStudents: "Cursanți per clasă",
    compareRowFlexibility: "Flexibilitate program",
    compareRowFormat: "Format",
    compareRowBestFor: "Cel mai bun pentru",
    compareRowDiscounts: "Reduceri disponibile",
    compareGroupLabel: "Grup",
    comparePrivateLabel: "Privat",
    compareKidsLabel: "Copii",
    compareGroupPrice: `${PRICE.groupFromOnline}–${formatLei(PRICE.groupToOnline)} LEI / lună`,
    comparePrivatePrice: `${PRICE.privateOnline} LEI online · ${PRICE.privateFizic} LEI fizic / ședință`,
    compareKidsPrice: `${PRICE.kidsMonthly} LEI online · ${PRICE.kidsMonthlyFizic} LEI fizic / copil`,
    compareGroupStudents: "online max. 6 (min. 3) · fizic max. 8 (min. 4)",
    comparePrivateStudents: "1",
    compareKidsStudents: "max. 6",
    compareGroupFlexibility:
      "Fix: 2 lecții de 90 min pe săptămână — fiecare grupă are propriile zile și ore, iar unde a ajuns fiecare grupă în desfășurare vezi live pe site",
    comparePrivateFlexibility: "Flexibil (tu alegi)",
    compareKidsFlexibility: "Fix: max. 8 lecții de 60 min pe lună",
    compareGroupFormat: "Online & Fizic",
    comparePrivateFormat: "Online & Fizic",
    compareKidsFormat: "Fizic",
    compareGroupBestFor: "Învățare socială, buget redus",
    comparePrivateBestFor: "Obiective specifice, ritm personalizat",
    compareKidsBestFor: "Copii 6–11 ani, învățare prin joc",
    compareGroupDiscounts: "−15% la plata integrală a cursului în avans",
    comparePrivateDiscounts: "−15% la 20 de lecții",
    compareKidsDiscounts: "Curs încă nedeschis — anunță-mă",
    compareSelectGroup: "Alege Grup",
    compareSelectPrivate: "Alege Privat",
    compareSelectKids: "Alege Copii",
    compareBackToQuiz: "← Înapoi la quiz",
    // Spots availability badge (group cohort)
    spotsWaitlist: "Lista de așteptare",
    spotsFizic: "fizic",
    spotsOnline: "online",
    spotsFormatFull: "listă",
    spotsSeatsShort: "{n} locuri",
    spotsSeatShortOne: "1 loc",
    // Trust band
    trustStudents: "21 recenzii Preply · 5.0★",
    trustNative: "Profesor nativ",
    trustRefund:
      "Banii înapoi cu 7 zile înainte de start (minus comisionul Stripe)",
    trustReviews: "5.0/5 recenzii",
    // Cohorts (group)
    cohortPickerLabel: "Alege cohorta",
    cohortPickerHelp: "Selectează data de start care ți se potrivește.",
    cohortPickerLoading: "Se încarcă cohortele…",
    cohortPickerEmpty:
      "Momentan nu sunt cohorte deschise pentru acest nivel. Te punem pe lista de așteptare.",
    cohortPickerEmptyEn:
      "Momentan nu sunt grupe predate în engleză pentru acest nivel. Te punem pe lista de așteptare și te anunțăm când deschidem una.",
    cohortLangRo: "Predat în română",
    cohortLangEn: "Predat în engleză",
    cohortStartsOn: "Start",
    cohortStartedOn: "A început pe",
    cohortEndsOn: "Se încheie",
    cohortEndEstimate: "estimativ",
    cohortSeatsLeft: "locuri rămase",
    cohortFull: "Lista de așteptare",
    // Status badges (§32, §46) — surfaced on cohort cards
    cohortStatusForming: "În formare",
    cohortStatusMinReached: "Minim atins",
    cohortStatusConfirmed: "Confirmată",
    cohortStatusInProgress: "În desfășurare",
    // Kids weekly slots
    kidsSlotPickerLabel: "Alege ora săptămânală",
    kidsSlotPickerHelp:
      "Cursurile sunt recurente săptămânal. Alege ziua și formatul preferat.",
    kidsSlotPickerLoading: "Se încarcă orele…",
    kidsSlotPickerEmpty:
      "Momentan nu sunt ore deschise. Lasă-ne datele și te anunțăm.",
    kidsSlotFormatOnline: "Online",
    kidsSlotFormatPhysical: "Fizic — București",
    kidsSlotAllFormats: "Toate",
    kidsSlotEvery: "În fiecare",
    weekdayMon: "Luni",
    weekdayTue: "Marți",
    weekdayWed: "Miercuri",
    weekdayThu: "Joi",
    weekdayFri: "Vineri",
    weekdaySat: "Sâmbătă",
    weekdaySun: "Duminică",
    // Course detail pages (dedicated routes)
    courseBreadcrumbHome: "Acasă",
    courseBreadcrumbCourses: "Cursuri",
    courseOtherCoursesTitle: "Vezi și celelalte cursuri",
    courseSeeAllPrograms: "Vezi toate programele →",
    courseCtaSeeForm: "Înscrie-te acum",
    courseCtaSeeOptions: "Vezi opțiunile",
    programsSeeFullPage: "Vezi pagina completă →",
    activeNowTitle: "Cursuri care încep acum",
    activeNowStartLabel: "Start",
    activeNowRunning: "În desfășurare",
    activeNowToday: "Începe azi",
    activeNowStartsIn: "Începe în {n} zile",
    activeNowFull: "Listă de așteptare",
    // Enrolment note, built from the live cohorts (see src/lib/cohortCopy.ts).
    // The old note stated "start marți 1 și miercuri 2 septembrie 2026" in
    // prose, which was still on the homepage three weeks after those courses
    // had begun.
    cohortNoteRunningSince: "în desfășurare din {date}",
    cohortNoteStartsOn: "începe pe {date}",
    cohortNoteTaughtRo: "în română",
    cohortNoteTaughtEn: "în engleză",
    cohortNoteSeatsOf: "{left} din {max} locuri libere",
    cohortNoteFallback:
      "Grupele A1–C2 pornesc periodic. Scrie-ne și îți spunem exact când începe următoarea.",
    activeNowCta: "Vezi cursul și înscrie-te",

    // /cursuri/grup
    courseGrupMetaTitle:
      "Curs de Grup de Arabă Libaneză (A1–C2) — București & online",
    courseGrupMetaDesc: `Curs de grup de arabă libaneză cu profesor nativ. Niveluri A1–C2, grupe mici (max. 6 online, 8 fizic), fizic în București sau online. De la ${PRICE.groupFromOnline} LEI / lună.`,
    courseGrupH1: "Curs de Grup de Arabă Libaneză",
    courseGrupIntro:
      "Învață araba libaneză într-un grup mic (maximum 6 cursanți online și 8 fizic), cu profesor nativ și un curriculum CEFR clar de la A1 la C2. Cursurile au loc fizic în București sau online, cu lecții de două ori pe săptămână.",
    courseGrupPriceLine: `De la ${PRICE.groupFromOnline} LEI / lună · 6 niveluri (A1 → C2)`,
    courseGrupFeat1: "Grupuri mici — max. 6 cursanți online, 8 fizic",
    courseGrupFeat2: "Curriculum CEFR (A1–C2)",
    courseGrupFeat3: "Două ședințe pe săptămână (90 min)",
    courseGrupFeat4: "Fizic în București sau online via Zoom",

    // /cursuri/private
    coursePrivateMetaTitle:
      "Lecții Private de Arabă Libaneză 1:1 — București & online",
    coursePrivateMetaDesc: `Lecții 1:1 de arabă libaneză cu profesor nativ. Program flexibil, curriculum adaptat ție, fizic în București sau online. ${PRICE.privateOnline} LEI / lecție online, ${PRICE.privateFizic} LEI fizic.`,
    coursePrivateH1: "Lecții Private de Arabă Libaneză",
    coursePrivateIntro:
      "Lecții 1:1 cu profesor nativ, adaptate ritmului și obiectivelor tale. Alege orarul care ți se potrivește, fizic în București sau online prin Zoom. Pachetele cu mai multe lecții vin cu reducere.",
    coursePrivateFeat1: "Curriculum 100% personalizat",
    coursePrivateFeat2: "Program flexibil, tu alegi orele",
    coursePrivateFeat3: "Fizic în București sau online",
    coursePrivateFeat4: "−15% la 20 de lecții plătite în avans",

    // /cursuri/copii
    courseCopiiMetaTitle: "Cursuri de Arabă Libaneză pentru Copii — București",
    courseCopiiMetaDesc:
      "Cursuri de arabă libaneză pentru copii 6–11 ani, fizic în București. Învățare prin jocuri, activități și povești, cu profesor nativ libanez.",
    courseCopiiH1: "Cursuri de Arabă Libaneză pentru Copii",
    courseCopiiIntro:
      "Cursul pentru copii nu este încă deschis — lasă-ne datele și te anunțăm când pornește. Cursuri concepute special pentru copii (6–11 ani), cu activități, jocuri și povești în arabă libaneză: grupe de maximum 6 copii, lecții de 60 de minute, maximum 8 lecții pe lună. Fizic, la centru; varianta online o vom adăuga mai târziu.",
    courseCopiiFeat1: "Vârste 6–11 ani, grupe pe categorii de vârstă",
    courseCopiiFeat2: "Lecții bazate pe joc și interacțiune",
    courseCopiiFeat3: "Fizic, în București (online mai târziu)",
    courseCopiiFeat4: "Profesor nativ, atmosferă caldă",

    // Course pages — section labels
    coursePageRegisterTitle: "Înscrie-te acum",
    coursePageRegisterDesc:
      "Trei pași: datele tale, ziua și ora, apoi plata. Lecția e confirmată după plată.",

    // Navbar — courses dropdown

    // Course landing — shared
    priceOnlineShort: "Online",
    priceFizicShort: "Fizic",
    priceSurchargeNote:
      "Cursurile fizice sunt cu 40% mai scumpe decât online (acoperă chiria sălii și deplasarea).",
    priceLeiPerMonth: "lei / lună",
    priceFromLabel: "De la",
    priceLeiPerLesson: "lei / lecție",

    // /cursuri/grup — level grid
    grupChooseLevelTitle: "Alege-ți nivelul",
    grupChooseLevelDesc:
      "Curriculum complet pe lecții, ore și obiective pentru fiecare nivel CEFR. Apasă pe nivel pentru detalii și înscriere.",
    grupLevelCardLessons: "lecții",
    grupLevelCardHours: "ore",
    grupLevelCardViewFull: "Vezi curriculum + înscriere →",
    grupLevelInPrepBadge: "În curând · înscrieri viitoare",
    levelPageScheduleLabel: "Program & calendar",

    // Don't know your level block (shared on /cursuri/grup)
    dontKnowLevelTitle: "Nu știi ce nivel ți se potrivește?",
    dontKnowLevelDesc:
      "Sunt 3 moduri rapide de a afla — alege ce ți se potrivește:",
    dontKnowOptQuizTitle: "Fă quiz-ul (30 sec)",
    dontKnowOptQuizDesc:
      "Răspunde la câteva întrebări și îți recomandăm cursul potrivit.",
    dontKnowOptTestTitle: "Test cu profesorul (gratuit)",
    dontKnowOptTestDesc:
      "Programează un test rapid 1:1 cu profesorul, fizic sau online.",
    dontKnowOptWhatsAppTitle: "Vorbim pe WhatsApp",
    dontKnowOptWhatsAppDesc: "Îți răspundem direct și te ajutăm să alegi.",

    // /cursuri/grup/:level — per-level page
    levelPageStatLessons: "Lecții",
    levelPageStatHours: "Ore totale",
    levelPageStatTrack: "Track",
    levelPageCurriculumTitle: "Curriculum complet",
    levelPageOutcomesTitle: "La finalul nivelului poți",
    levelPageRegisterTitle: "Înscrie-te la acest nivel",
    levelPageRegisterDesc:
      "Completează formularul și plătește online — locul în grupă e confirmat după plată.",
    levelPageInPrepTitle: "În curând — înscrieri viitoare",
    levelPageInPrepDesc:
      "Acest nivel se deschide după finalizarea nivelului anterior. Înscrie-te acum și te anunțăm imediat ce se stabilește data de start.",

    // /cursuri/private — MSA partners note
    privatePersonalizedTitle: "Personalizat pentru tine",
    privatePersonalizedDesc:
      "În prima lecție îți testăm nivelul și construim un parcurs adaptat scopului tău: călătorii, familie, muncă, media. Dacă ai nevoie de arabă standard (fuṣḥā / MSA) în loc de libaneză, îți recomandăm parteneri de încredere — la același tarif.",
    privateVsGroupTitle: "Privat sau grup?",
    privateVsGroupDesc:
      "La grup înveți într-o grupă mică — maximum 6 cursanți online și 8 fizic — la un preț mai mic și pe un calendar fix. Privat înseamnă atenție 100%, ritm propriu și program flexibil, la un preț per lecție.",
    privateProcessTitle: "Cum se întâmplă, pas cu pas",
    privateProcessStep1:
      "Completezi datele tale: formatul, câte lecții vrei și cum te contactăm.",
    privateProcessStep2:
      "Alegi ziua și ora — doar pentru prima lecție sau aceeași oră în fiecare săptămână.",
    privateProcessStep3:
      "Plătești și lecția e confirmată. Primești confirmarea pe email, iar Ibra îți scrie ca să se prezinte.",

    // /cursuri/copii — format cards
    copiiFormatChoiceTitle: "Două formate, în funcție de vârstă",
    copiiFormatPrivateTitle: "Privat 1:1 (orice vârstă)",
    copiiFormatPrivateDesc:
      "Lecții individuale cu profesor nativ, ritm adaptat copilului. Fizic, la centru.",
    copiiFormatGroupTitle: "Grup (maximum 6 copii)",
    copiiFormatGroupDesc:
      "Activități prin joc într-o grupă mică, fizic, la centru. Lecții de 60 de minute, maximum 8 pe lună.",

    // /cursuri/copii — curriculum
    copiiCurriculumTitle: "Ce învață copilul tău",
    copiiCurriculumGroupTitle: "În grup — învățare prin joc și interacțiune",
    copiiCurriculumGroupDesc:
      "Copiii învață arabă libaneză într-o atmosferă relaxată, alături de alți copii de aceeași vârstă. Fiecare ședință combină jocuri, cântece și activități creative care îi ajută să acumuleze vocabular natural, fără presiune.",
    copiiCurriculumPrivateTitle: "Privat 1:1 — ritm personalizat",
    copiiCurriculumPrivateDesc:
      "Lecțiile individuale sunt construite în jurul intereselor și ritmului copilului tău. Profesorul adaptează fiecare activitate — mai mult joc, mai multă muzică sau mai mult vocabular — în funcție de ce îl motivează.",
    copiiCurriculumItemGames: "Jocuri interactive și competiții vesele",
    copiiCurriculumItemMusic: "Cântece și ritmuri în arabă libaneză",
    copiiCurriculumItemVocab:
      "Vocabular tematic (animale, culori, familie, zi de zi)",
    copiiCurriculumItemStories: "Povești și scenete simple",
    copiiCurriculumItemWriting:
      "Scris în alfabet arab sau în arabizi, la alegerea părinților",
    copiiCurriculumItemCulture: "Elemente de cultură libaneză adaptate vârstei",

    // /cursuri overview
    cursuriMetaTitle: "Cursuri Arabă Libaneză — Adulți, Tineri, Copii",
    cursuriMetaDesc:
      "Cursuri de arabă libaneză pentru adulți (18+), tineri (12–17) și copii (6–11). Grup sau 1:1, online sau fizic în București. Profesor nativ.",
    cursuriH1: "Cursurile noastre de Arabă Libaneză",
    trackAdultiTitle: "Adulți (18+)",
    trackTineriTitle: "Adolescenți (12–17)",
    trackCopiiTitle: "Copii (6–11)",
    // /cursuri/adulti
    cursAdultiMetaTitle: "Cursuri Arabă Libaneză — Adulți (18+)",
    cursAdultiMetaDesc:
      "Cursuri de arabă libaneză pentru adulți: grup A1–C2 sau lecții 1:1, online sau fizic în București.",
    cursAdultiH1: "Cursuri pentru Adulți (18+)",
    cursAdultiIntro:
      "Două căi pentru adulți: curs de grup cu start pe nivel CEFR, sau lecții 1:1 cu program flexibil.",
    // /cursuri-araba-adolescenti (the teen page; /cursuri/tineri redirects there)
    // Validation
    validPhoneError:
      "Număr invalid. Folosește format +40 7XX XXX XXX, 07XX XXX XXX sau internațional (+...).",
    validEmailError: "Adresă de email invalidă.",
    priceLeiPer90Min: "LEI / lecție 60 min",
  },
  en: {
    siteTitle: "Lebanese Arabic with Ibra",
    navHome: "Home",
    navCourses: "Courses",
    navPricing: "Pricing",
    navTestimonials: "Reviews",
    navFaq: "FAQ",
    navContact: "Contact",
    navBlog: "Blog",
    languageLabel: "Choose site language",
    languageRomanian: "Romanian",
    languageEnglish: "English",
    navOpenMenuLabel: "Open navigation menu",
    navCloseMenuLabel: "Close navigation menu",
    mobileEnrollmentCta: "Register quickly",
    mobileEnrollmentCtaLabel: "Open registration form",

    heroBadge: "Lebanese Arabic Courses · All Levels",
    heroTitle1: "Speak Lebanese Arabic with confidence.",
    heroTitle2: "Live the culture.",
    heroDesc:
      "In Bucharest and online, with Ibra, a native teacher from Lebanon. You write what you hear, in Arabizi, and speak from the first lesson.",
    heroCta: "Book the free trial lesson",
    heroExplore: "Schedule a chat",
    heroTrialCta: "See the courses",
    heroCheck1: "Native teacher",
    heroCheck2: "Practical method",
    heroCheck3: "Small groups",
    heroCheck4: "Online & in-person",
    stepsTitle: "3 simple steps to get started",
    stepsDesc:
      "From the first click to your first conversation in Lebanese Arabic.",
    step1Title: "Choose the right course",
    step1Desc:
      "Explore our programs — for adults, teens or kids, in a group or one-on-one, online or in-person in Bucharest.",
    step2Title: "Register quickly",
    step2Desc: "Fill in the form, reserve your spot and pay securely online.",
    step3Title: "Start speaking",
    step3Desc:
      "From the very first lessons you communicate in Lebanese Arabic, with confidence.",
    stepsCta: "See all courses",
    heroStat1: "21 Preply reviews",
    heroStat2: "Native Teacher",
    heroLessons: "370+ lessons",
    heroComplete: "Complete course A1→C2",
    heroJoin: "5.0★ on Preply",
    heroHappy: "from 21 real reviews",

    whyBadge: "Why Choose Us",
    whyTitle: "Why Learn With Ibra?",
    whyDesc:
      "We believe language is more than words—it's culture, connection, and community. Our courses are designed to get you speaking confidently from day one.",
    benefit1Title: "Oral First method",
    benefit1Desc:
      "You speak from the very first lessons — conversation comes before grammar, the way languages are learned naturally.",
    benefit2Title: "Arabizi, step by step",
    benefit2Desc:
      "You write in Arabizi (Arabic in Latin letters), without roadblocks: A1 and A2 are spoken only, and from B1 or B2 a group can add the Arabic alphabet if all its students want it.",
    benefit3Title: "The real Beirut dialect",
    benefit3Desc:
      "You learn the Arabic spoken on the streets of Lebanon, not just textbook Classical Arabic.",
    benefit4Title: "Culture & context",
    benefit4Desc:
      "You learn the language together with the customs, humour and traditions of the Levant — no clichés.",
    benefit5Title: "Structured progression",
    benefit5Desc: "A clear A1–C2 curriculum with concrete goals at every step.",
    benefit6Title: "Personal attention",
    benefit6Desc:
      "Small groups and constant feedback from a native teacher who knows you by name.",
    whyStat2Val: "6+ yrs",

    programsBadge: "Our Programs",
    programsTitle: "Choose Your Learning Path",
    programsDesc:
      "Whether you prefer learning in a group or one-on-one, we have the perfect option for you.",
    tabAdults: "Adult Courses",
    tabKids: "Kids Courses",
    programFormatLabel: "Format",
    programDurationLabel: "Duration",
    programConditionsLabel: "Conditions",
    groupBadge: "Group Learning",
    groupCardTitle: "Group Classes",
    groupCardDesc:
      "Learn with others in a fun, interactive environment. Perfect for making new friends while learning Lebanese Arabic together.",
    groupFeat1: "Small groups (max 6 students online, 8 in person)",
    groupFeat2: "32–72 lessons per level (90 min, twice a week)",
    groupFeat3: "Interactive group activities",
    groupRegister: "Register for Group Classes",
    privateBadge: "One-on-One",
    privateCardTitle: "Private Lessons",
    privateFormat: "Online or in person",
    privateCardSubtitle:
      "Individual 1-on-1 sessions with a native teacher. Fully flexible schedule.",
    programScheduleLabel: "Schedule",
    privateDurationV2: "60 minutes / lesson",
    privateSchedule: "Flexible schedule, set with the teacher",
    privateConditionsV2: "1-on-1 with the teacher",
    privatePricePerLesson: "lei / lesson (60 minutes)",
    privatePriceDiscountNote: "🎁 −15% for 20 lessons",
    privatePrice20Label: "20 lessons:",
    privateFeat1v2: "1-on-1 lessons with a native teacher",
    privateFeat2v2: "Fully flexible schedule",
    privateFeat3v2: "Content personalized to your needs",
    privateFeat4v2: "Online or in person",
    privateFeat5v2: "Progress at your own pace",
    privateRegisterV2: "Register for private lessons",
    kidsGroupCardTitle: "Group Classes for Kids",
    kidsGroupCardSubtitle: "Age-adapted courses in a friendly environment.",
    kidsGroupFormat: "In person, at the centre",
    kidsGroupFormatNote: "An online option will be added later",
    kidsGroupDuration: "60 minutes / lesson",
    kidsGroupConditions: "Up to 6 children per group, up to 8 lessons a month",
    kidsGroupAgeGroupsLabel: "Age groups",
    kidsGroupAgeGroupsValue: "Adapted by age categories, not by CEFR level",
    kidsGroupFeat1: "Small groups (max. 6 children)",
    kidsGroupFeat2: "Age-adapted courses",
    kidsGroupFeat3: "Fun and interactive activities",
    kidsGroupFeat4: "Teachers experienced with children",
    kidsPrivateBadge: "Private lessons for kids",
    kidsPrivateCardTitle: "Private Lessons for Kids",
    kidsPrivateCardSubtitle:
      "Dedicated attention, content adapted to the child's age and level.",
    kidsPrivateFormat: "In person, at the centre",
    kidsPrivateFormatNote: "An online option will be added later",
    kidsPrivateDuration: "60 minutes / lesson",
    kidsPrivateConditions: "1-on-1 with the teacher",
    kidsPrivatePricePerLesson: "lei / lesson (60 minutes)",
    kidsPrivatePriceDiscountNote: "🎁 −15% for 20 lessons",
    kidsPrivatePrice20Label: "20 lessons:",
    kidsPrivateFeat1: "1-on-1 lessons adapted to the child",
    kidsPrivateFeat2: "Flexible schedule",
    kidsPrivateFeat3: "Age-adapted content",
    kidsPrivateFeat4: "In person, at the centre",
    kidsPrivateRegister: "Register for private lessons",

    // Levels
    levelA1Subtitle: "Level A0 → A1",
    levelA2Subtitle: "Level A1 → A2",
    levelB1Subtitle: "Level A2 → B1",
    levelB2Subtitle: "Level B1 → B2",
    levelC1Subtitle: "Level B2 → C1",
    levelC2Subtitle: "Level C1 → C2",
    levelInPrep: "coming soon",

    privateQuantityLabel: "How many private lessons would you like to book?",
    privateQuantityHelp: "Automatic package discount: −15% from 20 lessons.",
    privateQuantityDiscountApplied: "✓ {p}% discount applied",
    privateQuantityDiscountHint: "{n} more lesson(s) to unlock −{p}%",
    privateQuantityQuickPick: "Popular packs:",
    privateQuantitySaved: "You save {amount} lei",
    privateQuantityPerLesson: "{price} lei / lesson",
    groupMonthsLabel: "Payment plan",
    groupPlanMonthly: "Monthly plan",
    groupPlanFull: "Pay in full",
    groupMonthsHelp:
      "You pay the first month when you sign up; the following months are charged automatically on the course's start day each month, and the subscription stops by itself after the last month. Pay the whole course upfront and get 15% off.",

    testimonialsBadge: "Preply Reviews · 5.0★ from 21 reviews",
    testimonialsTitle: "What Our Students Say",
    testimonialsDesc: "Real reviews from Ibra's students on Preply.com.",
    testimonialsAllReviews: "All 21 reviews on Preply.com",
    testimonial1:
      "One of the best teachers I have worked with. Very warm, gentle, and talented, constantly encouraging and supporting.",
    testimonial1Author: "Anamaria-Bianca",
    testimonial2:
      "I appreciate his approach and the way he makes things seem so easy to understand. The lessons are very well prepared.",
    testimonial2Author: "Andreea Cristina",
    testimonial3:
      "Ibra is very attentive and an excellent teacher. He has a great way of explaining things clearly, and his sense of humor makes learning enjoyable.",
    testimonial3Author: "Laura",
    testimonial4:
      "Ibra is an outstanding teacher. His knowledge of Arabic is impressive, but what really sets him apart is his easy-going and friendly approach.",
    testimonial4Author: "Harry",
    testimonial5:
      "First discovery lesson for an absolute beginner was very eye opening. He did a great job explaining the different aspects of the language.",
    testimonial5Author: "Razvan",
    testimonial6:
      "I was very pleased with Professor Ibra's explanations and the attention and interest he showed. I will resume sessions with him for sure.",
    testimonial6Author: "Cimpan",

    faqBadge: "FAQ",
    faqTitle: "Frequently Asked Questions",
    faqDesc: "Got questions? We've got answers.",
    faqSeeAll: "See all {n} questions",
    faqSeeAllHint:
      "Price, schedule, level, dialect, grammar — full answers, grouped by topic.",
    faqPageMetaTitle: "Lebanese Arabic course FAQ | Centrul de Arabă Libaneză",
    faqPageMetaDesc:
      "Answers about learning Lebanese Arabic: price, schedule, online or in-person, how long until you can hold a conversation, which dialect to learn, and how the grammar works.",
    faqPageH1: "Frequently Asked Questions",
    faqPageIntro:
      "Everything students ask before they enrol — price and schedule, how long it takes before you can hold a conversation, how Lebanese differs from Modern Standard Arabic, and how the grammar works. If your question isn't here, write to us.",
    faqPageBackHome: "Back to the homepage",
    faqStillQuestions: "Didn't find what you were looking for?",
    faqStillQuestionsCta: "Book a free trial lesson",

    ctaBadge: "Get In Touch",
    ctaTitle: "Ready to Start Your Journey?",
    ctaDesc:
      "Register your interest and we'll contact you via WhatsApp to discuss the best learning option for you.",
    ctaWhatsapp: "WhatsApp",
    ctaWhatsappDesc: "Contact us anytime",
    ctaPhone: "Phone",
    ctaPhoneVal: "+40 763 124 514",
    ctaEmail: "Email",
    ctaEmailVal: "marhaba@centruldearabalibaneza.com",
    ctaLocation: "Location",
    ctaLocationVal: "Raduga Creative Center, Strada Icoanei 80, Bucharest",
    ctaButton: "Chat on WhatsApp",
    ctaScheduleTitle: "Course schedule",
    ctaScheduleDesc:
      "Choose the right option and contact us for quick availability details.",
    ctaScheduleGroupLabel: "Group course",
    ctaSchedulePrivateLabel: "Individual private lessons",
    ctaSchedulePrivateValue:
      "Flexible schedule · 60-minute sessions · online or in person",
    ctaScheduleKidsLabel: "Kids course",
    ctaScheduleKidsValue:
      "We don't have kids' courses at the moment. When they start, they will be in person, at the centre.",

    groupSubmitting: "Submitting...",
    mainLeadTitle: "Choose your course and sign up",
    mainLeadDesc:
      "Choose the course type and format, then leave your details. The next steps appear right after you send them.",
    mainLeadCourseTypeLabel: "Course type",
    mainLeadCourseTypePlaceholder: "Choose course type",
    mainLeadLevelLabel: "CEFR Level",
    mainLeadLevelPlaceholder: "Choose your level",
    mainLeadLevelHelp:
      "Not sure? Pick A1 (beginner) or mention it in your message.",
    mainLeadCourseGroup: "Group course",
    mainLeadCoursePrivate: "Individual private lessons",
    mainLeadCourseKids: "Kids course",
    mainLeadMessageLabel: "Optional message",
    mainLeadMessagePlaceholder: "Your learning goal or other useful details",
    mainLeadSubmit: "Send request and call me back",
    mainLeadSuccessTitle: "Request sent",
    mainLeadSuccessDesc: "Thank you! The next steps are below.",
    mainLeadSuccess: "Registration sent!",
    mainLeadError: "Something went wrong. Please try again.",
    mainLeadErrorCourseType:
      "Choose a valid course type (Group, Private or Kids).",
    mainLeadErrorFormat: "Choose a format: in person or online.",
    mainLeadErrorKidsFormat:
      "Choose a format. The kids course starts in person, at the centre; an online option will be added later.",
    mainLeadErrorLevel: "Select your level (A1–B2) for the group course.",
    mainLeadCallbackNote:
      "This is a contact form: after submitting, we’ll call you to confirm the details.",
    mainLeadLocationLabel: "Location",
    mainLeadLocationPlaceholder: "Choose city / area",
    mainLeadLocationHelp:
      "Physical locations depend on available teachers and centres.",
    mainLeadLocationBucharestCentru: "Bucharest — Center (Raduga)",
    mainLeadOnlineInfoTitle: "Online lessons",
    mainLeadOnlineInfoDesc:
      "All online sessions take place on Zoom. Once your enrollment is confirmed, you’ll receive the link, exact time and materials by email.",
    mainLeadErrorLocation: "Choose a physical location for the course.",

    // Level assessment quiz
    levelQuizDontKnow: "I don't know my level",
    levelQuizTitle: "Discover your level",
    levelQuizDesc:
      "Answer a few short questions to find out which CEFR level fits you.",
    levelQuizQ1: "Can you read Arabic letters?",
    levelQuizQ2: "Can you introduce yourself in Arabic?",
    levelQuizQ3: "Can you order food at a restaurant in Arabic?",
    levelQuizQ4: "Can you tell what you did yesterday?",
    levelQuizYes: "Yes",
    levelQuizNo: "No",
    levelQuizResultPrefix: "Your estimated level: {level}",
    levelQuizApply: "Use this level",
    levelQuizRestart: "Start over",

    privateFormatPhysical: "Face to face (physical)",
    privateFormatOnline: "Online",

    kidsParentName: "Parent's Name",
    kidsChildName: "Child's Name",
    kidsChildNamePlaceholder: "e.g.: Maya",
    kidsChildAge: "Child's Age",
    kidsChildAgePlaceholder: "e.g.: 8 years",
    kidsFormatNote:
      "In person, at the centre (an online option will be added later). The schedule is set when the group starts.",

    // GDPR
    gdprConsent:
      "I agree to the processing of my personal data according to the",
    gdprPrivacy: "Privacy Policy",
    gdprRequired: "You must accept the privacy policy.",
    recaptchaNotice:
      "This site is protected by reCAPTCHA and the Google Privacy Policy and Terms of Service apply.",
    recaptchaPrivacyShort: "Privacy Policy",
    recaptchaTermsShort: "Terms of Service",
    recaptchaFailed: "Security check failed. Please try again.",

    // Cookie consent banner
    cookieTitle: "Cookies",
    cookieMessage:
      "We use essential cookies to make the site work. With your consent, we also use analytics and advertising cookies (Google Analytics, Google Ads, Meta Pixel) to see what works on the site.",
    cookieAcceptAll: "Accept all",
    cookieEssentialOnly: "Essential only",
    cookiePrivacyLink: "Privacy policy",

    // Payment instructions
    paymentTitle: "Payment Instructions",
    paymentDesc: "You can pay using one of the following methods:",
    paymentCash:
      "Cash at the centre (Raduga Creative Center, Bucharest) — only if you can come in person",
    paymentTransfer: "Bank transfer",
    paymentIban: "IBAN: contact us on WhatsApp for details",
    paymentPaypal: "PayPal (contact us for details)",
    paymentNote:
      "If you pay cash at the centre, by bank transfer or via PayPal, we'll contact you on WhatsApp within 24–48 hours after you register to complete the payment.",
    paymentWhatsapp: "Contact us on WhatsApp",
    paymentPrimaryCta: "Pay now with card",
    paymentAlternativesToggle: "See other payment methods",
    paymentAlternativesHide: "Hide other methods",
    paymentAlternativesUnpaid:
      "Your place is not held until the payment arrives. By card that is instant. By cash, transfer or PayPal we hold it only once we have confirmed the money.",
    paymentAlternativesUnpaidSeat:
      "Groups have a limited number of places, so until then someone else can take it.",
    paymentSecure: "Secure payment · 3D Secure · SSL",
    successNextStepsTitle: "What's next?",
    successStepConfirm:
      "We message you on WhatsApp within a few hours (one business day at most) to say hello.",
    successStepPay: "Paying is what confirms your place.",
    successStepWelcome:
      "Within 24 hours of your payment you get the welcome message, with everything you need before the first lesson.",
    successStepChanges:
      "Any change is announced in advance. If no announcement arrives, everything runs exactly as booked and paid for.",
    successAgain: "Submit another request",

    // Cookie consent

    // Auth page
    authTitle: "Sign in",
    authDesc: "Continue with your Google account to access your dashboard.",
    authGoogle: "Continue with Google",
    authError: "Sign-in failed. Please try again.",

    labelName: "Full Name",
    labelPhone: "Phone",
    labelEmail: "Email",
    labelFormat: "Preferred Format",
    placeholderName: "John Smith",
    placeholderPhone: "7XX XXX XXX",
    placeholderEmail: "john@email.com",

    footer: "© 2026 Lebanese Arabic with Ibra. All rights reserved.",
    footerTagline:
      "Learn authentic Lebanese Arabic with a native instructor in Bucharest or online.",
    footerQuickLinks: "Navigation",
    footerContact: "Contact",
    footerLegal: "Legal",
    footerPrivacy: "Privacy Policy",
    footerTerms: "Terms & Conditions",

    instructorBadge: "Your Teacher",
    instructorPreplyBadge: "Preply Profile 5.0★",
    socialProofPreplyMeta: "5.0★ · 21 verified reviews",
    instructorTitle: "Mar7aba! I'm Ibra.",
    instructorBio1:
      "I'm a native Lebanese Arabic speaker living in Bucharest for over 10 years. With 6+ years of teaching experience on platforms like Preply.com and others, I've helped dozens of students discover the beauty of the Lebanese language and culture.",
    instructorBio2:
      "My courses combine practical conversation with authentic cultural insights — from everyday expressions to Lebanese culinary traditions. My approach is based on real communication, not just grammar.",
    instructorStat1: "10+ years",
    instructorStat1Label: "In Bucharest",
    instructorStat2: "6+ years",
    instructorStat2Label: "Teaching exp.",
    instructorStat3: "5.0★",
    instructorStat3Label: "Preply Rating",

    navWhy: "Why Us",
    navEnroll: "Enroll",

    heroTrustStudents: `from ${PRICE.groupFromOnline} LEI/month`,

    cultureBadge: "A Wider Perspective",
    cultureTitle: "More than a language — a culture",
    cultureDesc:
      "Learning Lebanese Arabic opens doors to heritage, career and real human connections.",
    culture1Title: "Connection to Heritage",
    culture1Desc:
      "Reconnect with your roots, family and the living traditions of the Levant.",
    culture2Title: "Professional Opportunities",
    culture2Desc:
      "Diplomacy, business, journalism and NGOs — Arabic opens Middle East markets.",
    culture3Title: "Authentic Fluency",
    culture3Desc:
      "Speak the real dialect of Beirut's streets, not just textbook Modern Standard Arabic.",
    cultureCta: "Start the Journey",

    bookingPlaceholder:
      "Booking calendar coming soon. To schedule a session, message us on WhatsApp.",
    // Capacity / waitlist / calendly
    capSeatsLabel: "seats taken",
    capNeedToStart: "{n} more needed to start this group",
    capFull: "Group is full",
    capSpotsLeft: "{n} spots left",
    capForming: "Group forming — the first {n} students confirm the start",
    kidsWaitlistTitle: "Waitlist — Kids Course",
    kidsWaitlistDesc:
      "The group starts only with a minimum of 4 children. Pay a refundable 175 LEI (25%) deposit to reserve your spot. The remaining 525 LEI is paid when the course starts.",
    kidsWaitlistCheckbox:
      "I want to pay the 175 LEI deposit now (refundable if the group doesn't start)",
    kidsWaitlistRedirect: "Redirecting to secure Stripe checkout…",
    kidsDepositFailedDesc:
      "Your registration was recorded, but the deposit payment could not be started. You can retry or reach us on WhatsApp.",
    kidsDepositRetryCta: "Retry deposit payment",
    bookingIntroTitle: "Last step: book your free trial session",
    bookingIntroDesc:
      "50 minutes with Ibra — we'll discuss your goals and answer your questions. The first session is free.",
    trialPageTitle: "Free trial lesson",
    trialPageSubtitle:
      "50 minutes, 0 lei. You confirm the spot with your card, with nothing charged. Online any day, or in person in Bucharest, booked at least 24 hours ahead.",
    trialPageSeoTitle: "Free trial lesson — Lebanese Arabic",
    trialPageSeoDesc:
      "Book a free 50-minute lesson with Ibra. The trial is 0 lei; your card confirms the spot, with no payment.",
    schedulerPhysicalTrialWeekend:
      "At the Bucharest centre, a trial is booked at least 24 hours ahead. For an earlier time, choose online.",
    quizWhatH2: "What the quiz does",
    quizWhatP:
      "It asks three short questions: who the course is for, how you prefer to learn and what your level is. Then it shows which format fits: a group at your level, 1:1 private lessons, or a course for children. It takes about 30 seconds and needs no sign-up.",
    quizNotH2: "What it is not",
    quizNotP:
      "It is not a grammar test and it does not grade you — the 24-question level test does that. This questionnaire only picks the course format; your final level is confirmed in the trial lesson, in conversation with Ibra.",
    quizAfterH2: "After you finish",
    quizAfterP:
      "You get a recommendation pointing at the right course page, and you can go straight to the free trial lesson. Nothing is submitted automatically and you are not enrolled in anything: the recommendation is a starting point.",
    bookingLandingWhichH2: "Which one suits you",
    bookingLandingTrialH3: "Start with the free trial if…",
    bookingLandingTrialLi1:
      "you have not studied with us and want to see what a lesson is like;",
    bookingLandingTrialLi2:
      "you do not know your starting level — we settle it together in conversation (or you can find out beforehand with the level test, ~15 minutes);",
    bookingLandingTrialLi3:
      "you want to ask something first: schedule, pace, how long until you can speak.",
    bookingLandingEnrollH3: "Go straight to enrolment if…",
    bookingLandingEnrollLi1:
      "you already know the format you want — a group, 1:1 lessons, or the children's course;",
    bookingLandingEnrollLi2: "you have done the trial and want to carry on;",
    bookingLandingEnrollLi3:
      "you are enrolling someone else (a child, a partner) and have their details.",
    bookingLandingFormatsH2: "The formats available",
    bookingLandingFormatsP:
      "Three tracks, all with the same native teacher. Groups follow the CEFR levels (A1–C2), with at most 6 students online and 8 in person, and two 90-minute sessions a week. Private 1:1 lessons are arranged flexibly, in 60-minute sessions, with the syllabus adapted to your goal. The children's course (ages 6–11) works through play, story and activity rather than grammar.",
    bookingLandingPricesH2: "What it costs",
    bookingLandingPricesP:
      "Groups start at {groupOnline} lei/month online, or {groupFizic} lei/month in person — the price rises with the level. Private lessons are {priv} lei per 60-minute session online ({privFizic} lei in person), with −15% on a package of 20. You pay monthly or in full; paying for the whole course upfront takes −15% off. The trial remains 0 lei; your card is stored securely only to confirm the spot.",
    bookingLandingWhichP:
      "If you have not studied with us before, start with the free trial: 50 minutes to meet, answer your questions and work out where you begin. If you already know what you want — a group, 1:1 lessons, or a course for children — go straight to enrolment.",
    bookingLandingWhereH2: "Where lessons happen",
    bookingLandingWhereP:
      "Online over Zoom from anywhere, or in person at Raduga Creative Center, Strada Icoanei 80, Bucharest. In-person trials are on any day, booked at least 24 hours ahead; online, any day with a free slot.",
    bookingLandingWhenH2: "When you can book",
    bookingLandingWhenP:
      "Slots are booked at least 12 hours ahead and at most 30 days in advance. You get a confirmation email with a link to cancel or reschedule.",
    trialWhatH2: "What happens in the trial lesson",
    trialWhatP:
      "Thirty minutes with Ibra, a native teacher from Lebanon. We talk about why you want to learn Lebanese Arabic — family, travel, work or curiosity — and he answers your questions about the courses, the pace and the schedule. It is not a test: nothing to prepare, and you do not need to know a single word of Arabic.",
    trialWhyH2: "Why it is worth doing before you enrol",
    trialWhyP:
      "The trial exists so you can meet the teacher, try the method and see whether the format suits you before paying for anything. If after those 50 minutes it is not for you, nothing happens — no cancellation to request, nothing to explain.",
    trialHowH2: "How booking works",
    trialHowLi1:
      "Choose the format — online on any open day, or in person at the Bucharest centre, booked at least 24 hours ahead.",
    trialHowLi2:
      "Pick the time slot yourself, from what is free in the calendar.",
    trialHowLi3: "Fill in your name, email and phone.",
    trialHowLi4:
      "Confirm your spot with your card through Stripe — 0 lei now — and get a confirmation email with the meeting details.",
    trialRulesH2: "Worth knowing",
    trialRulesLi1: "The trial lesson is free and is offered once per person.",
    trialRulesLi2:
      "Book it at least 12 hours ahead and at most 30 days in advance.",
    trialRulesLi3:
      "You can cancel or reschedule free of charge at least 24 hours ahead, from the link in your email.",
    trialRulesLi4: `The trial costs 0 lei; your card is stored securely when confirming the spot. If you do not show up, or cancel later than 24 hours, ${PRICE.noShowFee} lei is charged to your card — the price of a private lesson. The fee may be refunded if you appeal it.`,

    trialFormSubmitting: "Saving…",
    trialFormCta: "Continue to scheduling",
    trialQuizCta: "Want a free trial lesson first?",
    trialFunnelTitle: "Trial conversion funnel",
    trialFunnelSubtitle:
      "Track how leads move from free trial to paid enrollment.",
    trialFunnelStepRegistered: "Trial signups",
    trialFunnelStepBooked: "Slot booked",
    trialFunnelStepAttended: "Trial attended",
    trialFunnelStepConverted: "Converted to paid course",
    // Booking — extra
    navBooking: "Booking",
    navAccount: "My account",
    bookingAddToCalendar: "Add to calendar (.ics)",
    bookingManageButton: "Manage booking",
    bookingRescheduleHelp:
      "Choose a day and time. Your booking will be moved automatically.",
    bookingGdprRequired: "You must accept the privacy policy to book.",
    bookingFormatOnline: "Online (Zoom)",
    bookingFormatPhysical: "In person (Bucharest)",
    bookingZoomLinkLabel: "Zoom link for your lesson",
    bookingZoomNotice:
      "You'll connect via Zoom. The link will be sent to your email.",
    bookingPaidDesc:
      "Pick an available slot for your private Lebanese Arabic lesson. Email confirmation. You'll connect via Zoom — the link will be sent to your email.",
    // Common shared
    // Index page payment toasts & SEO
    paymentSuccessPrivate: "Payment successful! 🎉 Schedule your lesson now.",
    paymentSuccessPrivateCta: "Schedule",
    paymentSuccessGeneric:
      "Payment processed successfully! 🎉 We'll be in touch shortly.",
    paymentCanceled: "Payment was canceled. You can try again anytime.",
    referralCodeLabel: "Referral code (optional)",
    referralCodePlaceholder: "Got a code from a friend?",
    // Thank you page
    thankYouTitle: "Thank you for registering!",
    thankYouSubtitle:
      "Your payment is confirmed. We can't wait to have you with us!",
    thankYouSubtitleUnconfirmed:
      "Your payment confirmation and next steps will arrive by email.",
    thankYouSeoTitle: "Thank you! — Registration confirmed",
    thankYouSeoDescription:
      "Your registration is confirmed. Check your email for details about your Lebanese Arabic course.",
    thankYouOrderSummary: "Order summary",
    thankYouCourseType: "Course type",
    thankYouSchedule: "Schedule",
    thankYouAmount: "Amount paid",
    thankYouEmail: "Email",
    thankYouCourseGroup: "Group Course",
    thankYouCoursePrivate: "Private Lesson",
    thankYouCourseKids: "Kids Course (deposit)",
    thankYouScheduleGroup: "Schedule details in your confirmation email",
    thankYouSchedulePrivate: "Book your preferred slot",
    thankYouScheduleKids: "We'll contact you to schedule",
    thankYouNextStepsTitle: "What's next:",
    thankYouStep1Title: "Check your email",
    thankYouStep1Desc:
      "You'll receive a confirmation email with all the details within a few minutes.",
    thankYouStep2Title: "We send you the details",
    thankYouStep2Desc:
      "Within 24 hours of payment we write to you with the Zoom link (online) or the centre's address (in person) and the materials.",
    thankYouStep3Title: "Your first lesson",
    thankYouStep3Desc:
      "See you at your first lesson! Come with questions and enthusiasm.",
    thankYouInviteTitle: "Learn with a friend",
    thankYouInviteDesc:
      "Share this link with a friend who wants to learn Lebanese Arabic.",
    thankYouInviteCta: "Invite a friend",
    thankYouInviteCopied: "Link copied to clipboard!",
    thankYouShareMessage: "I'm learning Lebanese Arabic with Ibra. Join me!",
    thankYouSchedulePrivateCta: "Book your other lessons",
    thankYouBackHome: "Back to homepage",
    thankYouLoading: "Loading details...",
    thankYouError:
      "We couldn't load payment details, but your registration was received.",
    homeSeoTitle: HOME_META.en.title,
    homeSeoDescription: HOME_META.en.description,
    // Booking page (per-type)
    bookingPageTitlePaid: "Book your lesson",
    bookingPageTitleTrial: "Free trial lesson",
    bookingPageSeoTitlePaid: "Book Your Lesson",
    bookingPageSeoTitleTrial: "Free Trial Lesson",
    bookingPageSubtitlePaid:
      "Pick an available slot. You'll receive a confirmation email.",
    bookingPageSubtitleTrial:
      "50 minutes, free. You'll receive a confirmation email.",
    bookingTrialSeoDesc:
      "Schedule a free 50-minute Lebanese Arabic lesson. 0 lei; your card confirms the spot, email confirmation provided.",
    // NativeScheduler
    schedulerNameRequired: "Fill in name and email",
    nameRequiredError: "Fill in your name.",
    schedulerSlotTaken: "Slot just got taken. Pick another.",
    schedulerSlotNotForFormat:
      "That time cannot be booked at the centre: an in-person trial needs at least 24 hours' notice. Choose another time or online.",
    schedulerBookingFailed: "Booking failed. Please try again.",
    schedulerLoadingSlots:
      "Checking Ibra's calendar for free times in the coming days… this takes a few seconds.",
    schedulerNoSlots30d:
      "No available slots in the next 30 days. Message us on WhatsApp.",
    schedulerNoTimesToday: "No times available this day.",
    tzToggleLabel: "Show in my local time zone",
    tzYourTime: "Your time",
    schedulerBackToSlots: "Back to slots",
    schedulerPickDay: "Pick a day",
    schedulerNamePlaceholder: "Full name",
    schedulerPhonePlaceholder: "Phone",
    schedulerNotesPlaceholder: "Notes (optional)",
    schedulerConfirmButton: "Confirm booking",
    confirmedHeading: "Your booking is confirmed!",
    confirmedEmailNote: "You'll get an email with the details.",
    confirmedDateLabel: "Date",
    confirmedTimeLabel: "Time",
    confirmedCourseLabel: "Course",
    confirmedFormatLabel: "Format",
    confirmedBackHome: "Back to homepage",
    icsTitlePrefix: "Lebanese Arabic Lesson",
    icsManageLabel: "Manage",
    icsZoomLabel: "Zoom",
    // BookingManage page
    manageHeading: "Your booking",
    manageLoading: "Loading…",
    manageNotFound: "Booking not found.",
    manageStatusConfirmed: "Confirmed",
    manageStatusCancelled: "Cancelled",
    manageStatusRescheduled: "Rescheduled",
    manageStatusCompleted: "Completed",
    manageRescheduleButton: "Reschedule",
    manageCancelButton: "Cancel",
    manageRescheduleBack: "Back, keep my time",
    manageCancelledNotice: "This booking was cancelled.",
    manageConfirmCancel: "Cancel this booking?",
    manageCancelKeep: "Back, keep my booking",
    manageCancelYes: "Yes, cancel it",
    manageCancelledToast: "Booking cancelled",
    manageRescheduledToast: "Booking rescheduled",
    manageSlotTaken: "Slot just got taken.",
    manageGenericError: "Something went wrong. Please try again.",
    manageRescheduleDialogTitle: "Reschedule your lesson",
    manageRescheduleConfirmTitle: "Confirm reschedule",
    manageRescheduleFromLabel: "Move your lesson from",
    manageRescheduleToLabel: "to",
    manageRescheduleConfirmQuestion: "Do you want to confirm?",
    manageCurrentSlotBadge: "Your current booking",
    manageConfirmCta: "Confirm",
    manageTooLateTitle: "Too late to change it online",
    manageTooLateBody:
      "Your lesson starts in less than 24 hours, so it can no longer be cancelled or rescheduled from here. The time stays reserved for you.",
    manageTooLateEmergency:
      "If something genuinely urgent has come up, message us on WhatsApp and explain briefly what happened. Every situation is looked at on its own.",
    manageWhatsAppCta: "Message us on WhatsApp",
    manageTooLateToast:
      "The lesson starts in less than 24 hours. Message us on WhatsApp.",
    manageSlotNotBookable:
      "That time can no longer be booked. Please pick another one from the list.",
    // Legal pages SEO
    termsSeoTitle: "Terms & Conditions — Lebanese Arabic with Ibra",
    termsSeoDescription:
      "Terms and conditions for using the educational services provided by Lebanese Arabic with Ibra.",
    privacySeoTitle: "Privacy Policy — Lebanese Arabic with Ibra",
    privacySeoDescription:
      "How we collect, use, and protect your personal data under GDPR at Lebanese Arabic with Ibra.",
    // Find your track quiz
    quizBadge: "Find your track",
    programsQuizLink: "Not sure? Take the quiz →",
    programsLevelTestLink:
      "Already know some Lebanese Arabic? Take the level test (15 min) →",
    quizBackToCourses: "Back to the courses",
    quizTitle: "We'll recommend the right course for you in 30 seconds",
    quizDesc:
      "Answer a few short questions and we'll show you exactly what fits.",
    quizStepLabel: "Step {n} of {total}",
    quizBack: "← Back",
    quizRestart: "Start over",
    quizQ1: "What do you want to learn?",
    quizQ1OptSelf: "Arabic for me",
    quizQ1OptSelfDesc: "I want to learn Lebanese Arabic for myself.",
    quizQ1OptKids: "Arabic for my child",
    quizQ1OptKidsDesc: "I'm looking for a course for my child.",
    quizQ2: "How do you prefer to learn?",
    quizQ2OptGroup: "In a small group, better price",
    quizQ2OptGroupDesc: "Learn alongside others at a friendlier price.",
    quizQ2OptPrivate: "Just me and the teacher",
    quizQ2OptPrivateDesc: "100% attention on your pace and goals.",
    quizQ3: "What's your level?",
    quizQ3OptA1: "Starting from zero",
    quizQ3OptA2: "I know the basics",
    quizQ3OptB1: "I can have simple conversations",
    quizQ3OptB2: "Fluent conversation",
    quizQ3NotSure: "Not sure which level you're at?",
    quizQ3Placement: "Take the level test (~15 min, in Romanian)",
    quizLevelTestPrompt:
      "Looking for the level test rather than a course recommendation?",
    quizLevelTestCta:
      "Take the level test — 24 questions, ~15 minutes (in Romanian)",
    quizResultTitle: "Your recommended course",
    quizResultGroupTitle: "Group Course — level {level}",
    quizResultGroupDesc: "Small groups, a native teacher and a friendly price.",
    quizResultPrivateTitle: "1-on-1 Private Lessons",
    quizResultPrivateDesc: "Flexible scheduling and 100% focus on your goals.",
    quizResultKidsTitle: "Arabic for Kids",
    quizResultKidsDesc:
      "The children's course has not opened yet. Leave your details and we'll tell you when it starts.",
    quizResultPriceFromGroup: "from {price} LEI / month",
    quizResultPricePrivate: `${PRICE.privateOnline} LEI online · ${PRICE.privateFizic} LEI in person / session`,
    quizResultPriceKids: "We'll let you know when it opens",
    quizContinueCta: "Continue to registration",
    quizCompareAll: "Or compare all options →",
    // Comparison panel
    compareTitle: "Compare all options",
    compareSubtitle:
      "See the differences between group courses, private lessons, and kids courses.",
    compareRowPrice: "Price / month (from)",
    compareRowStudents: "Students per class",
    compareRowFlexibility: "Schedule flexibility",
    compareRowFormat: "Format",
    compareRowBestFor: "Best for",
    compareRowDiscounts: "Discounts available",
    compareGroupLabel: "Group",
    comparePrivateLabel: "Private",
    compareKidsLabel: "Kids",
    compareGroupPrice: `${PRICE.groupFromOnline}–${formatLei(PRICE.groupToOnline, "en")} LEI / month`,
    comparePrivatePrice: `${PRICE.privateOnline} LEI online · ${PRICE.privateFizic} LEI in person / session`,
    compareKidsPrice: `${PRICE.kidsMonthly} LEI online · ${PRICE.kidsMonthlyFizic} LEI in person / child`,
    compareGroupStudents: "online max. 6 (min. 3) · fizic max. 8 (min. 4)",
    comparePrivateStudents: "1",
    compareKidsStudents: "max. 6",
    compareGroupFlexibility:
      "Fixed: two 90-minute lessons a week — each group has its own days and times, and where each running group has got to is shown live on the site",
    comparePrivateFlexibility: "Flexible (you choose)",
    compareKidsFlexibility: "Fixed: up to 8 lessons of 60 min a month",
    compareGroupFormat: "Online & In-person",
    comparePrivateFormat: "Online & In-person",
    compareKidsFormat: "In person",
    compareGroupBestFor: "Social learning, lower budget",
    comparePrivateBestFor: "Specific goals, custom pace",
    compareKidsBestFor: "Children 6–11, learning through play",
    compareGroupDiscounts: "−15% when you pay the whole course in advance",
    comparePrivateDiscounts: "−15% for 20 lessons",
    compareKidsDiscounts: "Not open yet — notify me",
    compareSelectGroup: "Choose Group",
    compareSelectPrivate: "Choose Private",
    compareSelectKids: "Choose Kids",
    compareBackToQuiz: "← Back to quiz",
    // Spots availability badge (group cohort)
    spotsWaitlist: "Waitlist",
    spotsFizic: "in person",
    spotsOnline: "online",
    spotsFormatFull: "waitlist",
    spotsSeatsShort: "{n} seats",
    spotsSeatShortOne: "1 seat",
    // Trust band
    trustStudents: "21 Preply reviews · 5.0★",
    trustNative: "Native teacher",
    trustRefund: "Money back 7 days before start (minus the Stripe fee)",
    trustReviews: "5.0/5 reviews",
    cohortPickerLabel: "Choose a cohort",
    cohortPickerHelp: "Pick the start date that works for you.",
    cohortPickerLoading: "Loading cohorts…",
    cohortPickerEmpty:
      "No cohorts open for this level right now. We'll add you to the waitlist.",
    cohortPickerEmptyEn:
      "No English-taught groups are open at this level yet. We'll add you to the waitlist and let you know as soon as one opens.",
    cohortLangRo: "Taught in Romanian",
    cohortLangEn: "Taught in English",
    cohortStartsOn: "Starts",
    cohortStartedOn: "Started on",
    cohortEndsOn: "Ends",
    cohortEndEstimate: "estimated",
    cohortSeatsLeft: "spots left",
    cohortFull: "Waitlist",
    cohortStatusForming: "Forming",
    cohortStatusMinReached: "Minimum reached",
    cohortStatusConfirmed: "Confirmed",
    cohortStatusInProgress: "In progress",
    kidsSlotPickerLabel: "Pick a weekly time",
    kidsSlotPickerHelp:
      "Classes recur every week. Pick the day and format that fits.",
    kidsSlotPickerLoading: "Loading times…",
    kidsSlotPickerEmpty:
      "No open times right now. Leave your details and we'll get in touch.",
    kidsSlotFormatOnline: "Online",
    kidsSlotFormatPhysical: "In-person — Bucharest",
    kidsSlotAllFormats: "All",
    kidsSlotEvery: "Every",
    weekdayMon: "Monday",
    weekdayTue: "Tuesday",
    weekdayWed: "Wednesday",
    weekdayThu: "Thursday",
    weekdayFri: "Friday",
    weekdaySat: "Saturday",
    weekdaySun: "Sunday",
    // Course detail pages (dedicated routes)
    courseBreadcrumbHome: "Home",
    courseBreadcrumbCourses: "Courses",
    courseOtherCoursesTitle: "Explore other courses",
    courseSeeAllPrograms: "See all programs →",
    courseCtaSeeForm: "Register now",
    courseCtaSeeOptions: "See options",
    programsSeeFullPage: "See full page →",
    activeNowTitle: "Courses starting now",
    activeNowStartLabel: "Starts",
    activeNowRunning: "In progress",
    activeNowToday: "Starts today",
    activeNowStartsIn: "Starts in {n} days",
    activeNowFull: "Waiting list",
    cohortNoteRunningSince: "running since {date}",
    cohortNoteStartsOn: "starts on {date}",
    cohortNoteTaughtRo: "taught in Romanian",
    cohortNoteTaughtEn: "taught in English",
    cohortNoteSeatsOf: "{left} of {max} places free",
    cohortNoteFallback:
      "A1–C2 groups start regularly. Get in touch and we'll tell you exactly when the next one begins.",
    activeNowCta: "See the course and enroll",

    // /cursuri/grup
    courseGrupMetaTitle:
      "Lebanese Arabic Group Course (A1–C2) — Bucharest & online",
    courseGrupMetaDesc: `Lebanese Arabic group course with a native instructor. CEFR levels A1–C2, small groups (max 6 students online, 8 in person), in Bucharest or online. From ${PRICE.groupFromOnline} LEI / month.`,
    courseGrupH1: "Lebanese Arabic Group Course",
    courseGrupIntro:
      "Learn Lebanese Arabic in a small group (at most 6 students online and 8 in person), with a native instructor and a clear CEFR curriculum from A1 to C2. Classes run in person in Bucharest or online, twice a week.",
    courseGrupPriceLine: `From ${PRICE.groupFromOnline} LEI / month · 6 levels (A1 → C2)`,
    courseGrupFeat1: "Small groups — max 6 students online, 8 in person",
    courseGrupFeat2: "CEFR curriculum (A1–C2)",
    courseGrupFeat3: "Two sessions per week (90 min)",
    courseGrupFeat4: "In person in Bucharest or online via Zoom",

    // /cursuri/private
    coursePrivateMetaTitle:
      "Private 1-on-1 Lebanese Arabic Lessons — Bucharest & online",
    coursePrivateMetaDesc: `One-on-one Lebanese Arabic lessons with a native instructor. Flexible schedule, curriculum tailored to you, in person in Bucharest or online. ${PRICE.privateOnline} LEI / lesson online, ${PRICE.privateFizic} LEI in person.`,
    coursePrivateH1: "Private Lebanese Arabic Lessons",
    coursePrivateIntro:
      "One-on-one lessons with a native instructor, paced to your goals. Pick a schedule that works for you, in person in Bucharest or online via Zoom. Multi-lesson packs come with a discount.",
    coursePrivateFeat1: "Curriculum 100% tailored to you",
    coursePrivateFeat2: "Flexible schedule, you pick the times",
    coursePrivateFeat3: "In person in Bucharest or online",
    coursePrivateFeat4: "−15% for 20 lessons paid in advance",

    // /cursuri/copii
    courseCopiiMetaTitle: "Lebanese Arabic Courses for Kids — Bucharest",
    courseCopiiMetaDesc:
      "Interactive Lebanese Arabic courses for kids (ages 6–11), in person in Bucharest. Activities, games and stories in Lebanese Arabic.",
    courseCopiiH1: "Lebanese Arabic Courses for Kids",
    courseCopiiIntro:
      "The kids' course is not open yet — leave your details and we'll let you know when it starts. Courses designed specifically for kids (ages 6–11), with activities, games and stories in Lebanese Arabic: groups of up to 6 children, 60-minute lessons, up to 8 lessons a month. In person, at the centre; an online option will be added later.",
    courseCopiiFeat1: "Ages 6–11, grouped by age",
    courseCopiiFeat2: "Play-based, interactive lessons",
    courseCopiiFeat3: "In person, in Bucharest (online later)",
    courseCopiiFeat4: "Native instructor, warm atmosphere",

    // Course pages — section labels
    coursePageRegisterTitle: "Register now",
    coursePageRegisterDesc:
      "Three steps: your details, the day and time, then payment. The lesson is confirmed once paid.",

    // Navbar — courses dropdown

    // Course landing — shared
    priceOnlineShort: "Online",
    priceFizicShort: "In person",
    priceSurchargeNote:
      "In-person classes are 40% more expensive than online (covers room rent and travel).",
    priceLeiPerMonth: "lei / month",
    priceFromLabel: "From",
    priceLeiPerLesson: "lei / lesson",

    grupChooseLevelTitle: "Pick your level",
    grupChooseLevelDesc:
      "Full curriculum, lessons, hours and objectives for each CEFR level. Click a level for details and registration.",
    grupLevelCardLessons: "lessons",
    grupLevelCardHours: "hours",
    grupLevelCardViewFull: "View curriculum + register →",
    grupLevelInPrepBadge: "Coming soon · future enrollment",
    levelPageScheduleLabel: "Schedule & dates",

    dontKnowLevelTitle: "Not sure which level fits you?",
    dontKnowLevelDesc:
      "Three quick ways to find out — pick whichever works for you:",
    dontKnowOptQuizTitle: "Take the quiz (30 sec)",
    dontKnowOptQuizDesc:
      "Answer a few questions and we'll recommend the right course.",
    dontKnowOptTestTitle: "Test with the teacher (free)",
    dontKnowOptTestDesc:
      "Book a quick 1:1 test with the teacher, in person or online.",
    dontKnowOptWhatsAppTitle: "Chat on WhatsApp",
    dontKnowOptWhatsAppDesc: "We'll reply directly and help you choose.",

    levelPageStatLessons: "Lessons",
    levelPageStatHours: "Total hours",
    levelPageStatTrack: "Track",
    levelPageCurriculumTitle: "Full curriculum",
    levelPageOutcomesTitle: "By the end of this level you can",
    levelPageRegisterTitle: "Register for this level",
    levelPageRegisterDesc:
      "Fill in the form and pay online — your place in the group is confirmed once paid.",
    levelPageInPrepTitle: "Coming soon — future enrollment",
    levelPageInPrepDesc:
      "This level opens once the previous level finishes. Register now and we'll notify you as soon as the start date is set.",

    privatePersonalizedTitle: "Personalized for you",
    privatePersonalizedDesc:
      "In the first lesson we assess your level and build a path around your goals: travel, family, work, media. If you need Modern Standard Arabic (fuṣḥā / MSA) instead of Lebanese, we'll recommend trusted partners — at the same rate.",
    privateVsGroupTitle: "Private or group?",
    privateVsGroupDesc:
      "In a group you learn in a small class — at most 6 students online and 8 in person — at a lower price and on a fixed calendar. Private means 100% attention, your own pace and a flexible schedule, at a per-lesson price.",
    privateProcessTitle: "How it works, step by step",
    privateProcessStep1:
      "Fill in your details: the format, how many lessons, and how to reach you.",
    privateProcessStep2:
      "Choose the day and time — for the first lesson only, or the same time every week.",
    privateProcessStep3:
      "Pay, and the lesson is confirmed. You get a confirmation email, and Ibra writes to introduce himself.",

    copiiFormatChoiceTitle: "Two formats, depending on age",
    copiiFormatPrivateTitle: "Private 1:1 (any age)",
    copiiFormatPrivateDesc:
      "Individual lessons with a native instructor, paced to your child. In person, at the centre.",
    copiiFormatGroupTitle: "Group (up to 6 kids)",
    copiiFormatGroupDesc:
      "Play-based activities in a small group, in person at the centre. 60-minute lessons, up to 8 a month.",

    // /cursuri/copii — curriculum
    copiiCurriculumTitle: "What your child will learn",
    copiiCurriculumGroupTitle:
      "In a group — learning through play and interaction",
    copiiCurriculumGroupDesc:
      "Children learn Lebanese Arabic in a relaxed atmosphere with other kids their age. Each session combines games, songs, and creative activities that help them build vocabulary naturally, without pressure.",
    copiiCurriculumPrivateTitle: "Private 1:1 — personalized pace",
    copiiCurriculumPrivateDesc:
      "Individual lessons are built around your child's interests and pace. The instructor adapts every activity — more games, more music, or more vocabulary — depending on what motivates them.",
    copiiCurriculumItemGames: "Interactive games and fun competitions",
    copiiCurriculumItemMusic: "Songs and rhythms in Lebanese Arabic",
    copiiCurriculumItemVocab:
      "Thematic vocabulary (animals, colours, family, daily life)",
    copiiCurriculumItemStories: "Simple stories and role-play skits",
    copiiCurriculumItemWriting:
      "Writing in the Arabic alphabet or in Arabizi, as the parents choose",
    copiiCurriculumItemCulture: "Age-appropriate Lebanese culture elements",

    cursuriMetaTitle: "Lebanese Arabic Courses — Adults, Teens, Kids",
    cursuriMetaDesc:
      "Learn Lebanese Arabic online or in Bucharest. Courses for adults (18+), teens (12–17) and kids (6–11). Group or 1-on-1 with a native teacher.",
    cursuriH1: "Our Lebanese Arabic Courses",
    trackAdultiTitle: "Adults (18+)",
    trackTineriTitle: "Teens (12–17)",
    trackCopiiTitle: "Kids (6–11)",
    cursAdultiMetaTitle: "Lebanese Arabic Courses — Adults (18+)",
    cursAdultiMetaDesc:
      "Lebanese Arabic courses for adults: A1–C2 group or 1:1 lessons, online or in person in Bucharest.",
    cursAdultiH1: "Courses for Adults (18+)",
    cursAdultiIntro:
      "Two paths for adults: a group course that starts at a CEFR level, or 1:1 lessons with a flexible schedule.",
    validPhoneError:
      "Invalid number. Use +40 7XX XXX XXX, 07XX XXX XXX or international format (+...).",
    validEmailError: "Invalid email address.",
    priceLeiPer90Min: "LEI / 60-min lesson",
  },
} as const;

type Translations = Record<keyof typeof translations.ro, string>;

interface I18nContextType {
  lang: Lang;
  t: Translations;
  toggle: () => void;
  setLang: (lang: Lang) => void;
}

const I18nContext = createContext<I18nContextType | null>(null);

export const I18nProvider = ({
  children,
  initialLang,
}: {
  children: ReactNode;
  /**
   * Language to start in when there is no browser to ask. The build-time
   * prerender passes the route's own language, so an /en/ page is rendered
   * with English chrome instead of falling back to Romanian navigation around
   * English body copy. Ignored in the browser, where localStorage decides.
   */
  initialLang?: Lang;
}) => {
  const [lang, setLangState] = useState<Lang>(() => {
    if (typeof window === "undefined") return initialLang ?? "ro";
    // An /en/ URL is an English URL. Its body is English either way, but the
    // chrome around it used to follow localStorage, so a visitor whose last
    // choice was Romanian got Romanian navigation wrapped around English copy —
    // and, now that the blog has /en/blog/* twins rendering the same bilingual
    // component, would have got a Romanian *body* at an English URL. The path
    // wins here; the toggle still works, because leaving English navigates to
    // the Romanian counterpart (see languageRoutes.ts).
    if (
      window.location.pathname === "/en" ||
      window.location.pathname.startsWith("/en/")
    )
      return "en";
    // Match the server-rendered language here; localStorage is adopted in the
    // effect below. Reading it during the first render made the client's
    // initial tree differ from the SSR HTML and failed hydration.
    return initialLang ?? "ro";
  });

  // Adopt the visitor's saved language after hydration (the server cannot
  // know localStorage, so this must not influence the first render).
  useEffect(() => {
    // An English route stays English: never let a saved "ro" downgrade it.
    // (In a browser the path check below already covers this; initialLang is
    // the same signal when the router's location and window.location differ.)
    if (initialLang === "en") return;
    if (
      window.location.pathname === "/en" ||
      window.location.pathname.startsWith("/en/")
    )
      return;
    // A Romanian page with an English twin stays Romanian: the saved choice
    // only applies where the address does not say (checkout, admin, …).
    if (languageCounterpart(window.location.pathname, "en")) return;
    const savedLang = window.localStorage.getItem("site-language");
    if ((savedLang === "en" || savedLang === "ro") && savedLang !== lang)
      setLangState(savedLang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
  }, []);

  const toggle = useCallback(() => {
    setLangState((l) => (l === "ro" ? "en" : "ro"));
  }, []);

  useEffect(() => {
    window.localStorage.setItem("site-language", lang);
    document.documentElement.lang = lang;
  }, [lang]);

  // Sync across tabs / external writes to localStorage.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "site-language") return;
      const next = e.newValue;
      if (next === "ro" || next === "en") setLangState(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Owner-edited overrides from the admin CMS ("Texte site"). Only keys that
  // exist in the code dictionary are applied, so a stale row can't add junk.
  const overrides = useSiteTexts();

  const value = useMemo<I18nContextType>(() => {
    const base = translations[lang];
    let t = base as Translations;
    if (overrides.length) {
      const merged: Record<string, string> = { ...base };
      for (const row of overrides) {
        if (!(row.key in base)) continue;
        const v = lang === "ro" ? row.value_ro : row.value_en;
        if (typeof v === "string" && v.trim()) merged[row.key] = v;
      }
      t = merged as Translations;
    }
    return { lang, t, toggle, setLang };
  }, [lang, toggle, setLang, overrides]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export const useI18n = () => {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be within I18nProvider");
  return ctx;
};
