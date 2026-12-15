// The (deliberately loose) email shape every edge function accepts:
// something@something.tld, no spaces. Mailbox proof comes from Auth, not here.
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmailShape(value: unknown): value is string {
  return typeof value === "string" && EMAIL_RE.test(value);
}
