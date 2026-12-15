/**
 * Which of the three Înscrieri tabs a registration belongs to (Lead-uri /
 * Cursanți / Închise), and which leads the owner has given up on. One rule for
 * the admin list (src/components/admin/types.ts re-exports it) and for the
 * admin-registrations function (Acasă's "owes money" list, the group cards'
 * paid/unpaid counts), so a person is never a student on one screen and
 * closed on another.
 *
 *   students  became a paying student: "Convertit" (set on payment) or money
 *             that arrived (paid, past_due, free) -- and has not left:
 *             a withdrawn student ("Retras", canceled_at) or a fully
 *             refunded one (payment_status "refunded") is no longer one.
 *   closed    the owner gave up on the lead: "Nu mai răspunde", "Nepotrivit",
 *             spam; and a student who withdrew or was refunded.
 *   leads     everyone else ("incomplete" forms included; the list hides
 *             those unless the "Incomplet" status is chosen).
 *
 * A partial refund (refunded_at set, payment_status still "paid") keeps the
 * student: they keep their lessons.
 *
 * Pure: no Deno or browser imports.
 */
export type LeadSegment = "leads" | "students" | "closed";

/** Leads the owner has given up on: not chased for money, not "open". */
export const CLOSED_LEAD_STATUSES: readonly string[] = [
  "no_response",
  "not_suitable",
  "spam",
];

export function isClosedLeadStatus(status: string | null | undefined): boolean {
  return CLOSED_LEAD_STATUSES.includes(status ?? "");
}

interface SegmentRow {
  lead_status?: string | null;
  payment_status?: string | null;
  canceled_at?: string | null;
}

/** Withdrew from the group ("Retras") or was fully refunded. */
export function hasLeft(r: SegmentRow): boolean {
  return !!r.canceled_at || r.payment_status === "refunded";
}

export function isStudent(r: SegmentRow): boolean {
  if (hasLeft(r)) return false;
  return (
    r.lead_status === "converted" ||
    r.payment_status === "paid" ||
    r.payment_status === "past_due" ||
    r.payment_status === "free"
  );
}

export function leadSegment(r: SegmentRow): LeadSegment {
  if (isStudent(r)) return "students";
  if (hasLeft(r) || isClosedLeadStatus(r.lead_status)) return "closed";
  return "leads";
}
