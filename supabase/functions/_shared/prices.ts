// Course pricing — the single source of truth for what Stripe charges AND for
// what the site displays: src/lib/pricing.ts and the MCP get_pricing tool
// import their values from here. Amounts are returned in bani (RON x100) as Stripe
// expects. Dependency-free on purpose so it can be unit-tested outside Deno.

export type GroupLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

/** Group course — monthly fee per CEFR level, online, in whole RON. */
export const GROUP_MONTHLY_ONLINE: Record<GroupLevel, number> = {
  A1: 500,
  A2: 600,
  B1: 700,
  B2: 800,
  C1: 900,
  C2: 1000,
};

/**
 * Number of monthly charges for a group course, per CEFR level.
 *
 * A group "month" is 8 lessons (classes run 2×/week × ~4 weeks), so the number
 * of monthly subscription charges is ceil(total_lessons / 8). Lesson totals come
 * from the curriculum (src/data/curriculum.ts): A1 32, A2 56 (7 × 8), B1–C2 72 each (9 × 8).
 * The final month may hold fewer than 8 lessons but is billed as a normal month.
 * src/lib/pricing.ts displays it as GROUP_COURSE_MONTHS.
 */
export const GROUP_MONTHS: Record<GroupLevel, number> = {
  A1: 4,
  A2: 7,
  B1: 9,
  B2: 9,
  C1: 9,
  C2: 9,
};

/** Private 1:1 lesson, flat for all levels, in whole RON (online). */
export const PRIVATE_LESSON = 150;

/**
 * Charged to the card saved for a free trial when the owner marks it a no-show
 * or a late cancellation (< 24 h): the price of a private lesson, 150 lei, in
 * bani. Owner's decision, 27 October 2026; stated on the trial page and in the
 * Terms, section 4.
 */
export const TRIAL_NO_SHOW_FEE_BANI = PRIVATE_LESSON * 100;

/**
 * The catch-up fee (owner, 2 Dec 2026): a student already in a group who
 * misses lessons without a good reason pays it once, and it covers catching
 * up all the missed material with the teacher, unlimited hours, until the
 * course ends. Absences with a good reason ("absență motivată") are made up
 * free. Whole RON, whatever the group's level, format or own price. Not a
 * payment_status value: see _shared/catch-up-fee.ts.
 */
export const CATCH_UP_FEE_LEI = 200;

/** The catch-up fee in bani, as Stripe charges it. */
export const CATCH_UP_FEE_BANI = CATCH_UP_FEE_LEI * 100;

/**
 * Private-lesson volume discount. One tier only: -15% from 20 lessons.
 *
 * src/lib/pricing.ts re-exports it for what the site DISPLAYS, so the site can
 * never quote a discount the checkout does not apply. (There used to be a -10% tier
 * at 10 and -20% at 20; the owner replaced both with this one.)
 * Ordered highest-first so `find` returns the best applicable tier.
 */
export const PRIVATE_DISCOUNT_TIERS: ReadonlyArray<{
  from: number;
  rate: number;
}> = [{ from: 20, rate: 0.15 }];

/**
 * Discount for paying a whole group course upfront (adult or kids, online or
 * in person). The only group discount there is. src/lib/pricing.ts
 * re-exports it.
 */
export const GROUP_FULL_COURSE_DISCOUNT = 0.15;

/** Discount fraction for a lesson count: 0 below 20, .15 from 20. */
export function privateDiscountFor(quantity: number): number {
  return (
    PRIVATE_DISCOUNT_TIERS.find((tier) => quantity >= tier.from)?.rate ?? 0
  );
}

/** In-center classes cost +40%, rounded to the nearest 10 RON. */
export const PHYSICAL_MULTIPLIER = 1.4;

/**
 * In-center price in whole RON for an online price. The default value is
 * never used: it keeps the parameter typed once a bundler strips the
 * annotations (the MCP function is bundled from src/lib/mcp).
 */
export const physicalPrice = (online = 0): number =>
  Math.round((online * PHYSICAL_MULTIPLIER) / 10) * 10;

/**
 * Monthly unit amount in bani for a group registration.
 *
 * Level and format must come from the registration ROW (persisted at
 * submission time), never from the request body — a client-supplied value
 * would let the charged amount be manipulated. Unknown/missing values fall
 * back to the cheapest option (A1, online) so a data gap can never
 * overcharge a student.
 *
 * `ownPriceRon` is the price set on the group itself (group_cohorts.price_lei,
 * whole RON a month), read from the group the registration row points at —
 * never from the request. A group that has one is charged it whatever the
 * table says: the two in-person groups that started in September 2026 run at
 * 500 (A1) and 600 (A2) lei a month while the table says 700 and 840 (owner,
 * 11 Nov 2026). Read it with groupOwnPrice (registration-plan.ts), which
 * refuses to continue if the group cannot be read, so a failed lookup can
 * never fall back to a higher table price.
 */
