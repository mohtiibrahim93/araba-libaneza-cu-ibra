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
}

/** What the owner must type: the name for one record, the count for several. */
export function forceDeletePhrase(previews: DeletePreview[], count: number) {
  return count === 1 ? (previews[0]?.name ?? "") : String(count);
}

export function forceDeleteConfirmed(
  typed: string,
  previews: DeletePreview[],
  count: number,
) {
  const phrase = forceDeletePhrase(previews, count).trim().toLowerCase();
  return phrase !== "" && typed.trim().toLowerCase() === phrase;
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

  const totalReceived = (previews ?? []).reduce(
    (s, p) => s + p.money_received_lei,
    0,
  );
  const anyMoney = (previews ?? []).some(
    (p) => p.blocked || p.money_received_lei > 0,
  );
  const phrase = forceDeletePhrase(previews ?? [], count);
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
                <div className="font-medium">{p.name || "(fără nume)"}</div>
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
        {anyMoney && (
          <p className="rounded-md border border-destructive bg-destructive/10 p-2 text-sm font-medium text-destructive">
            {totalReceived > 0
              ? `A plătit ${totalReceived} lei.`
              : "A plătit prin Stripe."}
            {
              " Pentru un cursant real: anonimizează sau rambursează întâi (Termeni, secțiunea 4)."
            }
          </p>
        )}
        {previews && (
          <label className="block text-sm">
            {count === 1
              ? `Scrie numele cursantului exact așa cum apare: ${phrase}`
              : `Scrie numărul înscrierilor: ${count}`}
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
