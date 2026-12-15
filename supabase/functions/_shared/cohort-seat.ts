/**
 * Whether a registration holds a place in its group: the TypeScript side of
 * the SQL seat count public.cohort_seats_taken
 * (supabase/migrations/20261129140000_free_seat_on_withdrawal.sql), used by
 * the admin's "move to group" and "add student by hand" checks and by the
 * "Minim atins" email.
 *
 * Same as the SQL for one person: not withdrawn (canceled_at), not fully
 * refunded, and paid / free or "qualified" / "converted". Two parts of the
 * SQL count are about the group, not the person, and are not here: a live
 * seat_hold_until (an unpaid checkout still in progress) and an open
 * withdrawal or cancellation request (cancellation_requests). The count
 * itself stays in SQL.
 *
 * Pure: no Deno or browser imports.
 */
export function holdsSeat(r: {
  lead_status?: string | null;
  payment_status?: string | null;
  canceled_at?: string | null;
}): boolean {
  if (r.canceled_at) return false;
  if (r.payment_status === "refunded") return false;
  return (
    r.payment_status === "paid" ||
    r.payment_status === "free" ||
    r.lead_status === "qualified" ||
    r.lead_status === "converted"
  );
}