export function groupMonthlyUnitAmount(
  level: string | null | undefined,
  format: string | null | undefined,
  ownPriceRon?: number | string | null,
): number {
  const own =
    ownPriceRon == null || ownPriceRon === "" ? NaN : Number(ownPriceRon);
  if (Number.isFinite(own) && own > 0) return Math.round(own * 100);
  const lvl = (level ?? "").toUpperCase() as GroupLevel;
  const monthlyRon = GROUP_MONTHLY_ONLINE[lvl] ?? GROUP_MONTHLY_ONLINE.A1;
  const withFormat =
    format === "fizic" ? physicalPrice(monthlyRon) : monthlyRon;
  return withFormat * 100;
}

/**
 * Private lesson unit amount in bani.
 *
 * In-center lessons carry the same +40% as group classes (150 -> 210). The
 * format must come from the registration ROW, never the request body; an
 * unknown value falls back to online, the cheaper of the two, so a data gap
 * can never overcharge.
 */
export function privateLessonUnitAmount(format?: string | null): number {
  const ron =
    format === "fizic"
      ? physicalPrice(PRIVATE_LESSON)
      : PRIVATE_LESSON;
  return ron * 100;
}

/**
 * Full-course amount in bani for a group registration that pays upfront in one
 * charge instead of the monthly subscription: the whole course (monthly ×
 * course-months) less GROUP_FULL_COURSE_DISCOUNT. Level+format come from the row;
 * `ownPriceRon` is the group's own monthly price, as in groupMonthlyUnitAmount.
 */
export function groupFullCourseUnitAmount(
  level: string | null | undefined,
  format: string | null | undefined,
  ownPriceRon?: number | string | null,
): number {
  const monthly = groupMonthlyUnitAmount(level, format, ownPriceRon);
  return Math.round(
    monthly * groupMonthsFor(level) * (1 - GROUP_FULL_COURSE_DISCOUNT),
  );
}

/**
 * How many monthly charges a group subscription bills before it auto-stops.
 *
 * Keyed by the level persisted on the registration row. Unknown/missing level
 * falls back to the shortest course (A1) so a data gap can never bill a student
 * for more months than the cheapest course would.
 */
export function groupMonthsFor(level: string | null | undefined): number {
  const lvl = (level ?? "").toUpperCase() as GroupLevel;
  return GROUP_MONTHS[lvl] ?? GROUP_MONTHS.A1;
}

// ---------------------------------------------------------------------------
// Kids group course pricing
//
// Kids in this app = group course, 3 months, 500 LEI / month online and the
// usual +40% in person. The group is not open yet; this is the shape it takes
// when it is.
// No CEFR level, no online/fizic split, no volume discount. Mirrors the price
// card displayed on the site (500 / month online, 1.500 total, 1.275 LEI with
// the -15% upfront discount).
// ---------------------------------------------------------------------------

/** Kids group course — monthly fee per child, whole RON. */
export const KIDS_GROUP_MONTHLY = 500;

/** Total number of monthly charges for the kids group course. */
export const KIDS_GROUP_MONTHS = 3;

/**
 * Kids group monthly unit amount, in bani.
 *
 * Takes the same +40% in person as every other course. Format comes from the
 * registration row; an unknown value falls back to online, the cheaper of the
 * two, so a data gap can never overcharge.
 */
export function kidsGroupMonthlyUnitAmount(format?: string | null): number {
  const ron =
    format === "fizic"
      ? physicalPrice(KIDS_GROUP_MONTHLY)
      : KIDS_GROUP_MONTHLY;
  return ron * 100;
}

/**
 * Kids group full-course amount in bani for the pay-in-full path: the whole
 * course (monthly × months) less GROUP_FULL_COURSE_DISCOUNT.
 */
export function kidsGroupFullCourseUnitAmount(format?: string | null): number {
  return Math.round(
    kidsGroupMonthlyUnitAmount(format) *
      KIDS_GROUP_MONTHS *
      (1 - GROUP_FULL_COURSE_DISCOUNT),
  );
}

/** Share of one month held as a refundable deposit to reserve a kids seat. */
export const KIDS_DEPOSIT_SHARE = 0.25;

/**
 * Refundable kids-seat deposit, in bani. Derived rather than written down: it
 * was hard-coded as 12500 in create-checkout while the copy said "25%", so
 * raising the monthly fee would have quietly turned 25% into something else.
 */
export function kidsDepositUnitAmount(format?: string | null): number {
  return Math.round(kidsGroupMonthlyUnitAmount(format) * KIDS_DEPOSIT_SHARE);
}
