import { Suspense, useEffect, useState } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { Link } from "@/components/LocalizedLink";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  MessageCircle,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { WHATSAPP_CONTACT_URL } from "@/lib/social";
import { toast } from "sonner";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { buildIcs, downloadIcs } from "@/lib/ics";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * The scheduler only for a reschedule (QA, 28 Nov 2026: this page took about
 * 6 s to open). It brings Stripe, the phone field and the whole booking flow
 * with it, and most visits only read the booking or cancel it; it now loads
 * when the "Reprogramează" dialog opens.
 */
const NativeScheduler = lazyWithRetry(
  () => import("@/components/NativeScheduler"),
);

const TZ = "Europe/Bucharest";
function fmt(iso: string, lang: "ro" | "en") {
  return new Intl.DateTimeFormat(lang === "ro" ? "ro-RO" : "en-GB", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

interface BookingInfo {
  id: string;
  event_type_slug: "trial" | "paid";
  event_type_name_ro: string;
  event_type_name_en: string;
  duration_min: number;
  start_at: string;
  end_at: string;
  status: "confirmed" | "cancelled" | "rescheduled" | "completed";
  format: "online" | "physical";
  meet_link: string | null;
  student_name: string;
  student_email: string;
  language?: "ro" | "en";
  /** False once the lesson is inside the 24-hour window, computed server-side. */
  changes_allowed?: boolean;
  /** True once the lesson has ended and is not yet marked done. */
  can_confirm_done?: boolean;
  /** The owner counted it as lost (no-show or late cancellation). */
  counted_as_lost?: boolean;
  /** The student may ask the owner to reconsider (once, within 2 weeks). */
  can_appeal?: boolean;
  appeal?: {
    at: string;
    decided_at: string | null;
    decision: "excused" | "lost" | null;
  } | null;
}

const BookingManageInner = () => {
  const { token } = useParams({ strict: false });
  const { lang, t, setLang } = useI18n();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState<BookingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [pendingSlot, setPendingSlot] = useState<string | null>(null);
  // "Are you sure?" before cancelling, in the page itself (a browser
  // confirm() box can be skipped or answered by the browser).
  const [cancelAsk, setCancelAsk] = useState(false);

  const baseUrl = `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/booking-manage/${token}`;

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch(baseUrl, {
        headers: { apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "not found");
      setBooking(json.booking);
    } catch (e) {
      setError(e instanceof Error ? e.message : "failed");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (token) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // This page is only ever reached from a booking email, so the language of
  // that email is the language to read it in — including the scheduler inside
  // the reschedule dialog, which reads the site language rather than a prop.
  useEffect(() => {
    if (booking?.language && booking.language !== lang)
      setLang(booking.language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking?.language]);

  // Free changes stop 24 hours before the lesson. The server decides (same
  // rule, one clock) and the fallback only applies to an older response that
  // does not carry the field.
  const tooLate =
    booking?.changes_allowed !== undefined
      ? !booking.changes_allowed
      : !!booking &&
        Date.parse(booking.start_at) - Date.now() < 24 * 60 * 60 * 1000;

  // After the lesson: the student confirms it took place (the after-lesson
  // email links here with ?done=1). Otherwise it is marked done after 48h.
  const [justConfirmed, setJustConfirmed] = useState(false);
  const handleConfirmDone = async () => {
    setBusy(true);
    try {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: {
          apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "confirm_done" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error ?? "failed");
      setJustConfirmed(true);
      await load();
    } catch {
      toast.error(
        lang === "en"
          ? "Could not confirm. Please try again."
          : "Nu am putut confirma. Te rog încearcă din nou.",
      );
    } finally {
      setBusy(false);
    }
  };

  // A lesson counted as lost can be contested once; the owner answers by
  // email within 24 hours (owner's rule, 26 October 2026).
  const [appealText, setAppealText] = useState("");
  const handleAppeal = async () => {
    if (appealText.trim().length < 5) return;
    setBusy(true);
    try {
      const res = await fetch(baseUrl, {
        method: "POST",
        headers: {
          apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "appeal", text: appealText.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error ?? "failed");
      setAppealText("");
      await load();
    } catch {
      toast.error(
        lang === "en"
          ? "Could not send. Please try again or write on WhatsApp."
          : "Nu am putut trimite. Încearcă din nou sau scrie pe WhatsApp.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      const res = await fetch(baseUrl, {
        method: "DELETE",
        headers: { apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] },
      });
      const json = await res.json();
      if (!res.ok) {
        // The cutoff can pass while this page is open.
        if (json?.code === "too_late") {
          toast.error(t.manageTooLateToast);
          load();
          return;
        }
        throw new Error(t.manageGenericError);
      }
      toast.success(t.manageCancelledToast);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.manageGenericError);
    } finally {
      setBusy(false);
      setCancelAsk(false);
    }
  };

  const handleReschedule = async (startAt: string) => {
    setBusy(true);
    try {
      const res = await fetch(baseUrl, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
        },
        body: JSON.stringify({ start_at: startAt }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json?.code === "conflict") {
          toast.error(t.manageSlotTaken);
          setPendingSlot(null);
          return;
        }
        if (json?.code === "invalid_slot") {
          toast.error(t.manageSlotNotBookable);
          setPendingSlot(null);
          return;
        }
        if (json?.code === "too_late") {
          toast.error(t.manageTooLateToast);
          setPendingSlot(null);
          setRescheduleOpen(false);
          load();
          return;
        }
        throw new Error(t.manageGenericError);
      }
      toast.success(t.manageRescheduledToast);
      setPendingSlot(null);
      setRescheduleOpen(false);
      navigate({
        to: "/booking/manage/$token",
        params: { token: json.manage_token },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.manageGenericError);
    } finally {
      setBusy(false);
    }
  };

  const handleIcs = () => {
    if (!booking) return;
    const manageUrl = `${window.location.origin}/booking/manage/${token}`;
    const ics = buildIcs({
      uid: `${booking.id}@centruldearabalibaneza.com`,
      title: `${t.icsTitlePrefix} — ${lang === "ro" ? booking.event_type_name_ro : booking.event_type_name_en}`,
      description: booking.meet_link
        ? `${t.icsZoomLabel}: ${booking.meet_link}\n${t.icsManageLabel}: ${manageUrl}`
        : `${t.icsManageLabel}: ${manageUrl}`,
      location:
        booking.meet_link ??
        "Raduga Creative Center, Strada Icoanei 80, București",
      startISO: booking.start_at,
      endISO: booking.end_at,
      url: manageUrl,
      organizerEmail: "marhaba@centruldearabalibaneza.com",
      organizerName: "Ibra — Centrul de Arabă Libaneză",
      attendeeEmail: booking.student_email,
      attendeeName: booking.student_name,
    });
    downloadIcs(`lectie-${booking.id}.ics`, ics);
  };

  // The site's own header and footer, like every other page (QA, 28 Nov
  // 2026: this one had neither). pt-36 clears the fixed header.
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main
        id="main-content"
        className="min-h-[60vh] bg-background px-gutter pb-16 pt-36"
      >
        <div className="w-full max-w-2xl 2xl:max-w-3xl mx-auto">
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-6"
          >
            <ArrowLeft className="w-4 h-4" /> {t.navHome}
          </Link>
          <h1 className="text-3xl font-bold mb-6">{t.manageHeading}</h1>

          {loading && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
              {t.manageLoading}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
              {t.manageNotFound}
            </div>
          )}

          {booking && (
            <div className="rounded-lg border border-border bg-card p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                  <Calendar className="w-5 h-5 text-primary" />
                </div>
                <div className="flex-1">
                  <h2 className="font-semibold">
                    {lang === "ro"
                      ? booking.event_type_name_ro
                      : booking.event_type_name_en}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {fmt(booking.start_at, lang)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {booking.format === "online"
                      ? t.bookingFormatOnline
                      : t.bookingFormatPhysical}
                  </p>
                </div>
                <span
                  className={`text-xs px-2 py-1 rounded-md font-medium ${
                    booking.status === "confirmed"
                      ? "bg-green-500/10 text-green-700"
                      : booking.status === "cancelled"
                        ? "bg-red-500/10 text-red-700"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  {booking.status === "confirmed" && t.manageStatusConfirmed}
                  {booking.status === "cancelled" && t.manageStatusCancelled}
                  {booking.status === "rescheduled" &&
                    t.manageStatusRescheduled}
                  {booking.status === "completed" && t.manageStatusCompleted}
                </span>
              </div>

              {booking.format === "online" &&
                booking.status === "confirmed" && (
                  <div className="rounded-md bg-muted/40 border border-border p-3">
                    <p className="text-xs font-medium mb-1">
                      {t.bookingZoomLinkLabel}
                    </p>
                    {booking.meet_link ? (
                      <a
                        href={booking.meet_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-sm text-primary underline break-all"
                      >
                        {booking.meet_link}
                      </a>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {t.bookingZoomNotice}
                      </p>
                    )}
                  </div>
                )}

              {/* px-4, not px-gutter: the page's side margin (up to 64px a side)
                on three buttons made the row wider than the card, and
                "Anulează" stuck out of it (QA, 28 Nov 2026). They wrap
                rather than overflow when the row is narrow. */}
              {booking.status === "confirmed" && (
                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 pt-2">
                  <button
                    onClick={handleIcs}
                    className="flex-1 min-w-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md border border-border text-sm font-medium hover:bg-muted"
                  >
                    <Download className="w-4 h-4" />
                    {t.bookingAddToCalendar}
                  </button>
                  {!tooLate && (
                    <>
                      <button
                        onClick={() => setRescheduleOpen(true)}
                        disabled={busy}
                        className="flex-1 min-w-0 px-4 py-2 rounded-md border border-border text-sm font-medium hover:bg-muted"
                      >
                        {t.manageRescheduleButton}
                      </button>
                      <button
                        onClick={() => setCancelAsk(true)}
                        disabled={busy}
                        className="flex-1 min-w-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md border border-destructive/30 text-destructive text-sm font-medium hover:bg-destructive/5"
                      >
                        <X className="w-4 h-4" />
                        {t.manageCancelButton}
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Inside the last 24 hours the two buttons are gone, so this has to
                say why, and where a real emergency goes instead — a dead end
                here is what turns a genuine problem into a no-show. */}
              {booking.can_confirm_done && (
                <div className="rounded-lg border border-green-600/30 bg-green-500/10 p-4 text-sm">
                  <p className="font-semibold">
                    {lang === "en"
                      ? "Your lesson has ended."
                      : "Lecția ta s-a încheiat."}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {lang === "en"
                      ? "Please confirm that it took place. If you don't, it counts as done after 48 hours."
                      : "Te rog confirmă că a avut loc. Dacă nu confirmi, o considerăm făcută după 48 de ore."}
                  </p>
                  <button
                    onClick={() => void handleConfirmDone()}
                    disabled={busy}
                    className="mt-3 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-green-700 text-white text-sm font-medium hover:bg-green-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {lang === "en"
                      ? "Confirm the lesson took place"
                      : "Confirm că lecția a avut loc"}
                  </button>
                </div>
              )}

              {booking.counted_as_lost && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                  <p className="font-semibold">
                    {lang === "en"
                      ? "This lesson counts against your package (missed or cancelled late)."
                      : "Lecția aceasta se numără din pachet (ratată sau anulată târziu)."}
                  </p>
                  {booking.appeal?.decided_at ? (
                    <p className="mt-1 text-xs">
                      {booking.appeal.decision === "excused"
                        ? lang === "en"
                          ? "Your request was accepted."
                          : "Cererea ta a fost acceptată."
                        : lang === "en"
                          ? "Your request was answered by email."
                          : "Ți-am răspuns pe email."}
                    </p>
                  ) : booking.appeal ? (
                    <p className="mt-1 text-xs" role="status">
                      {lang === "en"
                        ? "Request sent. You will get an answer by email within 24 hours."
                        : "Cerere trimisă. Primești răspunsul pe email în 24 de ore."}
                    </p>
                  ) : booking.can_appeal ? (
                    <>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {lang === "en"
                          ? "Had a serious reason? Tell me and I will reconsider. You get an answer by email within 24 hours."
                          : "Ai avut un motiv serios? Scrie-mi și reconsider. Primești răspunsul pe email în 24 de ore."}
                      </p>
                      <textarea
                        className="mt-2 w-full rounded-md border border-input bg-background p-2 text-sm"
                        rows={3}
                        maxLength={2000}
                        value={appealText}
                        onChange={(e) => setAppealText(e.target.value)}
                        aria-label={
                          lang === "en" ? "Your reason" : "Motivul tău"
                        }
                        placeholder={
                          lang === "en" ? "Your reason…" : "Motivul tău…"
                        }
                      />
                      <button
                        onClick={() => void handleAppeal()}
                        disabled={busy || appealText.trim().length < 5}
                        className="mt-2 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 disabled:opacity-50"
                      >
                        {lang === "en"
                          ? "Ask to reconsider"
                          : "Cere reconsiderarea"}
                      </button>
                    </>
                  ) : null}
                </div>
              )}

              {booking.status === "completed" && justConfirmed && (
                <p
                  role="status"
                  className="text-sm text-green-700 inline-flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {lang === "en"
                    ? "Thank you! The lesson is marked as done."
                    : "Mulțumesc! Lecția este marcată ca făcută."}
                </p>
              )}

              {booking.status === "confirmed" &&
                tooLate &&
                !booking.can_confirm_done && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
                    <p className="font-semibold inline-flex items-center gap-2">
                      <Clock className="w-4 h-4" />
                      {t.manageTooLateTitle}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed">
                      {t.manageTooLateBody}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed">
                      {t.manageTooLateEmergency}
                    </p>
                    <a
                      href={WHATSAPP_CONTACT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
                    >
                      <MessageCircle className="w-4 h-4" />
                      {t.manageWhatsAppCta}
                    </a>
                  </div>
                )}

              {booking.status === "cancelled" && (
                <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  {t.manageCancelledNotice}
                </p>
              )}
            </div>
          )}

          {booking && (
            <Dialog
              open={rescheduleOpen}
              onOpenChange={(o) => {
                if (!busy) setRescheduleOpen(o);
              }}
            >
              <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{t.manageRescheduleDialogTitle}</DialogTitle>
                  <DialogDescription>
                    {t.bookingRescheduleHelp}
                  </DialogDescription>
                </DialogHeader>
                {rescheduleOpen && (
                  <Suspense
                    fallback={
                      <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t.manageLoading}
                      </div>
                    }
                  >
                    <NativeScheduler
                      eventType={booking.event_type_slug}
                      mode="pick"
                      currentSlotIso={booking.start_at}
                      onPick={(iso) => setPendingSlot(iso)}
                    />
                  </Suspense>
                )}
              </DialogContent>
            </Dialog>
          )}

          {booking && (
            <AlertDialog
              open={cancelAsk}
              onOpenChange={(o) => {
                if (!o && !busy) setCancelAsk(false);
              }}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t.manageConfirmCancel}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {fmt(booking.start_at, lang)}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={busy}>
                    {t.manageCancelKeep}
                  </AlertDialogCancel>
                  <AlertDialogAction
                    disabled={busy}
                    onClick={(e) => {
                      e.preventDefault();
                      void handleCancel();
                    }}
                  >
                    {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    {t.manageCancelYes}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}

          {booking && (
            <AlertDialog
              open={!!pendingSlot}
              onOpenChange={(o) => {
                if (!o && !busy) setPendingSlot(null);
              }}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {t.manageRescheduleConfirmTitle}
                  </AlertDialogTitle>
                  <AlertDialogDescription asChild>
                    <div className="space-y-2 text-sm">
                      <div>
                        <span className="text-muted-foreground">
                          {t.manageRescheduleFromLabel}:
                        </span>{" "}
                        <span className="font-medium text-foreground line-through">
                          {fmt(booking.start_at, lang)}
                        </span>
                      </div>
                      {pendingSlot && (
                        <div>
                          <span className="text-muted-foreground">
                            {t.manageRescheduleToLabel}:
                          </span>{" "}
                          <span className="font-semibold text-foreground">
                            {fmt(pendingSlot, lang)}
                          </span>
                        </div>
                      )}
                      <p className="pt-2">
                        {t.manageRescheduleConfirmQuestion}
                      </p>
                    </div>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  {/* Not "Anulează": that is the word for cancelling the
                    lesson, on the same page (audit P1 #10). */}
                  <AlertDialogCancel disabled={busy}>
                    {t.manageRescheduleBack}
                  </AlertDialogCancel>
                  <AlertDialogAction
                    disabled={busy}
                    onClick={(e) => {
                      e.preventDefault();
                      if (pendingSlot) handleReschedule(pendingSlot);
                    }}
                  >
                    {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    {t.manageConfirmCta}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
};

const BookingManage = () => <BookingManageInner />;

export default BookingManage;
