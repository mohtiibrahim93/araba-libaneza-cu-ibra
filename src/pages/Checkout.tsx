import { useI18n } from "@/lib/i18n";
import CheckoutEmailGate from "@/components/CheckoutEmailGate";
import {
  readCheckoutContact,
  saveCheckoutContact,
} from "@/lib/checkoutContact";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useSearchParams } from "@/lib/router-compat";
import { loadStripe, Stripe } from "@stripe/stripe-js";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, ArrowLeft, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { trackCheckoutStart } from "@/lib/tracking";
import { EARLY_START_BOX, longDay } from "@/lib/earlyStart";
import {
  asBilling,
  leiAmount,
  subscriptionTerms,
  type Billing,
} from "@/lib/subscriptionTerms";
import {
  PAID_IN_FULL_REFUND_NOTE,
  WITHDRAWAL_NOTE,
  newRefundRulesInForce,
} from "@/lib/refundRules";

type CourseType = "group" | "private" | "kids";

const COURSE_LABEL: Record<"ro" | "en", Record<CourseType, string>> = {
  ro: {
    group: "Curs de Grup",
    private: "Lecție Privată",
    kids: "Grupa de Copii",
  },
  en: {
    group: "Group course",
    private: "Private lesson",
    kids: "Children's group",
  },
};

// supabase.functions.invoke wraps non-2xx responses in a FunctionsHttpError
// whose .context holds the original Response — without this, every server
// error degrades to the cryptic "Edge Function returned a non-2xx status code".
type InvokeErrorBody = {
  error?: unknown;
  code?: unknown;
  plan?: unknown;
  planOptions?: unknown;
};
async function readInvokeBody(err: unknown): Promise<InvokeErrorBody | null> {
  const ctx = (err as { context?: Response })?.context;
  if (ctx && typeof ctx.json === "function") {
    try {
      const body = await ctx.clone().json();
      if (body && typeof body === "object") return body as InvokeErrorBody;
    } catch {
      /* not json */
    }
  }
  return null;
}
/**
 * A group that starts inside the 14-day withdrawal period (owner, 17 Nov
 * 2026: "protect me from free lessons"; Terms, section 4). The server refuses
 * to prepare the payment until the student asks, with this box they tick
 * themselves, for the lessons to start in that time; if they then withdraw,
 * they pay for the lessons held. Unticked by default: a pre-ticked box or a
 * line in the Terms would not count (European Commission guidance, 2014).
 */
export const EarlyStartPanel = ({
  english,
  startDate,
  onAccept,
}: {
  english: boolean;
  startDate: string;
  onAccept: () => void;
}) => {
  const [ticked, setTicked] = useState(false);
  const day = longDay(startDate, english ? "en" : "ro");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
  }).format(new Date());
  const started = startDate <= today;
  return (
    <div className="space-y-4" data-early-start>
      <h2 className="text-lg font-semibold text-foreground">
        {english
          ? "Your group starts within 14 days"
          : "Grupa ta începe în mai puțin de 14 zile"}
      </h2>
      <p className="text-sm text-muted-foreground">
        {english
          ? `You have 14 days to withdraw from the contract (Terms, section 4). Your group ${started ? "started" : "starts"} on ${day}, inside that time. To join it, tick the box below. If you would rather not, you can choose a group that starts later.`
          : `Ai 14 zile în care te poți retrage din contract (Termeni, secțiunea 4). Grupa ta ${started ? "a început" : "începe"} pe ${day}, deci în acest timp. Ca să intri în ea, bifează căsuța de mai jos. Dacă nu vrei, poți alege o grupă care începe mai târziu.`}
      </p>
      <label className="flex items-start gap-3 rounded-lg border border-border p-4 text-sm text-foreground">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 shrink-0"
          checked={ticked}
          onChange={(e) => setTicked(e.target.checked)}
        />
        <span>{EARLY_START_BOX[english ? "en" : "ro"]}</span>
      </label>
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={!ticked}
        onClick={onAccept}
      >
        {english ? "Continue to payment" : "Continuă spre plată"}
      </Button>
      <p className="text-center text-sm">
        <a
          href={english ? "/en/courses/group" : "/cursuri/grup"}
          className="text-muted-foreground underline hover:text-foreground"
        >
          {english ? "Choose another group" : "Alege altă grupă"}
        </a>
      </p>
    </div>
  );
};

