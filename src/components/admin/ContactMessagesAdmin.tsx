import { useCallback, useEffect, useState } from "react";
import { Loader2, Mail, RefreshCw, Reply, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { invokeAdmin } from "@/lib/adminAuth";
import { canResendNotify } from "../../../supabase/functions/_shared/contact-resend";

export interface ContactMessage {
  id: string;
  created_at: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  language: string;
  handled_at: string | null;
  notify_status: string | null;
  notify_error: string | null;
  confirm_status: string | null;
  confirm_error: string | null;
}

const REPLY_SUBJECT = "Re: mesajul tău către Centrul de Arabă Libaneză";

/** "29 nov. 2026, 14:05", in Bucharest time whatever the admin's own zone. */
export const formatBucharest = (iso: string) =>
  new Date(iso).toLocaleString("ro-RO", {
    timeZone: "Europe/Bucharest",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

/**
 * What the admin reads for one email's outcome. A "pending" that outlived the
 * resend delay never finished: it did not go out, so it must not read as
 * harmless.
 */
export function emailStatusLabel(
  status: string | null,
  error: string | null,
  createdAt?: string,
): { text: string; tone: "ok" | "bad" | "wait" } {
  if (status === "sent") return { text: "trimis", tone: "ok" };
  if (status === "failed")
    return { text: `eșuat${error ? `: ${error}` : ""}`, tone: "bad" };
  if (status === "suppressed")
    return { text: "adresă dezabonată, netrimis", tone: "bad" };
  if (status === "pending")
    return createdAt && canResendNotify(status, createdAt)
      ? { text: "neterminat, probabil netrimis", tone: "bad" }
      : { text: "în curs", tone: "wait" };
  return { text: "necunoscut (mesaj mai vechi)", tone: "wait" };
}

const toneClass = {
  ok: "text-brand-green",
  bad: "text-destructive",
  wait: "text-muted-foreground",
} as const;

const StatusLine = ({
  label,
  status,
  error,
  createdAt,
}: {
  label: string;
  status: string | null;
  error: string | null;
  createdAt: string;
}) => {
  const s = emailStatusLabel(status, error, createdAt);
  return (
    <p className="text-xs text-muted-foreground">
      {label}: <span className={toneClass[s.tone]}>{s.text}</span>
    </p>
  );
};

interface Props {
  /** Called with the number of unhandled messages after each load or change. */
  onUnhandledChange?: (count: number) => void;
}

/** Messages from the contact form (public.contact_messages), newest first. */
const ContactMessagesAdmin = ({ onUnhandledChange }: Props) => {
  const [rows, setRows] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<"unresolved" | "resolved" | "all">(
    "unresolved",
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "list_contact_messages",
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      setRows(data.data || []);
      onUnhandledChange?.(data.unhandled ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eroare");
    } finally {
      setLoading(false);
    }
  }, [onUnhandledChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const setHandled = async (row: ContactMessage, handled: boolean) => {
    setBusy(row.id);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "set_contact_handled",
        id: row.id,
        handled,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      const updatedRows = rows.map((r) =>
        r.id === row.id
          ? { ...r, handled_at: handled ? new Date().toISOString() : null }
          : r,
      );
      setRows(updatedRows);
      onUnhandledChange?.(updatedRows.filter((r) => !r.handled_at).length);
      await load();
    } catch (err) {
      toast({
        title: "Nu s-a putut salva",
        description: err instanceof Error ? err.message : "Eroare",
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  };

  const resend = async (row: ContactMessage) => {
    setBusy(row.id);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "resend_contact_notify",
        id: row.id,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      toast({
        title: data?.success
          ? "Emailul a fost retrimis"
          : "Emailul tot nu a putut fi trimis",
        description: data?.success ? undefined : (data?.error ?? data?.status),
        variant: data?.success ? undefined : "destructive",
      });
      await load();
    } catch (err) {
      toast({
        title: "Nu s-a putut retrimite",
        description: err instanceof Error ? err.message : "Eroare",
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  };

  const open = rows.filter((r) => !r.handled_at).length;
  const visibleRows = rows.filter(
    (r) =>
      filter === "all" ||
      (filter === "resolved" ? Boolean(r.handled_at) : !r.handled_at),
  );

  return (
    <section className="rounded-xl border border-border bg-background p-5 shadow-xs">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
            <Mail className="h-5 w-5 text-primary" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Mesaje din formularul de contact{" "}
              <span className="text-muted-foreground font-normal">
                ({open} nerezolvate din {rows.length})
              </span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Cele mai noi primele. Răspunzi din emailul tău; marchezi mesajul
              „Rezolvat” când ai răspuns.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={load}
          disabled={loading}
          aria-label="Reîncarcă"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>

      <div
        className="mb-4 flex flex-wrap gap-2"
        role="group"
        aria-label="Filtrează mesajele"
      >
        {(
          [
            { value: "unresolved", label: "Nerezolvate", count: open },
            {
              value: "resolved",
              label: "Rezolvate",
              count: rows.length - open,
            },
            { value: "all", label: "Toate", count: rows.length },
          ] as const
        ).map(({ value, label, count }) => (
          <Button
            key={value}
            size="sm"
            variant={filter === value ? "default" : "outline"}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label} ({count})
          </Button>
        ))}
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : rows.length === 0 && !loading ? (
        <p className="py-4 text-sm text-muted-foreground">
          Niciun mesaj momentan.
        </p>
      ) : visibleRows.length === 0 && !loading ? (
        <p className="py-4 text-sm text-muted-foreground">
          {filter === "resolved"
            ? "Niciun mesaj rezolvat."
            : "Niciun mesaj nerezolvat."}
        </p>
      ) : (
        <ul className="space-y-3">
          {visibleRows.map((r) => {
            const handled = Boolean(r.handled_at);
            return (
              <li
                key={r.id}
                className={`rounded-lg border border-border p-4 ${handled ? "opacity-70" : ""}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">{r.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBucharest(r.created_at)} ·{" "}
                      {r.language === "en" ? "engleză" : "română"}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${handled ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}
                  >
                    {handled ? "Rezolvat" : "Nerezolvat"}
                  </span>
                </div>
                <p className="mt-2 text-sm">
                  <a
                    href={`mailto:${r.email}`}
                    className="text-foreground hover:text-primary"
                  >
                    {r.email}
                  </a>
                  {r.phone && (
                    <>
                      {" · "}
                      <a
                        href={`tel:${r.phone}`}
                        className="text-foreground hover:text-primary"
                      >
                        {r.phone}
                      </a>
                    </>
                  )}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-foreground">
                  {r.message}
                </p>
                <div className="mt-3 space-y-0.5">
                  <StatusLine
                    label="Copia pentru școală"
                    status={r.notify_status}
                    error={r.notify_error}
                    createdAt={r.created_at}
                  />
                  <StatusLine
                    label="Confirmarea către expeditor"
                    status={r.confirm_status}
                    error={r.confirm_error}
                    createdAt={r.created_at}
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild size="sm">
                    <a
                      href={`mailto:${r.email}?subject=${encodeURIComponent(REPLY_SUBJECT)}`}
                    >
                      <Reply className="mr-1.5 h-4 w-4" /> Răspunde
                    </a>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy === r.id}
                    onClick={() => setHandled(r, !handled)}
                  >
                    {handled ? "Redeschide" : "Rezolvat"}
                  </Button>
                  {canResendNotify(r.notify_status, r.created_at) && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy === r.id}
                      onClick={() => resend(r)}
                    >
                      {busy === r.id ? (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="mr-1.5 h-4 w-4" />
                      )}
                      Retrimite emailul
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default ContactMessagesAdmin;
