import { useI18n } from "@/lib/i18n";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { refundRulesFromLabel } from "@/lib/refundRules";
import {
  MODEL_FORM_USE,
  MODEL_WITHDRAWAL_FORM,
} from "../../supabase/functions/_shared/withdrawal-info";

// Section 4 holds the refund rules of 14 November 2026, for sign-ups made
// from the day below, and the 14-day right of withdrawal (written in on the
// owner's word of 16 Nov 2026; refund.ts applies it, WITHDRAWAL_DAYS).
// Section 4.1 keeps the rules of 8 November word for word
// for everyone enrolled before it (owner: "students already enrolled keep the
// Terms and prices they signed up under"). The day comes from the same
// constant the refund arithmetic uses, so the two cannot disagree.
const FROM = { ro: refundRulesFromLabel("ro"), en: refundRulesFromLabel("en") };

const content = {
  ro: {
    title: "Termeni și Condiții",
    updated: "Ultima actualizare:",
    sections: [
      [
        "1. Descriere generală",
        "Acești termeni și condiții reglementează utilizarea site-ului web și a serviciilor educaționale oferite de Centrul de Arabă Libaneză.",
      ],
      [
        "2. Servicii oferite",
        "Oferim cursuri de arabă libaneză pentru adulți (grup și privat); de la 16 ani pot participa și adolescenții, cu acordul părintelui. Cursul pentru adolescenți (12–17 ani) nu are încă o grupă formată (vine în curând). Cursurile au loc fizic la Raduga Creative Center din București și online. Cursurile pentru copii nu sunt încă deschise (momentan se poate lăsa doar o cerere „Anunță-mă”); când pornesc, sunt fizice, la centru, în grupe de maximum 6 copii, cu lecții de 60 de minute și maximum 8 lecții pe lună, iar varianta online se va adăuga mai târziu ca opțiune. Cursurile acoperă toate nivelurile CEFR (A1–C2).",
      ],
      [
        "3. Înscriere și plăți",
        "Înscrierea se face prin formularele de pe site sau prin WhatsApp. Prețurile sunt în lei și sunt cele de pe pagina Prețuri. Cursurile de grup se plătesc online cu cardul, prin Stripe: lunar (prima lună la înscriere, următoarele automat în fiecare lună, în ziua de început a cursului; abonamentul se oprește singur după ultima lună) sau integral în avans, cu 15% reducere. Lecțiile private se plătesc la rezervare. Plata cash sau prin transfer bancar e posibilă prin înțelegere directă cu noi. O plată online începută și neterminată păstrează locul în grupă cel mult 2 ore; după aceea locul se eliberează, iar înscrierea poate fi reluată cât timp mai sunt locuri. Într-o grupă care a început deja se poate intra la cerere: la A1 (4 luni) până la sfârșitul lunii 2, iar la cursurile mai lungi până la sfârșitul lunii 4. Recuperarea: 200 lei dacă s-au pierdut cel mult 4 lecții, altfel prețul lunar al acelei grupe pentru fiecare lună începută (500 lei la A1 online, 700 lei la A1 fizic, 600 lei la A2 online, și la fel pe celelalte niveluri). Timpul de recuperare cu profesorul este cât e nevoie.",
      ],
      [
        "4. Anulare și rambursare",
        [
          `Cui se aplică: regulile de mai jos se aplică înscrierilor făcute începând cu ${FROM.ro}. Dacă te-ai înscris înainte de această dată, pentru tine rămân valabile regulile și prețurile de la data înscrierii tale (secțiunea 4.1). Orice rambursare se calculează din ce ai plătit tu la înscriere, nu din lista de prețuri de acum.`,
          "Dreptul legal de retragere (14 zile): dacă te-ai înscris și ai plătit online, ai dreptul să te retragi din contract în 14 zile de la data înscrierii, fără să dai un motiv (OUG nr. 34/2014). Ne anunți cu butonul „Retrage-te din contract aici” din Contul meu sau printr-o declarație clară pe email la marhaba@centruldearabalibaneza.com, și îți confirmăm primirea pe email, cu data și ora. Îți returnăm toate sumele plătite, în cel mult 14 zile de la data la care ne-ai anunțat, prin aceeași metodă de plată, fără comision de procesare și fără taxă administrativă de anulare. Dacă ai cerut expres ca lecțiile să înceapă înainte să treacă cele 14 zile și te retragi după ce cursul a început, plătești doar lecțiile ținute până la data retragerii, proporțional cu prețul total al cursului. Pentru o grupă care începe în cele 14 zile, această cerere este necesară ca să intri în grupa respectivă: o faci bifând căsuța din formularul de înscriere, de la plată sau din Contul meu, ori scriindu-ne pe email sau pe WhatsApp. Dacă nu vrei, te poți înscrie la o grupă care începe mai târziu. După cele 14 zile se aplică regulile de anulare de mai jos.",
          `${MODEL_FORM_USE.ro} Îl găsești la secțiunea 4.2.`,
          "Cu cel puțin 7 zile înainte de începerea cursului: primești înapoi tot ce ai plătit, minus doar comisionul de procesare reținut de Stripe.",
          "Cu mai puțin de 7 zile înainte de începere și până la a doua lecție inclusiv: se rețin lecțiile deja ținute (proporțional din ce ai plătit) și comisionul de procesare Stripe, iar restul se returnează. Prima lecție funcționează ca lecție de test: dacă ritmul sau stilul nu ți se potrivesc, plătești doar acea lecție.",
          "După a doua lecție, luna în curs: nu se mai rambursează în bani. Valoarea lecțiilor rămase din acea lună devine credit (vezi „Credit”). Lunile anterioare nu se rambursează.",
          "Curs plătit integral (cu 15% reducere), lunile care nu au început: se returnează la prețul lunar redus (totalul plătit împărțit la numărul de luni ale cursului), minus taxa administrativă de anulare de 10% și comisionul de procesare Stripe. Suma returnată nu poate fi mai mică de 0. Exemplu: A1 fizic, 2.380 lei plătiți (595 lei pe lună). Renunți după 2 luni: 2 × 595 = 1.190 lei, minus 10% (119 lei) = 1.071 lei, minus comisionul Stripe.",
          "Plată lunară (abonament): anularea oprește întotdeauna toate plățile lunare viitoare. Lunile anterioare nu se rambursează.",
          "Exemplu, plată lunară: 500 lei pe lună, 8 lecții pe lună (62,50 lei pe lecție). Anulezi cu 10 zile înainte de start: primești 500 lei, minus comisionul Stripe. Renunți după prima lecție: 500 − 62,50 = 437,50 lei, minus comisionul Stripe. Renunți după a treia lecție: luna nu se mai rambursează în bani, iar cele 5 lecții rămase (312,50 lei) devin credit.",
          "Credit: este valabil 6 luni. Îl poți folosi într-o grupă viitoare, îl poți transfera altei persoane sau îl poți transforma în lecții private, la 150 lei lecția. Cu 30 de zile înainte de expirare îți trimitem un email de reamintire. Ce rămâne nefolosit la expirare se returnează în bani, minus comisionul de procesare Stripe.",
          "Absențe: o lecție se consideră ținută chiar dacă ai lipsit, cu excepția situațiilor deosebite acceptate de noi. Excepțiile pentru boală sau alte motive serioase se decid de la caz la caz.",
          "Lecții anulate de noi: se reprogramează sau se returnează în bani.",
          "Mutare în altă grupă: înainte de orice rambursare îți propunem mutarea într-o altă grupă de același nivel.",
          "Cum anulezi: cu butonul „Anulează cursul” din Contul meu (la cursurile de grup), printr-un email la marhaba@centruldearabalibaneza.com sau prin noi, cu confirmarea ta scrisă. Data anulării este data la care ne-ai trimis cererea.",
          "Termen: procesăm rambursarea în cel mult 14 zile de la anulare. Cât durează până apar banii în cont depinde de banca ta.",
          "Lecția de probă gratuită: proba costă 0 lei, iar cardul se salvează la programare fără să se încaseze nimic. O poți anula sau reprograma gratuit cu cel puțin 24 de ore înainte. Dacă nu te prezinți sau anulezi cu mai puțin de 24 de ore înainte, se încasează de pe card 150 lei, cât o lecție privată. Taxa poate fi rambursată dacă o contești și explici motivul; decidem caz cu caz.",
        ],
      ],
      [
        `4.1 Reguli pentru înscrierile de dinainte de ${FROM.ro}`,
        [
          "Cu cel puțin 7 zile înainte de începerea cursului: primești înapoi tot ce ai plătit, minus doar comisionul de procesare reținut de Stripe.",
          "Cu mai puțin de 7 zile înainte de începere și până la finalul primei săptămâni (primele două lecții): se reține contravaloarea lecțiilor deja ținute (proporțional din taxa lunară) și comisionul de procesare Stripe, iar restul lunii se returnează pe card. Prima lecție funcționează ca lecție de test: dacă ritmul sau stilul nu ți se potrivesc, plătești doar acea lecție.",
          "După lecția a doua (din a doua săptămână): luna în curs nu se mai rambursează în bani. Valoarea lecțiilor rămase din acea lună o poți păstra ca credit valabil 6 luni pentru o altă grupă sau un modul următor, sau o poți transforma în lecții private 1:1, la prețul unei lecții private (150 lei). Lunile anterioare nu se rambursează.",
          "Lunile viitoare plătite în avans (sau restul cursului plătit integral) care nu au început încă se returnează integral pe card, minus comisionul de procesare Stripe.",
          "Exemplu: 500 lei/lună, 8 lecții pe lună (62,50 lei pe lecție). Anulezi cu 10 zile înainte de start: primești 500 lei minus comisionul Stripe. Renunți după prima lecție: primești 500 − 62,50 = 437,50 lei, minus comisionul Stripe. Renunți după a treia lecție: luna nu se rambursează, dar cele 5 lecții rămase (312,50 lei) devin credit sau 2 lecții private (300 lei), iar diferența rămâne credit.",
          "Grupe cu plată lunară (abonament): anularea oprește întotdeauna toate plățile lunare viitoare.",
        ],
      ],
      [
        "4.2 Model de formular de retragere",
        [
          MODEL_WITHDRAWAL_FORM.ro.note,
          ...MODEL_WITHDRAWAL_FORM.ro.lines,
          MODEL_WITHDRAWAL_FORM.ro.footnote,
        ],
      ],
      [
        "5. Obligațiile cursantului",
        "Cursanții se obligă să participe activ la lecții, să respecte programul stabilit și să mențină un comportament adecvat în cadrul grupului. În cazul lecțiilor online, este necesară o conexiune stabilă la internet.",
      ],
      [
        "6. Proprietate intelectuală",
        "Toate materialele de curs, inclusiv prezentări, exerciții și înregistrări, sunt proprietatea Centrul de Arabă Libaneză și nu pot fi distribuite fără acord scris.",
      ],
      [
        "7. Limitarea responsabilității",
        "Ne rezervăm dreptul de a modifica programul cursurilor sau de a anula un curs în cazul în care numărul minim de participanți nu este atins, cu notificarea prealabilă a cursanților înscriși.",
      ],
      [
        "8. Contact",
        "Pentru orice întrebare, contactați-ne la marhaba@centruldearabalibaneza.com sau pe WhatsApp la +40 763 124 514.",
      ],
      [
        "9. Date de identificare",
        [
          "Firma: E-SERVICES TODAY S.R.L.",
          "Sediu social: Str. Dantelei nr. 12-14G, Bragadiru, județul Ilfov, cod poștal 077025",
          "CUI: 52051074",
          "Nr. de ordine în registrul comerțului: J2025046577002",
          "EUID: ROONRC.J2025046577002",
        ],
      ],
      [
        "10. Soluționarea litigiilor",
        "Dacă apare o nemulțumire, scrie-ne mai întâi la marhaba@centruldearabalibaneza.com și căutăm împreună o soluție. Ca și consumator, poți apela și la Autoritatea Națională pentru Protecția Consumatorilor (ANPC), inclusiv la soluționarea alternativă a litigiilor (SAL): reclamatiisal.anpc.ro.",
      ],
    ],
  },
  en: {
    title: "Terms & Conditions",
    updated: "Last updated:",
    updatedValue: "November 2026",
    sections: [
      [
        "1. Overview",
        "These terms and conditions govern the use of the website and educational services provided by Centrul de Arabă Libaneză (Lebanese Arabic with Ibra).",
      ],
      [
        "2. Services",
        "We offer Lebanese Arabic courses for adults (group and private); from 16, teenagers can join with a parent's consent. The teen course (12–17) has no group yet (coming soon). Courses run in person at Raduga Creative Center in Bucharest and online. Kids' courses are not open yet (for now you can only ask to be notified); when they start, they are in person at the centre, in groups of up to 6 children, with 60-minute lessons and up to 8 lessons a month, and an online option will be added later. Courses cover all CEFR levels (A1–C2).",
      ],
      [
        "3. Registration and payments",
        "Registration is completed through the forms on the website or via WhatsApp. Prices are in lei, as listed on the Prices page. Group courses are paid online by card through Stripe: monthly (the first month when you sign up, the following ones automatically on the course's start day each month; the subscription stops by itself after the last month) or in full upfront, with a 15% discount. Private lessons are paid when booked. Cash or bank transfer is possible by direct agreement with us. An online payment that is started and not finished holds the place in the group for at most 2 hours; after that the place is released, and the registration can be resumed while places remain. A group that has already started can be joined on request: on A1 (4 months) until the end of month 2, and on a longer course until the end of month 4. Catch-up is 200 lei if at most 4 lessons were missed, otherwise that group's monthly price for each month started (500 lei for A1 online, 700 lei for A1 in person, 600 lei for A2 online, and the same way for the other levels). The catch-up time with the teacher is as long as needed.",
      ],
      [
        "4. Cancellation and refund",
        [
          `Who this applies to: the rules below apply to sign-ups made from ${FROM.en}. If you signed up before that date, the rules and prices of your sign-up date still apply to you (section 4.1). Every refund is calculated from what you paid when you signed up, not from today's price list.`,
          "Legal right of withdrawal (14 days): if you signed up and paid online, you have the right to withdraw from the contract within 14 days of signing up, without giving a reason (Government Emergency Ordinance 34/2014). You tell us with the “Withdraw from the contract here” button in My account, or with a clear statement by email to marhaba@centruldearabalibaneza.com, and we confirm receipt by email, with the date and time. We refund everything you paid within 14 days of the day you told us, by the same payment method, with no processing fee and no administrative cancellation fee kept. If you expressly asked for lessons to begin before the 14 days were over and you withdraw after the course has started, you pay only for the lessons held up to the withdrawal date, in proportion to the total price of the course. For a group that starts within the 14 days, this request is needed to join that group: you make it by ticking the box in the sign-up form, at payment or in My account, or by writing to us by email or on WhatsApp. If you would rather not, you can sign up for a group that starts later. After the 14 days, the cancellation rules below apply.",
          `${MODEL_FORM_USE.en} You will find it in section 4.2.`,
          "At least 7 days before the course starts: you get back everything you paid, minus only the processing fee kept by Stripe.",
          "Less than 7 days before the start, up to and including the second lesson: the lessons already held (pro rata from what you paid) and the Stripe processing fee are kept, and the rest is refunded. The first lesson works as a test lesson: if the pace or style does not suit you, you pay only for that lesson.",
          "After the second lesson, the month in progress: it is no longer refunded in money. The value of that month's remaining lessons becomes credit (see “Credit”). Earlier months are not refunded.",
          "Course paid in full (15% discount), months not started: they are refunded at the discounted monthly price (the total paid divided by the number of months in the course), minus the 10% administrative cancellation fee and the Stripe processing fee. The refund cannot be less than 0. Example: A1 in person, 2,380 lei paid (595 lei a month). You leave after 2 months: 2 × 595 = 1,190 lei, minus 10% (119 lei) = 1,071 lei, minus the Stripe fee.",
          "Monthly payment (subscription): cancelling always stops all future monthly charges. Earlier months are not refunded.",
          "Example, monthly payment: 500 lei a month, 8 lessons a month (62.50 lei a lesson). You cancel 10 days before the start: you get 500 lei back, minus the Stripe fee. You leave after the first lesson: 500 − 62.50 = 437.50 lei, minus the Stripe fee. You leave after the third lesson: the month is no longer refunded in money, and the 5 remaining lessons (312.50 lei) become credit.",
          "Credit: it is valid for 6 months. You can use it in a later group, transfer it to another person, or turn it into private lessons at 150 lei each. We send a reminder email 30 days before it expires. Anything unused at expiry is refunded in money, minus the Stripe processing fee.",
          "Absences: a lesson counts as held even if you were absent, except in special situations that we accept. Exceptions for illness or other serious reasons are decided case by case.",
          "Lessons cancelled by us: they are rescheduled or refunded in money.",
          "Moving to another group: before any refund, we offer you a move to another group of the same level.",
          "How to cancel: with the “Cancel the course” button in My account (for group courses), by email to marhaba@centruldearabalibaneza.com, or through us, with your written confirmation. The cancellation date is the day you sent us your request.",
          "Timing: we process the refund within 14 days of the cancellation. How long the money takes to appear depends on your bank.",
          "Free trial lesson: the trial costs 0 lei, and your card is saved when you book without anything being charged. You can cancel or reschedule free of charge at least 24 hours ahead. If you do not show up, or cancel less than 24 hours ahead, 150 lei is charged to the card, the price of a private lesson. The fee may be refunded if you appeal it and explain why; we decide case by case.",
        ],
      ],
      [
        `4.1 Rules for sign-ups made before ${FROM.en}`,
        [
          "At least 7 days before the course starts: you get back everything you paid, minus only the processing fee kept by Stripe.",
          "Less than 7 days before the start and until the end of the first week (the first two lessons): the lessons already held are kept (pro rata from the monthly fee) together with the Stripe processing fee, and the rest of the month is refunded to your card. The first lesson works as a test lesson: if the pace or style does not suit you, you pay only for that lesson.",
          "After the second lesson (from the second week): the current month is no longer refunded in money. You can keep the value of that month's remaining lessons as credit, valid for 6 months, for another group or the next module, or turn it into private 1:1 lessons at the price of a private lesson (150 lei). Earlier months are not refunded.",
          "Future months paid in advance (or the rest of a course paid in full) that have not started yet are refunded in full to your card, minus the Stripe processing fee.",
          "Example: 500 lei/month, 8 lessons a month (62.50 lei a lesson). You cancel 10 days before the start: you get 500 lei back, minus the Stripe fee. You leave after the first lesson: you get 500 − 62.50 = 437.50 lei, minus the Stripe fee. You leave after the third lesson: the month is not refunded, but the 5 remaining lessons (312.50 lei) become credit or 2 private lessons (300 lei), with the difference kept as credit.",
          "Groups paid monthly (subscription): cancelling always stops all future monthly charges.",
        ],
      ],
      [
        "4.2 Model withdrawal form",
        [
          MODEL_WITHDRAWAL_FORM.en.note,
          ...MODEL_WITHDRAWAL_FORM.en.lines,
          MODEL_WITHDRAWAL_FORM.en.footnote,
        ],
      ],
      [
        "5. Student responsibilities",
        "Students agree to participate actively, respect the agreed schedule, and maintain appropriate conduct in the group. For online lessons, a stable internet connection is required.",
      ],
      [
        "6. Intellectual property",
        "All course materials, including presentations, exercises, and recordings, are the property of Centrul de Arabă Libaneză (Lebanese Arabic with Ibra) and may not be distributed without written permission.",
      ],
      [
        "7. Limitation of liability",
        "We reserve the right to modify course schedules or cancel a course if the minimum number of participants is not reached, with prior notice to registered students.",
      ],
      [
        "8. Contact",
        "For any questions, contact us at marhaba@centruldearabalibaneza.com or on WhatsApp at +40 763 124 514.",
      ],
      [
        "9. Company details",
        [
          "Company: E-SERVICES TODAY S.R.L.",
          "Registered office: Str. Dantelei nr. 12-14G, Bragadiru, județul Ilfov, cod poștal 077025",
          "Tax ID (CUI): 52051074",
          "Trade Register No.: J2025046577002",
          "EUID: ROONRC.J2025046577002",
        ],
      ],
      [
        "10. Dispute resolution",
        "If something goes wrong, write to us first at marhaba@centruldearabalibaneza.com and we will look for a solution together. As a consumer, you can also turn to the Romanian National Authority for Consumer Protection (ANPC), including its alternative dispute resolution (SAL) service: reclamatiisal.anpc.ro.",
      ],
    ],
  },
} as const;

const TermsContent = () => {
  const { lang } = useI18n();
  const page = content[lang];

  // No <head> here: the title, description and canonical are served by the
  // route (src/lib/seoHead.ts), which is also what meta-length.test.ts
  // length-checks. A second copy in the component put two of each in the HTML.

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main
        id="main-content"
        className="w-full max-w-3xl 2xl:max-w-4xl mx-auto px-gutter pt-36 pb-28"
      >
        <h1 className="font-display text-display-lg font-bold tracking-tight text-foreground mb-8">
          {page.title}
        </h1>
        <div className="prose prose-sm text-muted-foreground space-y-6">
          <p>
            <strong>{page.updated}</strong>{" "}
            {"updatedValue" in page ? page.updatedValue : "Noiembrie 2026"}
          </p>
          {page.sections.map(([title, body]) => (
            <section key={title} className="space-y-2">
              <h2 className="text-lg font-semibold text-foreground">{title}</h2>
              {typeof body === "string" ? (
                <p>{body}</p>
              ) : (
                body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)
              )}
            </section>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
};

const Terms = () => <TermsContent />;

export default Terms;