async function readInvokeError(err: unknown): Promise<string | null> {
  const body = await readInvokeBody(err);
  return body && typeof body.error === "string" && body.error
    ? body.error
    : null;
}

type Plan = "monthly" | "full";
type PlanOptions = {
  monthly: { amount: number; monthsTotal: number };
  full: { amount: number; fullBase: number };
};
const asPlan = (v: unknown): Plan | null =>
  v === "full" || v === "monthly" ? v : null;
const asPlanOptions = (v: unknown): PlanOptions | null => {
  const o = v as PlanOptions | null | undefined;
  return o &&
    typeof o.monthly?.amount === "number" &&
    typeof o.full?.amount === "number"
    ? o
    : null;
};
/** "1.700" / "1,700": the number of lei, in the page's language. */
const lei = (bani: number, english = false) =>
  new Intl.NumberFormat(english ? "en-GB" : "ro-RO", {
    maximumFractionDigits: 0,
  }).format(bani / 100);

/** Monthly subscription vs. whole course upfront (−15%): same figures as the form. */
const PlanChooser = ({
  plan,
  options,
  disabled,
  english,
  titles,
  onChange,
}: {
  plan: Plan;
  options: PlanOptions;
  disabled: boolean;
  english: boolean;
  titles: { monthly: string; full: string };
  onChange: (p: Plan) => void;
}) => {
  const items: {
    plan: Plan;
    title: string;
    big: string;
    sub: string;
    badge?: string;
  }[] = [
    {
      plan: "monthly",
      title: titles.monthly,
      big: `${lei(options.monthly.amount, english)} lei / ${english ? "month" : "lună"}`,
      sub: `× ${options.monthly.monthsTotal} ${english ? "months" : "luni"}`,
    },
    {
      plan: "full",
      title: titles.full,
      big: `${lei(options.full.amount, english)} lei`,
      sub: `${lei(options.full.fullBase, english)} lei`,
      badge: "−15%",
    },
  ];
  return (
    <div
      className="grid grid-cols-2 gap-2 mb-6"
      role="radiogroup"
      aria-label={english ? "Payment plan" : "Mod de plată"}
    >
      {items.map((o) => {
        const active = plan === o.plan;
        return (
          <button
            key={o.plan}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => !active && onChange(o.plan)}
            className={`text-left rounded-lg border p-3 transition-colors disabled:opacity-60 ${
              active
                ? "border-primary bg-primary/5"
                : "border-border bg-background hover:bg-muted"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-foreground">
                {o.title}
              </span>
              {o.badge && (
                <span className="text-[10px] font-bold uppercase tracking-wide text-primary bg-primary/10 px-1.5 py-0.5 rounded-[4px]">
                  {o.badge}
                </span>
              )}
            </div>
            <p className="mt-1 text-base font-bold text-foreground">{o.big}</p>
            <p
              className={`text-[11px] text-muted-foreground ${o.plan === "full" ? "line-through" : ""}`}
            >
              {o.sub}
            </p>
          </button>
        );
      })}
    </div>
  );
};

const PaymentForm = ({
  amount,
  monthlyAmount,
  billing,
  currency,
  courseType,
  registrationId,
  monthsTotal,
  sig,
}: {
  amount: number;
  /** One month of the monthly plan, in bani (what is charged each month). */
  monthlyAmount: number;
  /** When the monthly charges fall; null when the group has no start date. */
  billing: Billing | null;
  currency: string;
  courseType: CourseType;
  registrationId: string;
  monthsTotal: number;
  /** Server-signed registration id: what lets the status page show "paid". */
  sig: string;
}) => {
  const english = useI18n().lang === "en";
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSubmitting(true);
    const returnUrl = new URL(`${window.location.origin}/payment-status`);
    returnUrl.searchParams.set("courseType", courseType);
    returnUrl.searchParams.set("amount", String(amount));
    returnUrl.searchParams.set("currency", currency);
    if (registrationId)
      returnUrl.searchParams.set("registration_id", registrationId);
    // The signed id proves the payment on /payment-status (audit P0-4); the
    // email no longer travels in the URL (audit P0-3).
    if (sig) returnUrl.searchParams.set("sig", sig);
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: returnUrl.toString(),
      },
    });
    if (error) {
      toast.error(
        error.message ||
          (english
            ? "The payment failed. Please try again."
            : "Plata a eșuat. Te rugăm să încerci din nou."),
      );
      setSubmitting(false);
    }
  };

  // "500 lei", never "RON 500" (the charge is in lei, `currency` is "ron").
  const formatted = leiAmount(amount, english);
  const isSubscription =
    (courseType === "group" || courseType === "kids") && monthsTotal > 1;
  const terms = isSubscription
    ? subscriptionTerms({
        english,
        monthlyBani: monthlyAmount || amount,
        monthsTotal,
        billing,
      })
    : null;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {terms && (
        <div
          className="rounded-lg border border-border bg-muted/40 p-4 text-sm"
          data-subscription-terms
        >
          <p className="font-medium text-foreground">{terms.title}</p>
          <p className="text-muted-foreground mt-1">{terms.text}</p>
        </div>
      )}
      <PaymentElement />
      {/* A course paid in full: the refund rule, said before the payment
          (owner, 14 Nov 2026), from the day it applies to new sign-ups. */}
      {(courseType === "group" || courseType === "kids") &&
        !isSubscription &&
        newRefundRulesInForce() && (
          <p className="text-xs text-muted-foreground">
            {PAID_IN_FULL_REFUND_NOTE.checkout[english ? "en" : "ro"]}
          </p>
        )}
      {/* The right of withdrawal, said before the payment (Terms, section 4). */}
      {newRefundRulesInForce() && (
        <p className="text-xs text-muted-foreground" data-withdrawal-note>
          {WITHDRAWAL_NOTE.text[english ? "en" : "ro"]}{" "}
          <a
            href={WITHDRAWAL_NOTE.href[english ? "en" : "ro"]}
            target="_blank"
            rel="noopener"
            className="underline hover:text-foreground"
          >
            {WITHDRAWAL_NOTE.link[english ? "en" : "ro"]}
          </a>
          .
        </p>
      )}
      <Button
        type="submit"
        className="w-full"
        disabled={!stripe || submitting}
        size="lg"
      >
        {submitting ? (
          <>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            {english ? "Processing…" : "Se procesează..."}
          </>
        ) : (
          <>
            {english ? "Pay" : "Plătește"} {formatted}
            {isSubscription && !billing
              ? english
                ? " / month"
                : " / lună"
              : ""}
          </>
        )}
      </Button>
      <p className="text-xs text-muted-foreground text-center">
        {english
          ? "Secure payment processed by Stripe. Your card details are not stored on this site."
          : "Plată securizată procesată de Stripe. Datele cardului tău nu sunt stocate pe acest site."}
      </p>
    </form>
  );
};

const Checkout = () => {
  const [params] = useSearchParams();
  const router = useRouter();
  const checkoutStartSent = useRef(false);
  const courseType = (params.get("courseType") as CourseType) || "group";
  const registrationId = params.get("registrationId") || "";
  // The email and name arrive through this tab's sessionStorage, not the
  // address (src/lib/checkoutContact.ts). An older link that still carries
  // them is read once, stored, and the address is cleaned. A visitor with
  // nothing stored types the email in the verification step.
  const urlEmail = params.get("email") || "";
  const urlName = params.get("name") || "";
  const [contact, setContact] = useState<{ email: string; name: string }>({
    email: urlEmail,
    name: urlName,
  });
  useEffect(() => {
    if (urlEmail) {
      saveCheckoutContact(registrationId, { email: urlEmail, name: urlName });
      const clean = new URL(window.location.href);
      clean.searchParams.delete("email");
      clean.searchParams.delete("name");
      window.history.replaceState(window.history.state, "", clean.toString());
      return;
    }
    const stored = readCheckoutContact(registrationId);
    if (stored) setContact(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registrationId]);
  const email = contact.email;
  const name = contact.name;
  const typeEmail = useCallback(
    (typed: string) => {
      const next = { email: typed.trim(), name: contact.name };
      setContact(next);
      saveCheckoutContact(registrationId, next);
    },
    [contact.name, registrationId],
  );
  const quantity = Math.max(
    1,
    Math.min(100, Number.parseInt(params.get("quantity") || "1", 10) || 1),
  );
  // Group / kids: "monthly" (subscription) vs "full" (whole course upfront,
  // −15%). The registration row holds the plan; the `plan` URL parameter is
  // only a first guess so the right payment is prepared without a round trip.
  // The server answers plan_mismatch when the row says otherwise, and we
  // follow the row. Private ignores this.
  const hasPlan = courseType === "group" || courseType === "kids";
  const [plan, setPlan] = useState<Plan>(
    params.get("plan") === "full" ? "full" : "monthly",
  );
  const [planOptions, setPlanOptions] = useState<PlanOptions | null>(null);
  // A switch the buyer made on this page, sent once as `changePlan` so the
  // server writes it to the row before preparing the payment.
  const pendingChange = useRef<Plan | null>(null);
  // Force the hosted-Stripe-Checkout fallback: set via `?fallback=1` when the
  // user returns from cancel_url, or auto-flipped below if js.stripe.com fails
  // to load / times out in this browser.
  const forceFallback = params.get("fallback") === "1";

  const { lang, t } = useI18n();
  const english = lang === "en";
  // The server sends the Romanian title (this address has no English twin);
  // an English reader gets an English tab title.
  useEffect(() => {
    if (english)
      document.title = "Complete your payment — Centrul de Arabă Libaneză";
  }, [english]);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const emailVerified = !!email && verifiedEmail === email;
  // The registration form cannot send the student their confirmation: they are
  // not signed in yet, and notify-registration only mails the address on the
  // row to someone who has proved they own it. This is where they prove it.
  // The function sends it once per registration, so a revisit sends nothing.
  const onEmailVerified = useCallback(() => {
    setVerifiedEmail(email);
    if (registrationId) {
      void supabase.functions.invoke("notify-registration", {
        body: { registrationId },
      });
    }
  }, [email, registrationId]);

  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [stripePromise, setStripePromise] =
    useState<Promise<Stripe | null> | null>(null);
  const [amount, setAmount] = useState(0);
  const [sig, setSig] = useState("");
  const [monthsTotal, setMonthsTotal] = useState(0);
  const [monthlyAmount, setMonthlyAmount] = useState(0);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [currency, setCurrency] = useState("ron");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"initializing" | "ready" | "error">(
    "initializing",
  );
  const [stripeLoadFailed, setStripeLoadFailed] = useState(false);
  const [hostedLoading, setHostedLoading] = useState(false);
  // Set when the automatic redirect to Stripe's hosted page failed too —
  // only then do we show the manual button + WhatsApp escape hatch.
  const [hostedAutoFailed, setHostedAutoFailed] = useState(false);
  // The group starts inside the 14-day withdrawal period and the server is
  // waiting for the student's request (EarlyStartPanel); once they tick it,
  // every call carries earlyStart and the server records it.
  const [earlyStartDate, setEarlyStartDate] = useState<string | null>(null);
  const [earlyStartAccepted, setEarlyStartAccepted] = useState(false);

  const showFallback = stripeLoadFailed || forceFallback;

  // The head lives in src/routes/checkout.tsx: written here as well, both
  // copies ended up in the same HTML.

  useEffect(() => {
    if (!emailVerified) return;
    // Opened directly, or from a stale link: there is no registration to
    // charge. Say so in plain words instead of passing the server's
    // "registrationId is required" through to the visitor.
    if (!registrationId) {
      setError(
        window.location.pathname.startsWith("/en")
          ? "We couldn't find your registration. Please start again from the course sign-up form."
          : "Nu am găsit înscrierea ta. Te rugăm să pornești din nou de la formularul de înscriere al cursului.",
      );
      setPhase("error");
      return;
    }
    let cancelled = false;
    // Back from Stripe's hosted page (cancel): the embedded form is not tried
    // again. Group / kids get the stored plan and both amounts so the buyer
    // can switch before going back to Stripe.
    if (forceFallback) {
      if (!hasPlan) {
        setPhase("ready");
        return;
      }
      (async () => {
        const { data } = await supabase.functions.invoke(
          "create-checkout-session",
          { body: { registrationId, email, quote: true } },
        );
        if (cancelled) return;
        const p = asPlan(data?.plan);
        if (p) setPlan(p);
        setPlanOptions(asPlanOptions(data?.planOptions));
        setPhase("ready");
      })();
      return () => {
        cancelled = true;
      };
    }
    setPhase("initializing");
    setClientSecret(null);
    (async () => {
      try {
        if (!courseType || !["group", "private", "kids"].includes(courseType)) {
          throw new Error("Tip de curs invalid");
        }
        // Once per visit to this page. The effect re-runs when the query
        // params, the plan or the fallback flag change, and a retry is not a
        // second checkout.
        if (!checkoutStartSent.current) {
          checkoutStartSent.current = true;
          trackCheckoutStart(courseType);
        }
        // Group / kids monthly → subscription. Pay-in-full and private → a
        // one-time PaymentIntent (the edge function derives the amount).
        const changePlan = pendingChange.current ?? undefined;
        const useSubscription = hasPlan && plan === "monthly";
        const { data, error: invokeError } = useSubscription
          ? await supabase.functions.invoke("create-subscription", {
              body: {
                email,
                name,
                registrationId,
                changePlan,
                earlyStart: earlyStartAccepted,
              },
            })
          : await supabase.functions.invoke("create-payment-intent", {
              body: {
                courseType,
                email,
                name,
                registrationId,
                quantity,
                changePlan,
                earlyStart: earlyStartAccepted,
              },
            });
        if (invokeError) {
          const body = await readInvokeBody(invokeError);
          // The group starts inside the withdrawal period: ask first.
          if (
            body?.code === "early_start_required" &&
            typeof (body as { startDate?: unknown }).startDate === "string"
          ) {
            if (cancelled) return;
            setEarlyStartDate((body as { startDate: string }).startDate);
            setPhase("ready");
            return;
          }
          // The row holds the other plan: follow it (this re-runs the effect).
          const rowPlan = asPlan(body?.plan);
          if (
            !cancelled &&
            body?.code === "plan_mismatch" &&
            rowPlan &&
            rowPlan !== plan
          ) {
            pendingChange.current = null;
            setPlanOptions(asPlanOptions(body?.planOptions));
            setPlan(rowPlan);
            return;
          }
          throw new Error(
            (typeof body?.error === "string" && body.error) ||
              invokeError.message ||
              (english
                ? "We could not prepare the payment. Please try again."
                : "Nu am putut pregăti plata. Încearcă din nou."),
          );
        }
        pendingChange.current = null;
        // Safe diagnostic log: never print full clientSecret or full key.
        console.info("[checkout] payment-intent response", {
          amount: data?.amount,
          currency: data?.currency,
          hasClientSecret: Boolean(data?.clientSecret),
          publishableKeyPrefix:
            typeof data?.publishableKey === "string"
              ? data.publishableKey.slice(0, 8) + "…"
              : null,
        });
        if (!data?.clientSecret || !data?.publishableKey) {
          // Technical detail for the log; the visitor gets the plain message.
          console.error(
            "[checkout] response without clientSecret/publishableKey",
          );
          throw new Error(
            english
              ? "We could not prepare the payment. Please try again."
              : "Nu am putut pregăti plata. Încearcă din nou.",
          );
        }
        if (typeof data.amount !== "number" || data.amount <= 0) {
          console.error("[checkout] invalid amount from server");
          throw new Error(
            english
              ? "We could not prepare the payment. Please try again."
              : "Nu am putut pregăti plata. Încearcă din nou.",
          );
        }
        if (cancelled) return;
        const opts = asPlanOptions(data.planOptions);
        if (opts) setPlanOptions(opts);
        setClientSecret(data.clientSecret);
        // One Stripe.js load per page: a plan switch only needs a new secret.
        if (!stripePromise) {
          // Stripe's card form in the page's language (owner, 29 Nov 2026).
          const promise = loadStripe(data.publishableKey, {
            locale: english ? "en" : "ro",
          });
          setStripePromise(promise);
          promise
            .then((s) => {
              if (!s) setStripeLoadFailed(true);
            })
            .catch(() => setStripeLoadFailed(true));
        }
        setAmount(data.amount);
        setSig(typeof data.sig === "string" ? data.sig : "");
        setMonthsTotal(
          typeof data.monthsTotal === "number" ? data.monthsTotal : 0,
        );
        setMonthlyAmount(
          typeof data.monthlyAmount === "number" && data.quantity > 0
            ? data.monthlyAmount * data.quantity
            : 0,
        );
        setBilling(useSubscription ? asBilling(data.billing) : null);
        setCurrency(data.currency);
        setPhase("ready");
      } catch (err) {
        console.error(err);
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : english
              ? "We could not prepare the payment. Please try again."
              : "Nu am putut pregăti plata. Încearcă din nou.";
        setError(msg);
        setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    courseType,
    email,
    name,
    registrationId,
    quantity,
    plan,
    forceFallback,
    emailVerified,
    earlyStartAccepted,
  ]);

  const switchPlan = (next: Plan) => {
    if (next === plan) return;
    pendingChange.current = next;
    setPlan(next);
  };

  // Watchdog: some blockers never reject the js.stripe.com fetch, they just
  // hang. If Stripe.js hasn't resolved after 6 s while we're supposedly
  // "ready", flip to the hosted-checkout fallback so the visitor is never
  // stuck on a spinner.
  useEffect(() => {
    if (phase !== "ready" || !stripePromise || stripeLoadFailed) return;
    let resolved = false;
    stripePromise
      .then(() => {
        resolved = true;
      })
      .catch(() => {
        resolved = true;
      });
    const t = window.setTimeout(() => {
      if (!resolved) {
        console.warn("[checkout] Stripe.js load watchdog fired", {
          ua: navigator.userAgent,
          online: navigator.onLine,
          cookieEnabled: navigator.cookieEnabled,
        });
        setStripeLoadFailed(true);
      }
    }, 6000);
    return () => window.clearTimeout(t);
  }, [phase, stripePromise, stripeLoadFailed]);

  // `accepted`: true when called right after the early-start box is ticked
  // (the state update has not reached this closure yet). A click event, when
  // used as an onClick handler, is not `true`.
  const startHostedCheckout = async (accepted?: unknown) => {
    const earlyStartNow = accepted === true || earlyStartAccepted;
    if (!registrationId) {
      toast.error(
        english
          ? "Your registration is missing. Please start again from the form."
          : "Lipsă identificator înregistrare — reia formularul.",
      );
      return;
    }
    setHostedLoading(true);
    try {
      // The plan shown here is written to the row first (changePlan), so the
      // hosted session charges exactly what the buyer picked.
      const { data, error: invokeError } = await supabase.functions.invoke(
        "create-checkout-session",
        {
          body: {
            registrationId,
            email,
            earlyStart: earlyStartNow,
            ...(hasPlan ? { changePlan: plan } : {}),
          },
        },
      );
      if (invokeError) {
        const refusal = await readInvokeBody(invokeError);
        if (
          refusal?.code === "early_start_required" &&
          typeof (refusal as { startDate?: unknown }).startDate === "string"
        ) {
          setEarlyStartDate((refusal as { startDate: string }).startDate);
          setHostedLoading(false);
          return;
        }
        const serverMsg = await readInvokeError(invokeError);
        throw new Error(serverMsg ?? "Nu am putut deschide pagina Stripe.");
      }
      if (!data?.url)
        throw new Error(
          english
            ? "We could not prepare the payment. Please try again."
            : "Nu am putut pregăti plata. Încearcă din nou.",
        );
      window.location.href = data.url;
    } catch (err) {
      console.error(err);
      toast.error(
        err instanceof Error
          ? err.message
          : english
            ? "We could not open Stripe's page."
            : "Nu am putut deschide pagina Stripe.",
      );
      setHostedLoading(false);
      setHostedAutoFailed(true);
    }
  };

  // When the embedded card form can't load, don't stop at an error screen —
  // go straight to Stripe's hosted page with the plan already on the row. The
  // manual button below stays as a backup if the automatic redirect fails.
  // Back from Stripe's cancel page (forceFallback) a group / kids buyer gets
  // the plan choice and a button instead, so they can switch before paying.
  const offerChoiceFirst = forceFallback && hasPlan;
  const autoRedirectRef = useRef(false);
  useEffect(() => {
    if (
      !emailVerified ||
      !showFallback ||
      offerChoiceFirst ||
      autoRedirectRef.current ||
      !registrationId
    )
      return;
    autoRedirectRef.current = true;
    void startHostedCheckout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFallback, registrationId, emailVerified, offerChoiceFirst]);

  const options = useMemo(
    () =>
      clientSecret
        ? {
            clientSecret,
            appearance: { theme: "stripe" as const },
            locale: english ? ("en" as const) : ("ro" as const),
          }
        : undefined,
    [clientSecret, english],
  );

  const canRenderElements =
    !showFallback &&
    phase === "ready" &&
    !!clientSecret &&
    !!stripePromise &&
    !!options &&
    amount > 0;

  const chooser =
    emailVerified && hasPlan && planOptions ? (
      <PlanChooser
        plan={plan}
        options={planOptions}
        english={english}
        titles={{ monthly: t.groupPlanMonthly, full: t.groupPlanFull }}
        disabled={hostedLoading || (!showFallback && phase === "initializing")}
        onChange={switchPlan}
      />
    ) : null;

  return (
    <div className="min-h-screen bg-muted/30 py-12 px-gutter">
      <div className="max-w-xl mx-auto">
        <button
          onClick={() => router.history.back()}
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          {english ? "Back" : "Înapoi"}
        </button>

        <div className="bg-background rounded-2xl border border-border shadow-xs p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-foreground">
              {english ? "Complete your payment" : "Finalizează plata"}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {COURSE_LABEL[english ? "en" : "ro"][courseType as CourseType] ||
                courseType}
              {name && ` • ${name}`}
            </p>
          </div>

          {chooser}

          {!emailVerified ? (
            <CheckoutEmailGate
              email={email}
              english={english}
              onVerified={onEmailVerified}
              onEmailEntered={typeEmail}
            />
          ) : earlyStartDate && !earlyStartAccepted ? (
            <EarlyStartPanel
              english={english}
              startDate={earlyStartDate}
              onAccept={() => {
                setEarlyStartAccepted(true);
                setEarlyStartDate(null);
                // The hosted page is opened by hand; the embedded form
                // reloads by itself (earlyStartAccepted re-runs the effect).
                if (showFallback) void startHostedCheckout(true);
              }}
            />
          ) : offerChoiceFirst && !hostedAutoFailed ? (
            /* Back from Stripe's page: choose the plan (above), then go back. */
            <div className="text-center space-y-3">
              <Button
                onClick={startHostedCheckout}
                disabled={hostedLoading || phase !== "ready"}
                size="lg"
                className="w-full"
              >
                {hostedLoading || phase !== "ready" ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {english ? "Preparing…" : "Se pregătește..."}
                  </>
                ) : english ? (
                  "Continue to secure Stripe payment"
                ) : (
                  "Continuă către plata securizată Stripe"
                )}
              </Button>
              <p className="text-xs text-muted-foreground">
                {english
                  ? "Secure payment processed by Stripe."
                  : "Plată securizată procesată de Stripe."}
              </p>
            </div>
          ) : showFallback && !hostedAutoFailed ? (
            /* Seamless path: the embedded form can't load here, so we're
               already redirecting to Stripe's hosted page — no error screen,
               no extra click. */
            <div className="text-center py-12" role="status" aria-live="polite">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-muted-foreground" />
              <p className="text-sm text-muted-foreground mt-3">
                {english
                  ? "Taking you to Stripe's secure payment page…"
                  : "Te redirecționăm către pagina securizată Stripe..."}
              </p>
            </div>
          ) : showFallback ? (
            /* The automatic redirect itself failed — manual button + escape hatch. */
            <div className="text-center py-6 space-y-5">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
              <p className="text-foreground font-medium">
                {english
                  ? "We could not open Stripe's payment page automatically."
                  : "Nu am putut deschide automat pagina de plată Stripe."}
              </p>
              <Button
                onClick={startHostedCheckout}
                disabled={hostedLoading || !registrationId}
                size="lg"
                className="w-full"
              >
                {hostedLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {english ? "Preparing…" : "Se pregătește..."}
                  </>
                ) : english ? (
                  "Try Stripe's page again"
                ) : (
                  "Încearcă din nou pagina Stripe"
                )}
              </Button>
              <p className="text-xs text-muted-foreground">
                {english
                  ? "If that does not work either, message us on WhatsApp at"
                  : "Dacă nici asta nu funcționează, scrie-ne pe WhatsApp la"}{" "}
                <a href="https://wa.me/40763124514" className="underline">
                  0763 124 514
                </a>{" "}
                {english
                  ? "and we will send you a direct payment link."
                  : "și trimitem un link de plată direct."}
              </p>
            </div>
          ) : phase === "error" ? (
            <div className="text-center py-8 space-y-4">
              <AlertTriangle className="w-10 h-10 text-destructive mx-auto" />
              <p className="text-destructive font-medium">
                {error ||
                  (english
                    ? "We could not prepare the payment"
                    : "Nu am putut pregăti plata")}
              </p>
              <p className="text-xs text-muted-foreground">
                {english
                  ? "Try again, or message us on WhatsApp at 0763 124 514."
                  : "Reîncearcă sau contactează-ne pe WhatsApp la 0763 124 514."}
              </p>
              <Button
                variant="outline"
                onClick={() => window.location.reload()}
              >
                {english ? "Try again" : "Reîncearcă"}
              </Button>
            </div>
          ) : !canRenderElements ? (
            <div className="text-center py-12" role="status" aria-live="polite">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-muted-foreground" />
              <p className="text-sm text-muted-foreground mt-3">
                {english
                  ? "Preparing the secure payment…"
                  : "Se pregătește plata securizată..."}
              </p>
            </div>
          ) : (
            <Elements
              key={clientSecret!}
              stripe={stripePromise!}
              options={options!}
            >
              <PaymentForm
                amount={amount}
                monthlyAmount={monthlyAmount}
                billing={billing}
                currency={currency}
                courseType={courseType as CourseType}
                registrationId={registrationId}
                monthsTotal={monthsTotal}
                sig={sig}
              />
            </Elements>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {english
            ? "Secure SSL connection · 3D Secure"
            : "Conexiune securizată SSL · 3D Secure"}
        </div>
      </div>
    </div>
  );
};

export default Checkout;
