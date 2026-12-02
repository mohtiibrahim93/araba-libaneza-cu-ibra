import { useCallback, useEffect, useState } from "react";
import {
  BellRing,
  Check,
  Loader2,
  MessageCircle,
  RefreshCw,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { invokeAdmin } from "@/lib/adminAuth";
import { waMeUrl } from "@/lib/whatsapp";

export interface CourseRequest {
  id: string;
  created_at: string;
  name: string;
  phone: string;
  email: string | null;
  level: string | null;
  format: string | null;
  preferred_language: string | null;
  lesson_type: string | null;
  status: string;
  notes: string | null;
}

/**
 * Unread = status 'new', "a request nobody has looked at yet"
 * (20261005130000_course_requests_accept_new.sql). Marking it seen moves it to
 * 'open'; 'grouped', 'converted' and 'closed' are past both.
 */
export const isUnread = (r: Pick<CourseRequest, "status">) =>
  r.status === "new";

/**
 * The number for the "Cereri de curs" badge: the server's count when it sends
 * one, otherwise counted from the rows — so the badge works before the
 * function that adds the count is deployed.
 */
export function unreadCount(
  rows: Pick<CourseRequest, "status">[],
  serverCount?: unknown,
): number {
  return typeof serverCount === "number"
    ? serverCount
    : rows.filter(isUnread).length;
}

const STATUS_LABEL: Record<string, string> = {
  new: "Nouă",
  open: "Văzută",
  grouped: "În grupă",
  converted: "Înscrisă",
  closed: "Închisă",
};

const NOTES_PREFIX = /^Cerere „anunță-mă”:\s*/;

/** What the request is for, as the "Pentru" column shows it. */
const requestContext = (r: Pick<CourseRequest, "notes" | "lesson_type">) =>
  (r.notes || r.lesson_type || "").replace(NOTES_PREFIX, "").trim();

/**
 * The course a request is for, in a sentence of the request's language. The
 * stored context is Romanian (it is written for this page), so the common
 * ones are named in English for an English message.
 */
export function requestedCourse(
  r: Pick<CourseRequest, "notes" | "lesson_type" | "level" | "format">,
  lang: "ro" | "en",
): string {
  const en = lang === "en";
  const ctx = requestContext(r);
  const c = ctx.toLowerCase();
  if (c.startsWith("kids") || c.includes("copii")) {
    if (c.includes("privat"))
      return en
        ? "private Arabic lessons for kids"
        : "lecțiile private de arabă pentru copii";
    return en ? "the Arabic course for kids" : "cursul de arabă pentru copii";
  }
  if (c.includes("adolescen") || c.includes("tineri"))
    return en
      ? "the teen group (ages 12–17)"
      : "grupa de adolescenți (12–17 ani)";
  const level = (r.level || ctx.match(/\b([ABC][12])\b/i)?.[1] || "")
    .toUpperCase()
    .trim();
  if (level) {
    const fmt =
      r.format === "physical"
        ? en
          ? "in-person"
          : "fizic"
        : r.format === "online"
          ? "online"
          : "";
    return en
      ? `the ${level}${fmt ? ` ${fmt}` : ""} group`
      : `grupa ${level}${fmt ? ` ${fmt}` : ""}`;
  }
  if (ctx) return en ? `"${ctx}"` : `„${ctx}”`;
  return en ? "one of our courses" : "unul dintre cursurile noastre";
}

/** A short greeting in the request's language, naming the course. */
export function courseRequestMessage(
  r: Pick<
    CourseRequest,
    "name" | "notes" | "lesson_type" | "level" | "format" | "preferred_language"
  >,
): string {
  const lang = r.preferred_language === "en" ? "en" : "ro";
  const first = (r.name || "").trim().split(/\s+/)[0] ?? "";
  const course = requestedCourse(r, lang);
  return lang === "en"
    ? `Hi${first ? ` ${first}` : ""}! We're writing from the Lebanese Arabic Center with Ibra about your request for ${course}.`
    : `Bună${first ? `, ${first}` : ""}! Îți scriem de la Centrul de Arabă Libaneză cu Ibra, în legătură cu cererea ta pentru ${course}.`;
}

/** wa.me link with the greeting pre-filled; null when the row has no phone. */
export function courseRequestWhatsAppUrl(
  r: Parameters<typeof courseRequestMessage>[0] & Pick<CourseRequest, "phone">,
): string | null {
  if (!r.phone?.trim()) return null;
  return waMeUrl(r.phone, courseRequestMessage(r));
}

interface Props {
  /** Called with the number of unread requests after each load or change. */
  onUnreadChange?: (count: number) => void;
}

/** "Anunță-mă când pornește grupa" requests (public.course_requests). */
const CourseRequestsAdmin = ({ onUnreadChange }: Props) => {
  const [rows, setRows] = useState<CourseRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "list_course_requests",
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      const list: CourseRequest[] = data.data || [];
      setRows(list);
      onUnreadChange?.(unreadCount(list, data.unread));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eroare");
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const setSeen = async (row: CourseRequest, seen: boolean) => {
    setBusy(row.id);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "set_course_request_seen",
        id: row.id,
        seen,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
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

  const unread = rows.filter(isUnread).length;

  return (
    <section className="rounded-xl border border-border bg-background p-5 shadow-xs">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
            <BellRing className="h-5 w-5 text-primary" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Cereri „anunță-mă”{" "}
              <span className="text-muted-foreground font-normal">
                ({rows.length}
                {unread ? `, ${unread} noi` : ""})
              </span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Persoane care așteaptă să pornească o grupă (copii, tineri,
              niveluri viitoare, grupe pline).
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

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : rows.length === 0 && !loading ? (
        <p className="text-sm text-muted-foreground py-4">
          Nicio cerere momentan.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Data</th>
                <th className="py-2 px-3 font-medium">Nume</th>
                <th className="py-2 px-3 font-medium">Contact</th>
                <th className="py-2 px-3 font-medium">Format</th>
                <th className="py-2 px-3 font-medium">Pentru</th>
                <th className="py-2 pl-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const wa = courseRequestWhatsAppUrl(r);
                const isNew = isUnread(r);
                return (
                  <tr
                    key={r.id}
                    className={`border-b border-border/60 align-top ${
                      isNew ? "bg-primary/5" : ""
                    }`}
                  >
                    <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString("ro-RO", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-foreground">
                      {r.name}
                    </td>
                    <td className="py-2.5 px-3">
                      <a
                        href={`tel:${r.phone}`}
                        className="block text-foreground hover:text-primary"
                      >
                        {r.phone}
                      </a>
                      {wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-[#128C7E] hover:underline"
                          title="Mesaj pe WhatsApp, cu salutul completat"
                        >
                          <MessageCircle
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          WhatsApp
                        </a>
                      )}
                      {r.email && (
                        <a
                          href={`mailto:${r.email}`}
                          className="block text-xs text-muted-foreground hover:text-primary"
                        >
                          {r.email}
                        </a>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground">
                      {r.format || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground max-w-[240px]">
                      {requestContext(r) || "—"}
                    </td>
                    <td className="py-2.5 pl-3 whitespace-nowrap">
                      <span
                        className={`block text-xs font-semibold ${
                          isNew ? "text-primary" : "text-muted-foreground"
                        }`}
                      >
                        {STATUS_LABEL[r.status] ?? r.status}
                      </span>
                      {(r.status === "new" || r.status === "open") && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="mt-1 h-7 px-2 text-xs"
                          disabled={busy === r.id}
                          onClick={() => void setSeen(r, isNew)}
                        >
                          {busy === r.id ? (
                            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                          ) : isNew ? (
                            <Check className="mr-1 h-3.5 w-3.5" />
                          ) : (
                            <Undo2 className="mr-1 h-3.5 w-3.5" />
                          )}
                          {isNew ? "Marchează văzută" : "Marchează nouă"}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default CourseRequestsAdmin;
