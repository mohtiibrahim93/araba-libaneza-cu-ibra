/**
 * What /checkout says about a monthly group subscription (owner, 29 Nov
 * 2026): the months paid now (from month 1, also for someone joining a group
 * already under way: owner, 2 Dec 2026), then the monthly charges on the
 * course's start day each month, until the last month. The dates come from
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
 * _shared/group-billing-timing.ts): the months paid now, then the dates of
 * the monthly charges, on the course's start day each month.
 */
export type Billing = {
  /** The month the sign-up payment starts at: 1 (everyone pays from month 1). */
  firstMonth: number;
  /** The course month under way at sign-up; older answers may lack it. */
  joinedMonth?: number;
  /** Months paid now, from firstMonth. */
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

const dayMonth = (day: string, english: boolean) =>
  new Intl.DateTimeFormat(english ? "en-GB" : "ro-RO", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
  }).format(new Date(`${day.slice(0, 10)}T12:00:00Z`));

/**
 * Days (YYYY-MM-DD) as the page's language writes a list of them, the year
 * once for the days that share it: "9 martie și 9 aprilie 2027", "9 March
 * and 9 April 2027", "9 decembrie 2026, 9 ianuarie și 9 februarie 2027".
 */
export function dayList(days: string[], english: boolean): string {
  const parts = days.map((d, i) => {
    const year = d.slice(0, 4);
    const lastOfYear =
      i === days.length - 1 || days[i + 1]!.slice(0, 4) !== year;
    return lastOfYear
      ? longDay(d, english ? "en" : "ro")
      : dayMonth(d, english);
  });
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} ${english ? "and" : "și"} ${parts[parts.length - 1]}`;
}

/** Up to this many later charges are named one by one; more, the first and the last. */
const DATES_NAMED = 3;

/**
 * What is paid now and when the rest is charged, in one or two sentences
 * (owner, 2 Dec 2026): "Acum plătești lunile 1–2 (1.000 lei), apoi 500 lei
 * pe 9 martie și 9 aprilie 2027, automat, în ziua de început a cursului." /
 * "You pay months 1–2 now (1,000 lei), then 500 lei on 9 March and 9 April
 * 2027, automatically, on the course's start day." Someone joining a group
 * already under way pays from month 1, the months missed included. Used by
 * /checkout and by "Finalizează plata" in Contul meu, so they say the same.
 */
export function signupPaymentText(input: {
  english: boolean;
  /** One month, in bani. */
  monthlyBani: number;
  billing: Billing;
}): string {
  const { english, monthlyBani, billing } = input;
  const fmt = (b: number) => leiAmount(b, english);
  const from = Math.max(1, billing.firstMonth || 1);
  const count = Math.max(1, billing.monthsAtSignup);
  const to = from + count - 1;
  const nowAmount = fmt(monthlyBani * count);
  const months =
    count === 1
      ? from === 1
        ? english
          ? "the first month"
          : "prima lună"
        : english
          ? `month ${from}`
          : `luna ${from}`
      : english
        ? `months ${from}–${to}`
        : `lunile ${from}–${to}`;
  const now = english
    ? `You pay ${months} now (${nowAmount})`
    : `Acum plătești ${months} (${nowAmount})`;
  const later = billing.chargeDates;
  const lang = english ? "en" : "ro";
  let sentence: string;
  if (later.length === 0)
    sentence = english
      ? `${now}. No further payments follow.`
      : `${now}. Nu urmează alte plăți.`;
  else if (later.length <= DATES_NAMED)
    sentence = english
      ? `${now}, then ${fmt(monthlyBani)} on ${dayList(later, true)}, automatically, on the course's start day.`
      : `${now}, apoi ${fmt(monthlyBani)} pe ${dayList(later, false)}, automat, în ziua de început a cursului.`;
  else
    sentence = english
      ? `${now}, then ${fmt(monthlyBani)} a month, automatically, on the course's start day: the first on ${longDay(later[0]!, lang)}, the last on ${longDay(later[later.length - 1]!, lang)}.`
      : `${now}, apoi câte ${fmt(monthlyBani)} pe lună, automat, în ziua de început a cursului: prima plată pe ${longDay(later[0]!, lang)}, ultima pe ${longDay(later[later.length - 1]!, lang)}.`;
  // One month more than the one under way: the next starts within 48 hours.
  const joined = billing.joinedMonth;
  if (count > 1 && joined !== undefined && to > joined)
    sentence += english
      ? ` Month ${to} is included because it starts in less than 48 hours.`
      : ` Luna ${to} este inclusă pentru că începe în mai puțin de 48 de ore.`;
  return sentence;
}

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
  const months = billing.monthsAtSignup + billing.chargeDates.length;
  const lead = signupPaymentText({ english, monthlyBani, billing });
  return {
    title: english
      ? `Monthly subscription · ${months} ${months === 1 ? "month" : "months"}`
      : `Abonament lunar · ${months} ${months === 1 ? "lună" : "luni"}`,
    text: english
      ? `${lead} Total ${fmt(monthlyBani * months)}. It stops automatically after the last month.`
      : `${lead} Total ${fmt(monthlyBani * months)}. Se oprește automat după ultima lună.`,
  };
}
