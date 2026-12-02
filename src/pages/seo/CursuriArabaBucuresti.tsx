import { Link } from "@/components/LocalizedLink";
import { Helmet } from "react-helmet-async";
import LandingLayout from "@/components/seo/LandingLayout";
import { MAX_GROUP_SIZE } from "@/lib/groupSize";

const FAQ = [
  {
    q: "Unde se țin cursurile de arabă în București?",
    a: "La Raduga Creative Center, Strada Icoanei 80, sector 2 — cu acces ușor cu metroul (M2 Piața Romană / M1 Ștefan cel Mare) și tramvai. Sala e mică și liniștită, cu maximum 8 cursanți per grupă.",
  },
  {
    q: "Sunt cursuri de arabă în București pentru începători?",
    a: "Da, nivelul A1 pornește de la zero — nu ai nevoie de nicio cunoștință prealabilă. Fiecare grupă are propriile zile și ore, iar unde a ajuns fiecare grupă în desfășurare vezi live pe pagina nivelului; noile grupe A1 online sunt deschise — datele le vezi pe pagina A1. Vezi și pagina „arabă pentru începători” pentru ce anume înveți în primele luni.",
  },
  {
    q: "Cât costă un curs de arabă în București?",
    a: "500 lei/lună online sau 700 lei/lună fizic (2 lecții de 90 min pe săptămână). Cu 15% reducere la plata integrală a nivelului. Meditațiile 1:1 costă 150 lei/lecție online și 210 lei fizic. Prima lecție de probă este gratuită.",
  },
  {
    q: "Există și cursuri de arabă pentru copii în București?",
    a: "Avem un program pentru copii 6–11 ani, fizic, la centru, prin joc, cântece și povești — dar momentan nu avem cursuri pentru copii — lasă-ți datele și te anunțăm. Formularul e pe pagina cursului pentru copii.",
  },
];

