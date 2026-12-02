/**
 * Shared Schema.org building blocks for the /cursuri/* pages.
 *
 * These pages used to put `courseMode` directly on the `Course`. That property
 * is defined on `CourseInstance`, not on `Course`, so a crawl reported a
 * "Schema.org validation error" on /cursuri/grup, /cursuri/copii and
 * /cursuri/private. Google's Course rich result reads delivery mode and
 * workload from `hasCourseInstance` too, so the fix and the enhancement are
 * the same change.
 *
 * Everything here mirrors what the pages actually say — the workloads come from
 * the site's own copy ("90 min, de 2 ori pe săptămână" for group lessons,
 * "60 minute / lecție" for 1:1) — so the markup cannot drift into claiming a
 * schedule the site does not offer.
 */

import { ONLINE_PRICES, physicalPrice } from "@/lib/pricing";
import type { LevelType } from "@/components/RegistrationForm/types";
import { GOOGLE_MAPS_PROFILE_URL } from "@/lib/googleBusiness";

const BASE_URL = "https://centruldearabalibaneza.com";

export type CourseMode = "onsite" | "online";

/**
 * Profiles that identify this organisation elsewhere on the web.
 *
 * sameAs used to be `${BASE_URL}/` — the markup said "this organisation is
 * also itself", which is a tautology and tells Google nothing. The field
 * exists to connect the site to independent profiles so they can be read as
 * one entity, and a self-reference connects it to nothing.
 *
 * Only real, verifiable profiles belong here. A sameAs pointing at a page
 * that does not exist, or does not clearly belong to this business, is worse
 * than an empty list. Add social and directory profiles as they are
 * confirmed.
 */
export const ORGANIZATION_SAME_AS: readonly string[] = [
  // Tutoring platforms and directories, where the business is listed under its
  // own name with reviews attached.
  "https://preply.com/en/tutor/471612",
  "https://www.superprof.com.ro/vorbitor-nativ-araba-libaneza-experiente-peste-ani-predarea-dialectul-libanez.html",
  "https://meditatii.ro/meditatii/limba-araba-ibrahim-gabriel-moaty-26623",
  "https://anunturi-meditatii.ro/araba/meditator-ibrahim-gabriel_52392",
  "https://www.olx.ro/d/oferta/araba-libaneza-cu-ibra-IDgE526.html",
  // The Google Business Profile (Google Maps listing). Imported rather than
  // written out again: this was a second copy of the share link, so the two
  // could drift and only one of them would ever be checked.
  GOOGLE_MAPS_PROFILE_URL,
  // Social profiles.
  "https://www.instagram.com/culturalibanezaro",
  "https://www.tiktok.com/@lebanesewithibra",
  "https://www.facebook.com/share/1FKpnqyggC/",
] as const;

/**
 * The teacher, as one identifiable person rather than a first name.
 *
 * "Ibra" is what the site calls him and what visitors search for, so it stays
 * as alternateName — but a Person node with only a nickname cannot be matched
 * to anything. The full name plus his own tutor profiles let Google and the
 * answer engines read the courses, the Preply reviews and the Superprof listing
 * as one teacher instead of three unrelated pages.
 *
 * The @id is the same node the Organization's founder points at in
 * src/routes/__root.tsx, so both blocks on a page describe one person.
 */
export const INSTRUCTOR_ID = `${BASE_URL}/#ibra`;

export const COURSE_INSTRUCTOR = {
  "@type": "Person",
  "@id": INSTRUCTOR_ID,
  // The owner's name as on Preply; Gabriel is his baptism name, used on
  // Facebook and other profiles. "Moaty" is the spelling in the meditatii.ro
  // profile URL below. Ibra is the name every visitor sees.
  name: "Ibrahim Mohti",
  alternateName: ["Ibra", "Ibrahim Gabriel Mohti", "Ibrahim Gabriel Moaty"],
  jobTitle: "Profesor de arabă libaneză",
  description: "Profesor nativ de arabă libaneză",
  sameAs: [
    "https://preply.com/en/tutor/471612",
    "https://www.superprof.com.ro/vorbitor-nativ-araba-libaneza-experiente-peste-ani-predarea-dialectul-libanez.html",
    "https://meditatii.ro/meditatii/limba-araba-ibrahim-gabriel-moaty-26623",
    "https://anunturi-meditatii.ro/araba/meditator-ibrahim-gabriel_52392",
  ],
} as const;

export const COURSE_PROVIDER = {
  "@type": "Organization",
  name: "Centrul de Arabă Libaneză cu Ibra",
  url: `${BASE_URL}/`,
  sameAs: ORGANIZATION_SAME_AS,
} as const;

/** The one physical venue, matching the address shown in the footer. */
export const ONSITE_LOCATION = {
  "@type": "Place",
  name: "Raduga Creative Center",
  address: {
    "@type": "PostalAddress",
    streetAddress: "Strada Icoanei 80",
    addressLocality: "București",
    addressCountry: "RO",
  },
} as const;

