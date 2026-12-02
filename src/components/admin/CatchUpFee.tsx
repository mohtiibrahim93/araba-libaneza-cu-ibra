import { useEffect, useState } from "react";
import { adminErrorText, invokeAdmin } from "@/lib/adminAuth";
import { toast } from "@/hooks/use-toast";
import { CATCH_UP_FEE_LEI } from "../../../supabase/functions/_shared/prices";
import {
  CATCH_UP_FEE_LABELS,
  CATCH_UP_MANUAL_METHODS,
  catchUpStatusOf,
  isCatchUpPayment,
  type CatchUpFeeStatus,
  type CatchUpManualMethod,
} from "../../../supabase/functions/_shared/catch-up-fee";
import { MONTH_METHOD_LABELS } from "../../../supabase/functions/_shared/group-months";

/**
 * The catch-up fee on a group student's sheet (owner, 2 Dec 2026).
 *
 * A student who misses lessons WITHOUT a good reason pays 200 lei once, which
 * covers catching up all the missed material with the teacher until the
 * course ends. The owner marks it ("Recuperare 200 lei de plătit"), takes the
 * mark off, or records it paid in cash or by transfer; the student sees it in
 * "Contul meu" and may pay it there by card, which records itself.
 * Absences with a good reason ("Absențe motivate") are made up free.
 *
 * The fee has its own state (catch_up_fee_status): it never changes the
 * sign-up's payment status or its months. Every action is in the audit log.
 */
export interface CatchUpFeeRow {
  id: string;
  name: string;
  canceled_at?: string | null;
  catch_up_fee_status?: string | null;
  catch_up_fee_owed_at?: string | null;
  catch_up_fee_paid_at?: string | null;
  payment_rows?: Array<{
    kind: string;
    method: string;
    amount_lei: number | string;
    paid_at: string;
  }> | null;
}

const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString(
        "ro-RO",
        {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Europe/Bucharest",
        },
      )
    : "";

const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest" }).format(
    new Date(),
  );

/** The state line: what is owed or how it was paid. */
export function catchUpFeeSummary(row: CatchUpFeeRow): string {
  const status = catchUpStatusOf(row.catch_up_fee_status);
  if (!status) return "Fără taxă de recuperare.";
  if (status === "owed")
    return `${CATCH_UP_FEE_LABELS.owed}${row.catch_up_fee_owed_at ? ` · marcată pe ${fmtDate(row.catch_up_fee_owed_at)}` : ""}`;
  if (status === "paid") {
    const payment = [...(row.payment_rows ?? [])]
      .filter(isCatchUpPayment)
      .sort((a, b) => Date.parse(b.paid_at) - Date.parse(a.paid_at))[0];
    const how = payment
      ? (MONTH_METHOD_LABELS[
          payment.method as keyof typeof MONTH_METHOD_LABELS
        ] ?? payment.method)
      : null;
    const when = payment?.paid_at ?? row.catch_up_fee_paid_at;
    return `${CATCH_UP_FEE_LABELS.paid}${how ? ` · ${how}` : ""}${when ? ` · ${fmtDate(when)}` : ""}`;
  }
  return CATCH_UP_FEE_LABELS[status];
}

