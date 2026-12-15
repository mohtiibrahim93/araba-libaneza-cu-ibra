// Per-charge refund ledger (audit 14 Dec 2026, A8). Dependency-free so it is
// unit-tested outside Deno. A charge's amount_refunded only grows, so the
// larger of the stored and the new value is kept: redelivered or out-of-order
// charge.refunded events cannot lower it, and a second charge adds to the
// total instead of replacing it.

export type RefundLedger = Record<string, number>;

export function mergeChargeRefund(
  ledger: unknown,
  chargeId: string,
  amountRefunded: number,
): { ledger: RefundLedger; total: number } {
  const next: RefundLedger = {};
  if (ledger && typeof ledger === "object" && !Array.isArray(ledger))
    for (const [k, v] of Object.entries(ledger as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) next[k] = n;
    }
  const amount = Number.isFinite(amountRefunded)
    ? Math.max(0, amountRefunded)
    : 0;
  next[chargeId] = Math.max(next[chargeId] ?? 0, amount);
  const total = Object.values(next).reduce((s, n) => s + n, 0);
  return { ledger: next, total };
}
