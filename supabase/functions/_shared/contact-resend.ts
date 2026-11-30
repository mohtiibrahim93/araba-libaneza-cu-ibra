/**
 * When may the admin send the school's copy of a contact message again?
 *
 * Whenever it is not known to have gone out: "failed" at once; "pending"
 * (the send never finished) or no status at all (a message older than the
 * status columns) once it is more than five minutes old, so a send still in
 * progress is not doubled. "sent" and "suppressed" (the address opted out)
 * never. The admin "Mesaje" page and the resend action share this rule.
 *
 * Pure: no Deno or browser imports, like credit.ts.
 */
export const RESEND_AFTER_MS = 5 * 60 * 1000;

export function canResendNotify(
  status: string | null | undefined,
  createdAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (status === "sent" || status === "suppressed") return false;
  if (status === "failed") return true;
  const created = Date.parse(createdAt ?? "");
  // No readable date: an old row, nothing can still be in progress.
  if (!Number.isFinite(created)) return true;
  return now.getTime() - created > RESEND_AFTER_MS;
}
