/**
 * What /checkout says about a monthly group subscription (owner, 29 Nov
 * 2026): the month(s) paid now, then the monthly charges on the course's
 * start day each month, until the last month. The dates come from
 * create-subscription (supabase/functions/_shared/group-billing-timing.ts),
 * so the page says what Stripe will do. Amounts are "500 lei", never "RON".
 */
import { longDay } from "@/lib/earlyStart";

/** An amount in bani as "500 lei": /checkout says "lei", never "RON". */
export const leiAmount = (bani: number, english: boolean) =>
  `${new Intl.NumberFormat(english ? "en-GB" : "ro-RO", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(bani / 100)} lei`;

/**
 * When a monthly group subscription charges (create-subscription, from
 * _shared/group-billing-timing.ts): the month(s) paid now, then the dates of
 * the monthly charges, on the course's start day each month.
 */
export type Billing = {
  firstMonth: number;
  monthsAtSignup: number;
  charges: number;
  chargeDates: string[];
};
export const asBilling = (v: unknown): Billing | null => {
  const b = v as Billing | null | undefined;
  return b &&
    typeof b.monthsAtSignup === "number" &&
    typeof b.charges === "number" &&
    Array.isArray(b.chargeDates)
    ? b
    : null;
};

/** What the monthly plan charges and when, in the page's language. */
export function subscriptionTerms(input: {
  english: boolean;
  monthlyBani: number;
  monthsTotal: number;
  billing: Billing | null;
}): { title: string; text: string } {
  const { english, monthlyBani, monthsTotal, billing } = input;
  const fmt = (b: number) => leiAmount(b, english);
  if (!billing) {
    return {
      title: english
        ? `Monthly subscription · ${monthsTotal} months`
        : `Abonament lunar · ${monthsTotal} luni`,
      text: english
        ? `${fmt(monthlyBani)} / month, billed monthly for ${monthsTotal} months (total ${fmt(monthlyBani * monthsTotal)}). It stops automatically after the last month. You pay the first month now.`
        : `${fmt(monthlyBani)} / lună, facturat lunar timp de ${monthsTotal} luni (total ${fmt(monthlyBani * monthsTotal)}). Se oprește automat după ultima lună. Achiți prima lună acum.`,
    };
  }
  const later = billing.chargeDates.length;
  const months = billing.monthsAtSignup + later;
  const lang = english ? "en" : "ro";
  const first = billing.chargeDates[0]
    ? longDay(billing.chargeDates[0], lang)
    : "";
  const last = billing.chargeDates[later - 1]
    ? longDay(billing.chargeDates[later - 1]!, lang)
    : "";
  // Two months at sign-up are "the first two" only from month 1; someone
  // joining a group under way pays the month in progress and the next.
  const twoMonths =
    billing.firstMonth > 1
      ? english
        ? "this month and the next"
        : "luna aceasta și următoarea"
      : english
        ? "the first two months"
        : "primele două luni";
  const now =
    billing.monthsAtSignup > 1
      ? english
        ? `You pay ${twoMonths} now: ${fmt(monthlyBani * 2)}, because the group's next month starts in less than 48 hours.`
        : `Acum plătești ${twoMonths}: ${fmt(monthlyBani * 2)}, pentru că următoarea lună a grupei începe în mai puțin de 48 de ore.`
      : english
        ? `You pay the first month now: ${fmt(monthlyBani)}.`
        : `Prima lună o plătești acum: ${fmt(monthlyBani)}.`;
  const next =
    later === 0
      ? english
        ? "No further payments follow."
        : "Nu urmează alte plăți."
      : later === 1
        ? english
          ? `The next month is charged automatically on the course's start day: ${fmt(monthlyBani)} on ${first}.`
          : `Luna următoare se plătește automat în ziua de început a cursului: ${fmt(monthlyBani)} pe ${first}.`
        : english
          ? `The next ${later} months are charged automatically, ${fmt(monthlyBani)} each, on the course's start day each month: the first on ${first}, the last on ${last}.`
          : `Următoarele ${later} luni se plătesc automat, câte ${fmt(monthlyBani)}, în fiecare lună în ziua de început a cursului: prima pe ${first}, ultima pe ${last}.`;
  return {
    title: english
      ? `Monthly subscription · ${months} ${months === 1 ? "month" : "months"}`
      : `Abonament lunar · ${months} ${months === 1 ? "lună" : "luni"}`,
    text: english
      ? `${now} ${next} Total ${fmt(monthlyBani * months)}. It stops automatically after the last month.`
      : `${now} ${next} Total ${fmt(monthlyBani * months)}. Se oprește automat după ultima lună.`,
  };
}

