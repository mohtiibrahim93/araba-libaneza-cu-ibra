/** How long a started, unpaid group payment holds its seat (owner, 2 Nov 2026). */
export const GROUP_HOLD_MINUTES = 120;

/**
 * A sign-up with a withdrawal or a cancellation sent from "Contul meu"
 * (cancellation_requests; a move request is not one) cannot be paid any
 * more (owner, 30 Nov 2026): its seat is already free (cohort_seats_taken
 * leaves it out), so a payment would take a seat the group may not have.
 * Shown as it is on /checkout, both languages, like the other refusals.
 */
export const WITHDRAWN_PAYMENT_ERROR =
  "Ai cerut retragerea din acest curs. Dacă vrei să revii, scrie-ne. / You asked to withdraw from this course. If you'd like to come back, write to us.";

const CHECK_FAILED_ERROR =
  "Nu am putut verifica înscrierea. Încearcă din nou peste un minut. / We could not check your registration. Please try again in a minute.";

/**
 * The refusal for a sign-up the student has withdrawn from or cancelled
 * (open or handled), or null. A failed read refuses rather than lets a
 * payment through. Used by every path that takes money for a sign-up.
 */
export async function withdrawnPaymentError(
  db: any,
  registrationId: string,
): Promise<string | null> {
  const { data: left, error: leftError } = await db
    .from("cancellation_requests")
    .select("id")
    .eq("registration_id", registrationId)
    .in("kind", ["withdrawal", "cancellation"])
    .limit(1);
  if (leftError) return CHECK_FAILED_ERROR;
  return (left ?? []).length > 0 ? WITHDRAWN_PAYMENT_ERROR : null;
}

/**
 * Validate the stored group, never a client-supplied replacement; and refuse
 * any sign-up the student has withdrawn from (WITHDRAWN_PAYMENT_ERROR).
 */
export async function groupEnrolmentError(
  db: any,
  reg: {
    id?: string | null;
    form_type?: string | null;
    cohort_id?: string | null;
    level?: string | null;
    format?: string | null;
    lead_status?: string | null;
  },
): Promise<string | null> {
  // Withdrawn or cancelled, open or handled by the owner: no payment. Read
  // before any seat hold; a failed read refuses rather than lets it through.
  if (reg.id) {
    const withdrawn = await withdrawnPaymentError(db, reg.id);
    if (withdrawn) return withdrawn;
  }
  if (reg.form_type !== "group") return null;
  if (!reg.cohort_id) return "Select a group before continuing";
  const { data: cohort, error } = await db
    .from("group_cohorts")
    .select("id,form_type,level,format,status,is_active,max_seats")
    .eq("id", reg.cohort_id)
    .maybeSingle();
  if (error || !cohort || cohort.is_active !== true)
    return "The selected group is unavailable";
  if (
    cohort.form_type !== "group" ||
    cohort.level !== reg.level ||
    (cohort.format && cohort.format !== reg.format)
  )
    return "The selected group does not match the course";
  if (
    !["forming", "minimum_reached", "confirmed", "in_progress"].includes(
      cohort.status,
    )
  )
    return "The selected group is not open for registration";
  // A seat is taken once the student is accepted or has paid. Someone already
  // holding one keeps it; anyone else gets a hold on a free seat while they
  // pay (GROUP_HOLD_MINUTES, owner 2 Nov 2026: 2 hours; reopening the page
  // keeps the same deadline). hold_group_seat locks the group, so two
  // last-seat payments are decided one after the other; a full group is told so.
  if (reg.lead_status === "qualified" || reg.lead_status === "converted")
    return null;
  if (!reg.id) return "The selected group is unavailable";
  const { data: held, error: holdError } = await db.rpc("hold_group_seat", {
    p_registration: reg.id,
    p_minutes: GROUP_HOLD_MINUTES,
  });
  if (holdError) return "The selected group is unavailable";
  if (held !== true) return "The selected group is full";
  return null;
}
