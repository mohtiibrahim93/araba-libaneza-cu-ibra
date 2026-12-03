import { useI18n } from "@/lib/i18n";
import {
  CheckCircle2,
  MessageCircle,
  Phone,
  CreditCard,
  RotateCcw,
  Loader2,
  AlertTriangle,
  Mail,
  CalendarCheck,
} from "lucide-react";
import PaymentInstructions from "@/components/PaymentInstructions";
import type { SubmittedData } from "./types";

const WHATSAPP_URL = "https://wa.me/40763124514";

interface Props {
  data: SubmittedData;
  embedded?: boolean;
  onReset: () => void;
  /** Kids deposit only: true if the Stripe checkout redirect failed after submit. */
  depositCheckoutFailed?: boolean;
  retryingDeposit?: boolean;
  onRetryDepositCheckout?: () => void;
}

/**
 * Post-submit confirmation view.
 *
 * UX:
 *   - Private  → never shown: a private sign-up goes straight to payment.
 *   - Group    → payment instructions (no trial).
 *   - Kids     → contact-only confirmation (paid manually or via deposit redirect).
 */
const PostSubmitView = ({
  data,
  embedded,
  onReset,
  depositCheckoutFailed,
  retryingDeposit,
  onRetryDepositCheckout,
}: Props) => {
  const { t, lang } = useI18n();
  // A private sign-up never reaches this screen: RegistrationFormSection
  // takes it straight to payment. Group and kids only.
  const isGroup = data.courseType === "group";
  // Kids "pay to enroll" path: full group (not the deposit-only fallback).
  // We show payment when they were NOT redirected to the deposit checkout.
  const isKidsPay = data.courseType === "kids" && data.waitlistDeposit !== true;
  const isKidsDeposit =
    data.courseType === "kids" && data.waitlistDeposit === true;

  const showPayment = isGroup || isKidsPay;

  return (
    <section
      id={embedded ? undefined : "inscriere"}
      className={embedded ? "" : "py-20 px-6 scroll-mt-24"}
    >
      <div className={embedded ? "space-y-6" : "max-w-2xl mx-auto space-y-6"}>
        {/* Confirmation header */}
        <div className="bg-background rounded-2xl border border-border p-8 shadow-xs">
          <div className="flex items-start gap-4">
            <div className="flex-shrink-0 w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-2xl font-bold text-foreground">
                {t.mainLeadSuccessTitle}
              </h2>
              <p className="text-muted-foreground mt-1">
                {t.mainLeadSuccessDesc}
              </p>
            </div>
          </div>

          <div className="mt-6 pt-6 border-t border-border">
            <h3 className="text-sm font-semibold text-foreground mb-3">
              {t.successNextStepsTitle}
            </h3>
            <ol className="space-y-3">
              <li className="flex items-start gap-3 text-sm text-foreground">
                <span className="flex-shrink-0 w-6 h-6 rounded-full bg-muted text-xs font-semibold flex items-center justify-center text-foreground">
                  1
                </span>
                <span className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-muted-foreground" />
                  {t.successStepConfirm}
                </span>
              </li>
              {showPayment && (
                <li className="flex items-start gap-3 text-sm text-foreground">
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 text-xs font-semibold flex items-center justify-center text-primary">
                    2
                  </span>
                  <span className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-primary" />
                    {t.successStepPay}
                  </span>
                </li>
              )}
              {/* What happens after paying. The screen used to stop at "pay now"
                  and the rest of the process lived only in the confirmation
                  email, so the moment someone is deciding whether to pay is
                  exactly the moment they could not see what they get for it.
                  The last line is the one nobody can infer: silence means the
                  course runs as booked, not that something has gone wrong. */}
              {showPayment && (
                <>
                  <li className="flex items-start gap-3 text-sm text-foreground">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-muted text-xs font-semibold flex items-center justify-center text-foreground">
                      3
                    </span>
                    <span className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-muted-foreground" />
                      {t.successStepWelcome}
                    </span>
                  </li>
                  <li className="flex items-start gap-3 text-sm text-foreground">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-muted text-xs font-semibold flex items-center justify-center text-foreground">
                      4
                    </span>
                    <span className="flex items-center gap-2">
                      <CalendarCheck className="w-4 h-4 text-muted-foreground" />
                      {t.successStepChanges}
                    </span>
                  </li>
                </>
              )}
            </ol>
          </div>
        </div>

        {showPayment && !isKidsDeposit && (
          <PaymentInstructions
            courseType={data.courseType as "group" | "private" | "kids"}
            email={data.email}
            name={data.name}
            registrationId={data.registrationId}
            quantity={data.quantity}
            plan={data.groupPlan}
            inRomania={data.inRomania}
          />
        )}

        {/* Kids deposit: checkout redirect failed after submit — offer a retry instead of a dead end. */}
        {isKidsDeposit && depositCheckoutFailed && (
          <div className="bg-background rounded-2xl border border-destructive/30 p-6 sm:p-8 shadow-xs space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-destructive" />
              </div>
              <p className="text-sm text-foreground">
                {t.kidsDepositFailedDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={onRetryDepositCheckout}
              disabled={retryingDeposit}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground px-5 py-3 font-semibold shadow-xs hover:bg-primary/90 transition-colors disabled:opacity-60"
            >
              {retryingDeposit ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CreditCard className="w-4 h-4" />
              )}
              {t.kidsDepositRetryCta}
            </button>
          </div>
        )}

        {/* Utility actions */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg border border-border text-foreground hover:bg-muted transition-colors"
          >
            <MessageCircle className="w-4 h-4 text-whatsapp-brand" />
            WhatsApp
          </a>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg text-muted-foreground hover:text-foreground transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            {t.successAgain}
          </button>
        </div>
      </div>
    </section>
  );
};

export default PostSubmitView;