/** Two 90-minute group sessions a week. */
export const GROUP_WEEKLY_WORKLOAD = "PT3H";
/** A single 1:1 lesson. */
export const PRIVATE_LESSON_WORKLOAD = "PT1H";

interface InstanceOptions {
  /** ISO 8601 duration of expected work per repeat, e.g. "PT3H" a week. */
  workload?: string;
  /** e.g. "Weekly". Omit when the schedule is arranged per student. */
  repeatFrequency?: string;
  /** Defaults to both delivery modes. */
  modes?: readonly CourseMode[];
}

/** "Weekly" and friends as the ISO 8601 durations Schedule expects. */
const REPEAT_AS_DURATION: Record<string, string> = {
  Weekly: "P1W",
  Daily: "P1D",
  Monthly: "P1M",
};

/**
 * Builds the `hasCourseInstance` array. One entry per delivery mode, because
 * `courseMode` describes an instance and the onsite one also carries a place.
 *
 * The cadence goes inside a `Schedule` under `courseSchedule`, not straight on
 * the instance. `repeatFrequency` belongs to Schedule — putting it directly on
 * a CourseInstance is an undefined property for that type, which is what a
 * schema.org validator flags, and it was doing so on all eight pages that
 * describe a course.
 */
export function courseInstances({
  workload,
  repeatFrequency,
  modes = ["onsite", "online"],
}: InstanceOptions = {}): Record<string, unknown>[] {
  const schedule = repeatFrequency
    ? {
        courseSchedule: {
          "@type": "Schedule",
          repeatFrequency:
            REPEAT_AS_DURATION[repeatFrequency] ?? repeatFrequency,
        },
      }
    : {};
  return modes.map((mode) => ({
    "@type": "CourseInstance",
    courseMode: mode,
    ...(workload ? { courseWorkload: workload } : {}),
    ...schedule,
    ...(mode === "onsite" ? { location: ONSITE_LOCATION } : {}),
    instructor: COURSE_INSTRUCTOR,
  }));
}

/**
 * The group course's monthly fee, as offers Google can read.
 *
 * Both numbers come from src/lib/pricing.ts — the same module the page prints
 * them from — so a price change cannot leave the markup quoting last term's
 * fee. It is a fee per month, not a total, and UnitPriceSpecification is what
 * says so: a bare `price` would read as the whole course.
 */
export function groupMonthlyOffers(
  level: LevelType,
  url: string,
): Record<string, unknown>[] {
  const online = ONLINE_PRICES.groupMonthly[level];
  return (
    [
      { mode: "online" as const, price: online },
      { mode: "onsite" as const, price: physicalPrice(online) },
    ] satisfies { mode: CourseMode; price: number }[]
  ).map(({ mode, price }) => ({
    "@type": "Offer",
    name: mode === "online" ? "Online" : "Fizic, în București",
    category: mode,
    url,
    availability: "https://schema.org/InStock",
    priceSpecification: {
      "@type": "UnitPriceSpecification",
      price,
      priceCurrency: "RON",
      billingDuration: "P1M",
      referenceQuantity: {
        "@type": "QuantitativeValue",
        value: 1,
        unitCode: "MON",
      },
    },
  }));
}

/** Two 60-minute kids' lessons a week (at most 8 a month). */
export const KIDS_WEEKLY_WORKLOAD = "PT2H";

/**
 * The kids' course is not open yet: visitors join a waiting list
 * (NotifyMeForm), so neither offer can be bought today. PreOrder is the
 * schema.org value for "announced, sign up now, delivered later", which is what
 * a waiting list is; InStock would promise a seat the site cannot sell.
 *
 * Nothing the kids' page loads says whether a kids' group is running — the
 * sign-up form closes the course by rule (RegistrationFormSection), not from
 * data — so this is not conditional. When the course opens, this and the page's
 * waiting-list panel change together.
 */
export const KIDS_COURSE_AVAILABILITY = "https://schema.org/PreOrder";

/**
 * The kids' course offers, in person only (online comes later), priced from
 * src/lib/pricing.ts like the group offers above: the group as a monthly fee,
 * a private lesson as a single price.
 */
export function kidsCourseOffers(url: string): Record<string, unknown>[] {
  return [
    {
      "@type": "Offer",
      name: "Grupă copii, fizic, în București",
      category: "onsite",
      url,
      availability: KIDS_COURSE_AVAILABILITY,
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: physicalPrice(ONLINE_PRICES.kidsGroupMonthly),
        priceCurrency: "RON",
        billingDuration: "P1M",
        referenceQuantity: {
          "@type": "QuantitativeValue",
          value: 1,
          unitCode: "MON",
        },
      },
    },
    {
      "@type": "Offer",
      name: "Lecție privată copii, fizic, în București",
      category: "onsite",
      url,
      availability: KIDS_COURSE_AVAILABILITY,
      price: physicalPrice(ONLINE_PRICES.kidsPrivateLesson),
      priceCurrency: "RON",
    },
  ];
}