export default function CatchUpFee({
  row,
  onDone,
}: {
  row: CatchUpFeeRow;
  onDone?: (() => void) | undefined;
}) {
  // What the server last said, so the sheet changes at once.
  const [status, setStatus] = useState<CatchUpFeeStatus | null>(
    catchUpStatusOf(row.catch_up_fee_status),
  );
  useEffect(
    () => setStatus(catchUpStatusOf(row.catch_up_fee_status)),
    [row.catch_up_fee_status],
  );
  const [recording, setRecording] = useState(false);
  const [method, setMethod] = useState<CatchUpManualMethod | null>(null);
  const [paidOn, setPaidOn] = useState(todayIso());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (
    action:
      "mark_catch_up_fee" | "cancel_catch_up_fee" | "record_catch_up_payment",
    extra: Record<string, unknown> = {},
  ) => {
    setBusy(true);
    try {
      const { data, error } = await invokeAdmin<{
        success?: boolean;
        catch_up_fee_status?: string;
        error?: string;
        warning?: string;
      }>({ action, id: row.id, ...extra });
      // A refusal (409: already paid, or a card payment of it under way)
      // comes back as an error: its own message is shown, not a generic one.
      if (error)
        throw new Error(
          (await adminErrorText(error)) || data?.error || "Nu am putut salva.",
        );
      if (data?.error || data?.success !== true)
        throw new Error(data?.error || "Nu am putut salva.");
      setStatus(catchUpStatusOf(data.catch_up_fee_status));
      setRecording(false);
      setNote("");
      toast({
        title:
          action === "mark_catch_up_fee"
            ? `${row.name}: ${CATCH_UP_FEE_LABELS.owed}`
            : action === "cancel_catch_up_fee"
              ? `${row.name}: recuperarea nu mai e de plătit`
              : `${row.name}: recuperare plătită (${CATCH_UP_FEE_LEI} lei, ${MONTH_METHOD_LABELS[method!]})`,
      });
      // Saved, but a card payment the student opened could not be closed.
      if (data.warning)
        toast({ title: data.warning, variant: "destructive" });
      onDone?.();
    } catch (err) {
      toast({
        title: err instanceof Error ? err.message : "Nu am putut salva.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const chip = (active: boolean) =>
    `min-h-11 rounded-xl border px-3 ${active ? "border-primary bg-primary/10 font-semibold" : "border-border"}`;
  const shown = { ...row, catch_up_fee_status: status };
  const canMark =
    !row.canceled_at &&
    (status === null || status === "waived" || status === "refunded");

  return (
    <div
      className="space-y-2 rounded-xl border border-border p-3 text-sm"
      data-catch-up-fee
    >
      <p className="font-semibold text-foreground">Recuperare</p>
      <p
        className={
          status === "owed"
            ? "font-semibold text-red-700 dark:text-red-400"
            : "text-muted-foreground"
        }
      >
        {catchUpFeeSummary(shown)}
      </p>
      <p className="text-xs text-muted-foreground">
        Absențele motivate (bifate la „Absențe motivate”) se recuperează
        gratuit. Taxa de {CATCH_UP_FEE_LEI} lei e pentru absențele nemotivate: o
        singură plată, care acoperă recuperarea întregii materii pierdute, cu
        profesorul, până la sfârșitul cursului. Nu schimbă statusul plății și
        nici lunile.
      </p>

      {canMark && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (
              window.confirm(
                `Marchezi pentru ${row.name}: ${CATCH_UP_FEE_LABELS.owed}? O vede în Contul meu și o poate plăti cu cardul.`,
              )
            )
              void run("mark_catch_up_fee");
          }}
          className="inline-flex min-h-11 items-center rounded-xl border border-border px-4 font-semibold hover:border-brand-green/60 disabled:opacity-60"
        >
          Marchează: {CATCH_UP_FEE_LABELS.owed}
        </button>
      )}

      {status === "owed" && !recording && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMethod(null);
              setPaidOn(todayIso());
              setRecording(true);
            }}
            className="inline-flex min-h-11 items-center rounded-xl border border-border px-4 font-semibold hover:border-brand-green/60 disabled:opacity-60"
          >
            Înregistrează plata (cash / transfer)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  `Anulezi marcajul pentru ${row.name}? Nu mai are nimic de plătit pentru recuperare.`,
                )
              )
                void run("cancel_catch_up_fee");
            }}
            className="inline-flex min-h-11 items-center rounded-xl border border-border px-4 hover:border-red-500/60 disabled:opacity-60"
          >
            Anulează marcajul
          </button>
        </div>
      )}

      {status === "owed" && recording && (
        <fieldset className="space-y-3 rounded-xl border border-border p-3">
          <legend className="px-1 text-xs font-semibold text-muted-foreground">
            Recuperare plătită de {row.name} · {CATCH_UP_FEE_LEI} lei
          </legend>
          <div
            className="flex flex-wrap gap-2"
            role="radiogroup"
            aria-label="Cum a plătit"
          >
            {CATCH_UP_MANUAL_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={method === m}
                onClick={() => setMethod(m)}
                className={chip(method === m)}
              >
                {MONTH_METHOD_LABELS[m]}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            Primită pe
            <input
              type="date"
              value={paidOn}
              max={todayIso()}
              onChange={(e) => setPaidOn(e.target.value)}
              className="h-11 rounded-xl border border-input bg-background px-3"
            />
          </label>
          <label className="flex flex-col gap-1">
            Notă (opțional)
            <input
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              className="h-11 rounded-xl border border-input bg-background px-3"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!method) {
                  toast({
                    title: "Alege cash sau transfer.",
                    variant: "destructive",
                  });
                  return;
                }
                if (!paidOn || paidOn > todayIso()) {
                  toast({
                    title: "Alege data în care au ajuns banii (nu în viitor).",
                    variant: "destructive",
                  });
                  return;
                }
                void run("record_catch_up_payment", {
                  method,
                  paid_on: paidOn,
                  note: note.trim() || null,
                });
              }}
              className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-60"
            >
              {busy ? "Se salvează…" : "Salvează plata"}
            </button>
            <button
              type="button"
              onClick={() => setRecording(false)}
              className="inline-flex min-h-11 items-center rounded-xl border border-border px-4"
            >
              Renunță
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Plata cu cardul din Contul meu se trece singură. Înregistrează aici
            doar banii care au ajuns la tine.
          </p>
        </fieldset>
      )}
    </div>
  );
}
