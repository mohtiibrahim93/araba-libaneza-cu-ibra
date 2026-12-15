import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "@/lib/router-compat";
import { Link } from "@/components/LocalizedLink";
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  Video,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { useI18n } from "@/lib/i18n";
import { sessionEmail, setUserData, trackEvent } from "@/lib/tracking";
import { supabase } from "@/integrations/supabase/client";

/** How often, and how many times, the page asks whether the booking exists. */
const CHECK_EVERY_MS = 3000;
const CHECK_TIMES = 10;

const TZ = "Europe/Bucharest";

/**
 * Where Stripe sends a visitor back after saving the card for a free trial
 * (owner's request, 27 October 2026) — it used to be a toast on the homepage.
 *
 * The booking itself is made by the webhook once the card is saved, so this
 * page shows what was chosen (passed back in the return URL by
 * create-checkout-session) and what happens next; the confirmation email
 * carries the Zoom link or the address and the personal manage link.
 * Nothing here is trusted: the values only fill in the text.
 */
const TrialConfirmed = () => {
  const { lang } = useI18n();
  const en = lang === "en";
  const [params] = useSearchParams();
  const startRaw = params.get("start");
  const start =
    startRaw && Number.isFinite(Date.parse(startRaw))
      ? new Date(startRaw)
      : null;
  const online = params.get("format") !== "physical";
  const minutes = Number.parseInt(params.get("min") || "", 10);
  const sessionId = params.get("session_id");

  // The booking is made by stripe-webhook a few seconds after the card is
  // saved, and can be refused there: the time may have been taken while the
  // visitor was on Stripe's page. So the page asks get-checkout-session
  // (session_id comes back in the return URL) until the booking exists or a
  // refusal is recorded, and says so instead of "booked" when it was refused.
  // Without a session id (an old link) or an answer, the page stays as it was.
  const [refused, setRefused] = useState<string | null>(null);
  useEffect(() => {
    if (!sessionId) return;
    let alive = true;
    let tries = 0;
    let timer: number | undefined;
    const check = async () => {
      tries++;
      const { data } = await supabase.functions
        .invoke<{ trialBooking?: string; trialBookingError?: string | null }>(
          `get-checkout-session?session_id=${encodeURIComponent(sessionId)}`,
          { method: "GET" },
        )
        .catch(() => ({ data: null }));
      if (!alive) return;
      if (data?.trialBooking === "failed") {
        setRefused(data.trialBookingError || "failed");
        return;
      }
      if (data?.trialBooking === "pending" && tries < CHECK_TIMES)
        timer = window.setTimeout(() => void check(), CHECK_EVERY_MS);
    };
    void check();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [sessionId]);

  // The trial conversion: the return from saving the card (it used to fire
  // from the homepage toast).
  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    void sessionEmail().then((email) => {
      setUserData({ email });
      trackEvent("trial_booking_complete", {
        event_type: "trial",
        source: "card_saved",
      });
    });
  }, []);

  const locale = en ? "en-GB" : "ro-RO";
  const dateLabel = start
    ? new Intl.DateTimeFormat(locale, {
        timeZone: TZ,
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(start)
    : null;
  const timeLabel = start
    ? new Intl.DateTimeFormat(locale, {
        timeZone: TZ,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(start)
    : null;
  const manageHref = en ? "/en/my-bookings" : "/rezervari";

  if (refused) {
    const used = refused === "trial_used" || refused === "trial_card_used";
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <main
          id="main-content"
          className="mx-auto w-full max-w-2xl px-gutter pb-28 pt-36"
        >
          <div className="mb-8 text-center">
            <AlertTriangle
              className="mx-auto mb-4 h-14 w-14 text-amber-600"
              aria-hidden="true"
            />
            <h1 className="font-display text-display-md font-bold tracking-tight text-foreground">
              {used
                ? en
                  ? "The free trial was already used"
                  : "Proba gratuită a fost deja folosită"
                : en
                  ? "That time was just taken"
                  : "Ora aleasă tocmai a fost ocupată"}
            </h1>
            <p className="mt-3 text-muted-foreground">
              {used
                ? en
                  ? "The trial is for the first lesson only, and this email or card already had one. Nothing was charged. You can book a paid lesson, or message us on WhatsApp at +40 763 124 514."
                  : "Proba e doar pentru prima lecție, iar acest email sau card a avut deja una. Nu s-a încasat nimic. Poți programa o lecție plătită sau ne poți scrie pe WhatsApp la +40 763 124 514."
                : en
                  ? "Someone booked it while you were on the card page, so your trial was not booked. Your card is saved and nothing was charged. Pick another time."
                  : "Cineva a rezervat-o cât timp erai pe pagina cardului, așa că proba nu s-a programat. Cardul e salvat și nu s-a încasat nimic. Alege altă oră."}
            </p>
          </div>
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <Link
              to={
                used
                  ? en
                    ? "/en/courses/private"
                    : "/cursuri/private"
                  : en
                    ? "/en/trial"
                    : "/trial"
              }
              className="inline-flex items-center justify-center rounded-md bg-primary px-5 py-2.5 font-semibold text-primary-foreground hover:bg-primary/90"
            >
              {used
                ? en
                  ? "Private lessons"
                  : "Lecțiile private"
                : en
                  ? "Pick another time"
                  : "Alege altă oră"}
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const row = (icon: React.ReactNode, label: string, value: string) => (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 text-primary">{icon}</span>
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <p className="text-base font-medium text-foreground">{value}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main
        id="main-content"
        className="mx-auto w-full max-w-2xl px-gutter pb-28 pt-36"
      >
        <div className="mb-8 text-center">
          <CheckCircle2
            className="mx-auto mb-4 h-14 w-14 text-emerald-600"
            aria-hidden="true"
          />
          <h1 className="font-display text-display-md font-bold tracking-tight text-foreground">
            {en
              ? "Your free trial lesson is booked"
              : "Lecția de probă gratuită e rezervată"}
          </h1>
          <p className="mt-3 text-muted-foreground">
            {en
              ? "Your card was saved — nothing was charged."
              : "Cardul a fost salvat — nu s-a încasat nimic."}
          </p>
        </div>

        <section
          aria-label={en ? "Your booking" : "Rezervarea ta"}
          className="space-y-4 rounded-2xl border border-border bg-card p-6"
        >
          {row(
            <CalendarCheck className="h-5 w-5" aria-hidden="true" />,
            en ? "What" : "Ce",
            en
              ? `Free trial lesson with Ibra${Number.isFinite(minutes) && minutes > 0 ? ` · ${minutes} min` : ""}`
              : `Lecție de probă gratuită cu Ibra${Number.isFinite(minutes) && minutes > 0 ? ` · ${minutes} min` : ""}`,
          )}
          {dateLabel &&
            timeLabel &&
            row(
              <Clock className="h-5 w-5" aria-hidden="true" />,
              en ? "When (Bucharest time)" : "Când (ora României)",
              `${dateLabel}, ${timeLabel}`,
            )}
          {row(
            online ? (
              <Video className="h-5 w-5" aria-hidden="true" />
            ) : (
              <MapPin className="h-5 w-5" aria-hidden="true" />
            ),
            en ? "Where" : "Unde",
            online
              ? en
                ? "Online, on Zoom"
                : "Online, pe Zoom"
              : en
                ? "In person: Raduga Creative Center, Str. Icoanei 80, Bucharest"
                : "Fizic: Raduga Creative Center, Str. Icoanei 80, București",
          )}
        </section>

        <section className="mt-6 space-y-3 rounded-2xl border border-border bg-card p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Mail className="h-5 w-5 text-primary" aria-hidden="true" />
            {en ? "What happens next" : "Ce urmează"}
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>
              {en
                ? `In a few minutes you get a confirmation email with ${online ? "the Zoom link" : "the address"}, a calendar invitation and your personal link to manage the booking.`
                : `În câteva minute primești pe email confirmarea, cu ${online ? "linkul de Zoom" : "adresa"}, invitația în calendar și linkul tău pentru a gestiona programarea.`}
            </li>
            <li>
              {en
                ? "We send you a reminder every morning until the lesson, and one an hour before it."
                : "Îți trimitem un memento în fiecare dimineață până la lecție și unul cu o oră înainte."}
            </li>
            <li>
              {en
                ? "No email within 15 minutes? Check spam, or message us on WhatsApp at +40 763 124 514."
                : "Nu primești emailul în 15 minute? Verifică spam-ul sau scrie-ne pe WhatsApp la +40 763 124 514."}
            </li>
          </ul>
        </section>

        <section className="mt-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6 text-sm leading-relaxed text-amber-800 dark:text-amber-300">
          <h2 className="mb-2 text-base font-semibold">
            {en ? "The 24-hour rule" : "Regula de 24 de ore"}
          </h2>
          <p>
            {en
              ? "You can cancel or reschedule free of charge at least 24 hours before the lesson. If you do not show up, or cancel later than that, 150 lei is charged to your card — the price of a private lesson. The fee may be refunded if you appeal it."
              : "Poți anula sau reprograma gratuit cu cel puțin 24 de ore înainte de lecție. Dacă nu te prezinți sau anulezi mai târziu, se încasează de pe card 150 lei, cât o lecție privată. Taxa poate fi rambursată dacă o contești."}
          </p>
        </section>

        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Link
            to={manageHref}
            className="inline-flex items-center justify-center rounded-md bg-primary px-5 py-2.5 font-semibold text-primary-foreground hover:bg-primary/90"
          >
            {en ? "Manage my booking" : "Gestionează programarea"}
          </Link>
          <Link
            to={en ? "/en" : "/"}
            className="text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {en ? "Back to the home page" : "Înapoi la pagina principală"}
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default TrialConfirmed;