const CursuriArabaBucuresti = () => (
  <>
    <Helmet>
      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "LocalBusiness",
          "@id":
            "https://centruldearabalibaneza.com/cursuri-araba-bucuresti#localbusiness",
          parentOrganization: {
            "@id": "https://centruldearabalibaneza.com/#organization",
          },
          name: "Centrul de Arabă Libaneză cu Ibra — București",
          description:
            "Cursuri de arabă libaneză în București: grupe mici A1–C2, meditații 1:1 și curs pentru copii. Profesor nativ. Str. Icoanei 80, sector 2.",
          url: "https://centruldearabalibaneza.com/cursuri-araba-bucuresti",
          image: "https://centruldearabalibaneza.com/og-image.png",
          telephone: "+40763124514",
          email: "marhaba@centruldearabalibaneza.com",
          priceRange: "500–700 RON/lună",
          address: {
            "@type": "PostalAddress",
            streetAddress: "Raduga Creative Center, Strada Icoanei 80",
            addressLocality: "București",
            addressRegion: "Sector 2",
            postalCode: "020451",
            addressCountry: "RO",
          },
          geo: {
            "@type": "GeoCoordinates",
            latitude: 44.446,
            longitude: 26.1053,
          },
          areaServed: [
            { "@type": "City", name: "București" },
            { "@type": "AdministrativeArea", name: "Ilfov" },
          ],
          // One set of hours everywhere (owner, 4 Nov 2026): every day 09:00–18:00.
          openingHoursSpecification: [
            {
              "@type": "OpeningHoursSpecification",
              dayOfWeek: [
                "Monday",
                "Tuesday",
                "Wednesday",
                "Thursday",
                "Friday",
                "Saturday",
                "Sunday",
              ],
              opens: "09:00",
              closes: "18:00",
            },
          ],
          // No aggregateRating — see the note in Index.tsx. The Preply rating is
          // real but off-site, and Google's guidelines forbid aggregating another
          // site's ratings into your own markup. It stays visible on the page
          // instead, attributed and linked.
        })}
      </script>
    </Helmet>
    <LandingLayout
      slug="cursuri-araba-bucuresti"
      enHref="/en/arabic-classes-near-me"
      title="Cursuri de arabă libaneză în București — profesor nativ, grupe mici"
      metaTitle="Cursuri Arabă București 2026 | Prima Lecție Gratuită"
      description="Cursuri de arabă în București, str. Icoanei 80: grupe mici A1–C2 de la 700 lei/lună, meditații 1:1 și curs pentru copii. Prima lecție de probă e gratuită."
      crumb="Cursuri de arabă libaneză București"
      lead="Cursuri de arabă libaneză în București cu profesor nativ, la Raduga Creative Center (Str. Icoanei 80, sector 2). Grupe mici, niveluri A1–C2, adulți și copii."
      faq={FAQ}
    >
      <p>
        Cauți un curs de arabă <strong>în București</strong>, cu profesor nativ
        și grupă mică, într-o locație accesibilă? La{" "}
        <Link to="/">Centrul de Arabă Libaneză cu Ibra</Link> predăm fizic la{" "}
        <strong>Raduga Creative Center, Strada Icoanei 80</strong> — aproape de
        metroul Piața Romană (M2) și Ștefan cel Mare (M1).
      </p>

      <h2>Zone din București din care ne vin studenți</h2>
      <p>
        Sala e în <strong>sectorul 2</strong>, aproape de stațiile de metrou
        Piața Romană (M2) și Ștefan cel Mare (M1), așa că e ușor accesibilă din
        aproape orice zonă a orașului:
      </p>
      <ul>
        <li>
          <strong>Centru & sector 1</strong> (Dorobanți, Aviatorilor, Victoriei,
          Cotroceni) — 10–15 min cu metroul M2.
        </li>
        <li>
          <strong>Sector 2 & 3</strong> (Moșilor, Obor, Colentina, Iancului,
          Titan) — 15–20 min cu tramvaiul 21 sau metroul M1.
        </li>
        <li>
          <strong>Sector 4 & 5</strong> (Tineretului, Unirii, Rahova) — 15–20
          min cu M2 până la Piața Romană.
        </li>
        <li>
          <strong>Sector 6 & Militari</strong> — 25 min cu M3 → M2, sau alegi{" "}
          <Link to="/cursuri-limba-araba">varianta online</Link>.
        </li>
        <li>
          <strong>Pipera, Băneasa, Ilfov (Voluntari, Otopeni)</strong> — cel mai
          simplu pe M2 până la Piața Romană; parcarea în zonă e ok seara.
        </li>
      </ul>

      <h2>Ce cursuri de arabă găsești în București</h2>
      <ul>
        <li>
          <strong>
            <Link to="/cursuri/grup">Curs de grup adulți A1–C2</Link>
          </strong>{" "}
          — 2 lecții/săpt., zilele și orele diferă de la grupă la grupă, max.{" "}
          {MAX_GROUP_SIZE.fizic} cursanți fizic / max. {MAX_GROUP_SIZE.online}{" "}
          cursanți online. De la 700 lei/lună fizic.
        </li>
        <li>
          <strong>
            <Link to="/meditatii-araba">Meditații de arabă 1:1</Link>
          </strong>{" "}
          — 150 lei/lecție online, 210 lei fizic, program flexibil, la centru
          (Raduga Creative Center) sau online.
        </li>
        <li>
          <strong>
            <Link to="/cursuri/copii">Curs pentru copii 6–11 ani</Link>
          </strong>{" "}
          — momentan nu avem grupe pentru copii; lasă-ți datele și te anunțăm.
        </li>
      </ul>

      <h2>Cum ajungi la sală</h2>
      <p>
        <strong>Adresă:</strong> Raduga Creative Center, Strada Icoanei 80,
        sector 2, București.
        <br />
        <strong>Metrou:</strong> M2 Piața Romană (5 min pe jos) sau M1 Ștefan
        cel Mare.
        <br />
        <strong>Tramvai:</strong> stații pe Bd. Carol I și Bd. Dacia.
        <br />
        <strong>Parcare:</strong> stradală (contra cost, aplicație parcare);
        zonă rezidențială liniștită.
      </p>

      <h2>De ce fizic în București vs online</h2>
      <p>
        Fizic ai relația directă cu profesorul, colegi de grupă cu care exersezi
        și un ritual săptămânal care te ține pe cale. Online e mai flexibil și
        mai ieftin, dar pierzi din energia grupei. Dacă locuiești în București
        și programul îți permite, <strong>fizic e alegerea mai bună</strong>.
        Dacă locuiești în alt oraș sau în diaspora, ai{" "}
        <Link to="/cursuri-limba-araba">cursuri online</Link> cu aceeași metodă.
      </p>

      <p>
        Începe cu o <Link to="/trial">lecție de probă gratuită de 50 min</Link>,
        fizic la sală sau online.
      </p>
    </LandingLayout>
  </>
);

export default CursuriArabaBucuresti;
