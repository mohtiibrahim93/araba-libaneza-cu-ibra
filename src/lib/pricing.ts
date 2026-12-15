// Course pricing as the site displays it. The values come from
// supabase/functions/_shared/prices.ts, which is also what Stripe charges, so
// the two can never drift. Online prices are stored there; physical
// (in-center) prices are derived at +40%, rounded to the nearest 10 LEI.

import type { LevelType } from "@/components/RegistrationForm/types";
import {
  GROUP_FULL_COURSE_DISCOUNT,
  GROUP_MONTHLY_ONLINE,
  GROUP_MONTHS,
  KIDS_GROUP_MONTHLY,
  PHYSICAL_MULTIPLIER,
  PRIVATE_DISCOUNT_TIERS,
  PRIVATE_LESSON,
  physicalPrice,
  privateDiscountFor,
} from "../../supabase/functions/_shared/prices";

export {
  GROUP_FULL_COURSE_DISCOUNT,
  PHYSICAL_MULTIPLIER,
  PRIVATE_DISCOUNT_TIERS,
  physicalPrice,
  privateDiscountFor,
};

export type CourseFormat = "online" | "fizic";

export const priceFor = (online: number, format: CourseFormat): number =>
  format === "fizic" ? physicalPrice(online) : online;

export const ONLINE_PRICES = {
  /** Group course — monthly fee per CEFR level (online). */
  groupMonthly: GROUP_MONTHLY_ONLINE as Record<LevelType, number>,
  /** Private 1:1 lesson (single session, online). */
  privateLesson: PRIVATE_LESSON,
  /** Kids private 1:1 lesson (online): the same price as an adult's. */
  kidsPrivateLesson: PRIVATE_LESSON,
  /** Kids group — monthly fee per child, minimum 4 (online). In person takes
   *  the same +40% as every other course. */
  kidsGroupMonthly: KIDS_GROUP_MONTHLY,
};

/** Monthly group price for a level and format. Unknown level falls back to A1;
 *  an unknown format falls back to online, so a gap never overcharges.
 *
 *  `ownPrice` is the price set on the group itself (group_cohorts.price_lei,
 *  "Preț (LEI)" in the admin's group editor). A group that has one keeps it
 *  whatever the list says: the two in-person groups that started in September
 *  2026 run at 500 lei (A1) and 600 lei (A2) a month, while the list price of
 *  an in-person group stays 700 and 840 (owner, 11 Nov 2026). */
export function groupMonthlyPrice(
  level: string | null | undefined,
  format: string | null | undefined,
  ownPrice?: number | string | null,
): number {
  const own = ownPrice == null || ownPrice === "" ? NaN : Number(ownPrice);
  if (Number.isFinite(own) && own > 0) return own;
  const key = (level ?? "").toUpperCase() as LevelType;
  const online =
    ONLINE_PRICES.groupMonthly[key] ?? ONLINE_PRICES.groupMonthly.A1;
  return priceFor(online, format === "fizic" ? "fizic" : "online");
}

/**
 * Number of monthly charges for a group course, per CEFR level (display side).
 *
 * A group "month" = 8 lessons (2×/week × ~4 weeks), so months = ceil(lessons/8)
 * from the curriculum lesson totals (src/data/curriculum.ts). It is GROUP_MONTHS
 * of supabase/functions/_shared/prices.ts, the value Stripe actually bills against.
 */
export const GROUP_COURSE_MONTHS: Record<LevelType, number> = GROUP_MONTHS;

/** A discount rate as a label, e.g. 0.15 -> "−15%". */
export const discountLabel = (rate: number): string =>
  `−${Math.round(rate * 100)}%`;

/** The next tier a buyer has not reached yet, for "N more to unlock -X%". */
export const nextPrivateTier = (
  quantity: number,
): { needed: number; pct: number } | null => {
  const upcoming = [...PRIVATE_DISCOUNT_TIERS]
    .reverse()
    .find((tier) => quantity < tier.from);
  return upcoming
    ? { needed: upcoming.from - quantity, pct: Math.round(upcoming.rate * 100) }
    : null;
};

/** The package headlined on the price card: the top tier. */
export const PRIVATE_PACKAGE_SIZE = 20;
export const PRIVATE_PACKAGE_DISCOUNT =
  privateDiscountFor(PRIVATE_PACKAGE_SIZE);

/** Full price of the package before the discount. */
export const privatePackageFull = (): number =>
  ONLINE_PRICES.privateLesson * PRIVATE_PACKAGE_SIZE;

/** What the package actually costs. */
export const privatePackageDiscounted = (): number =>
  Math.round(privatePackageFull() * (1 - PRIVATE_PACKAGE_DISCOUNT));

/** "1.700" in Romanian, "1,700" in English (audit, 1 Nov 2026: English pages
 * showed Romanian number formatting). Romanian unless a language is given. */
export const formatLei = (n: number, lang: "ro" | "en" = "ro"): string =>
  n.toLocaleString(lang === "en" ? "en-GB" : "ro-RO");

/** Compact dual-price string, e.g. "Online 500 · Fizic 700 LEI / lună". */
export const dualPriceLabel = (
  online: number,
  unit: string,
  labels: { online: string; fizic: string },
): string =>
  `${labels.online} ${formatLei(online)} · ${labels.fizic} ${formatLei(
    physicalPrice(online),
  )} ${unit}`;

/**
 * The prices the site's copy quotes, in one place (audit P2: prices were
 * typed into about 30 strings and drifted). Change ONLINE_PRICES above and
 * every sentence built from this follows.
 */
export const PRICE = {
  /** Group course, cheapest level (A1), per month online / in person. */
  groupFromOnline: ONLINE_PRICES.groupMonthly.A1,
  groupFromFizic: physicalPrice(ONLINE_PRICES.groupMonthly.A1),
  /** Group course, dearest level (C2), per month online. */
  groupToOnline: ONLINE_PRICES.groupMonthly.C2,
  /** Private 1:1 lesson, 60 minutes, online / in person. */
  privateOnline: ONLINE_PRICES.privateLesson,
  privateFizic: physicalPrice(ONLINE_PRICES.privateLesson),
  /** Kids group, per child per month (online). */
  kidsMonthly: ONLINE_PRICES.kidsGroupMonthly,
  kidsMonthlyFizic: physicalPrice(ONLINE_PRICES.kidsGroupMonthly),
  /** A missed free trial is charged the price of a private lesson. */
  noShowFee: ONLINE_PRICES.privateLesson,
} as const;
