import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { invokeAdmin } from "@/lib/adminAuth";
import type { BlockReason } from "../../../supabase/functions/_shared/money-received";

export interface DeletePreview {
  id: string;
  name: string;
  blocked: boolean;
  money_received_lei: number;
  paid_by_stripe_without_rows: boolean;
  payments: number;
  bookings: number;
  upcoming_bookings: number;
  cancellation_requests: number;
  lesson_excusals: number;
  credits: number;
  credits_lei: number;
  credits_unspent_lei: number;
  /** Why a normal delete refuses it (absent from an older server). */
  block_reasons?: BlockReason[];
}

/** The first 8 characters of the id: what identifies a record with no name. */
export const shortId = (p: DeletePreview | undefined) =>
  (p?.id ?? "").slice(0, 8);

/**
 * What the owner must type: the name for one record (its short id when it has
 * no name, or it could never be confirmed), the count for several.
 */
export function forceDeletePhrase(previews: DeletePreview[], count: number) {
  if (count !== 1) return String(count);
  return previews[0]?.name?.trim() || shortId(previews[0]);
}

export function forceDeleteConfirmed(
  typed: string,
  previews: DeletePreview[],
  count: number,
) {
  const phrase = forceDeletePhrase(previews, count).trim().toLowerCase();
  return phrase !== "" && typed.trim().toLowerCase() === phrase;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The red warning, one sentence per actual reason: money received, a Stripe
 * payment with no amount on record, a refund, a paid no-show fee or catch-up
 * fee, a live subscription (deleting does not cancel it in Stripe), unspent
 * credit.
 */
export function forceDeleteWarnings(previews: DeletePreview[]): string[] {
  const one = previews.length <= 1;
  const some = (r: BlockReason) =>
    previews.some((p) => p.block_reasons?.includes(r));
  const received = round2(
    previews.reduce((s, p) => s + (Number(p.money_received_lei) || 0), 0),
  );
  const unspent = round2(
    previews.reduce((s, p) => s + (Number(p.credits_unspent_lei) || 0), 0),
  );
  const out: string[] = [];
  if (received > 0)
    out.push(
      one ? `A plătit ${received} lei.` : `Au plătit în total ${received} lei.`,
    );
  if (previews.some((p) => p.paid_by_stripe_without_rows))
    out.push(
      one
        ? "A plătit prin Stripe (suma nu e în evidență)."
        : "Cel puțin una a plătit prin Stripe (suma nu e în evidență).",
    );
  if (some("refund"))
    out.push(
      one
        ? "Are o rambursare înregistrată."
        : "Cel puțin una are o rambursare înregistrată.",
    );
  if (some("no_show_fee"))
    out.push(
      one
        ? "A plătit taxa de neprezentare."
        : "Cel puțin una a plătit taxa de neprezentare.",
    );
  if (some("catch_up_fee"))
    out.push(
      one
        ? "A plătit taxa de recuperare."
        : "Cel puțin una a plătit taxa de recuperare.",
    );
  if (some("subscription"))
    out.push(
      one
        ? "Are un abonament Stripe în curs: ștergerea nu îl anulează."
        : "Cel puțin una are un abonament Stripe în curs: ștergerea nu îl anulează.",
    );
  // Blocked for a reason this screen cannot name (an older server).
  if (out.length === 0 && previews.some((p) => p.blocked))
    out.push(
      one
        ? "Are plăți, o rambursare sau un abonament care oprește ștergerea obișnuită."
        : "Cel puțin una are plăți, o rambursare sau un abonament care oprește ștergerea obișnuită.",
    );
  if (unspent > 0)
    out.push(
      one
        ? `Are credit nefolosit: ${unspent} lei.`
        : `Au credit nefolosit: ${unspent} lei în total.`,
    );
  return out;
}

interface Props {
  count: number;
  ids: string[];
  disabled?: boolean;
  deleting?: boolean;
  onConfirm: () => void;
}

const ForceDeleteDialog = ({
  count,
  ids,
  disabled,
  deleting,
  onConfirm,
}: Props) => {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [previews, setPreviews] = useState<DeletePreview[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) {
      setTyped("");
      setPreviews(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    void invokeAdmin<{ data?: DeletePreview[]; error?: string }>({
      action: "preview_delete",
      ids,
    })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || data?.error || !data?.data) setFailed(true);
        else setPreviews(data.data);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const warnings = forceDeleteWarnings(previews ?? []);
  const phrase = forceDeletePhrase(previews ?? [], count);
  const nameless = count === 1 && !!previews && !previews[0]?.name?.trim();
  const ok = !!previews && forceDeleteConfirmed(typed, previews, count);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
          <Trash2 className="w-4 h-4" />
          Șterge forțat
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Ștergere forțată</AlertDialogTitle>
          <AlertDialogDescription>
            Se șterg definitiv {count} înscrier{count === 1 ? "e" : "i"} și tot
            ce depinde de ele, chiar dacă au plăți. Acțiunea nu poate fi
            anulată.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failed && (
          <p className="text-sm text-destructive">
            Nu am putut citi ce se pierde. Închide și încearcă din nou.
          </p>
        )}
        {!previews && !failed && (
          <p className="text-sm text-muted-foreground">Se încarcă…</p>
        )}
        {previews && (
          <ul className="max-h-60 space-y-2 overflow-y-auto text-sm">
            {previews.map((p) => (
              <li key={p.id} className="rounded-md border p-2">
                <div className="font-medium">
                  {p.name?.trim() || `(fără nume, ID ${shortId(p)})`}
                </div>
                <div className="text-muted-foreground">
                  Plăți: {p.payments}
                  {p.money_received_lei > 0
                    ? ` (${p.money_received_lei} lei)`
                    : p.paid_by_stripe_without_rows
                      ? " (plătit prin Stripe, suma nu e în evidență)"
                      : ""}
                  {" · "}Programări: {p.bookings} ({p.upcoming_bookings}{" "}
                  viitoare){" · "}Cereri de retragere/anulare:{" "}
                  {p.cancellation_requests}
                  {" · "}Absențe motivate: {p.lesson_excusals}
                  {" · "}Credit: {p.credits} ({p.credits_unspent_lei} lei
                  nefolosiți)
                </div>
              </li>
            ))}
          </ul>
        )}
        {warnings.length > 0 && (
          <p className="rounded-md border border-destructive bg-destructive/10 p-2 text-sm font-medium text-destructive">
            {warnings.join(" ")}
            {
              " Pentru un cursant real: anonimizează sau rambursează întâi (Termeni, secțiunea 4)."
            }
          </p>
        )}
        {previews && (
          <label className="block text-sm">
            {count !== 1
              ? `Scrie numărul înscrierilor: ${count}`
              : nameless
                ? `Înscrierea nu are nume; scrie primele 8 caractere ale ID-ului: ${phrase}`
                : `Scrie numele cursantului exact așa cum apare: ${phrase}`}
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={count === 1 ? phrase : String(count)}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </label>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Anulează</AlertDialogCancel>
          <AlertDialogAction disabled={!ok} onClick={onConfirm}>
            Șterge forțat
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default ForceDeleteDialog;
