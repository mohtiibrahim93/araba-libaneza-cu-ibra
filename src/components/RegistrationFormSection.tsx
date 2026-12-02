import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import NativeScheduler from "@/components/NativeScheduler";
import GdprCheckbox from "@/components/GdprCheckbox";
import {
  EARLY_START_BOX,
  bucharestDay,
  longDay,
  startsInsideWithdrawal,
} from "@/lib/earlyStart";
import { WITHDRAWAL_NOTE, newRefundRulesInForce } from "@/lib/refundRules";
import { useGroupCapacities } from "@/hooks/useGroupCapacity";
import { toast } from "sonner";
import { Loader2, MessageCircle } from "lucide-react";
import {
  trackGenerateLead,
  trackRegistrationStart,
  trackRegistrationStep,
  trackRegistrationSubmit,
  trackRegistrationValidationFailed,
} from "@/lib/tracking";
import { getRecaptchaToken } from "@/lib/recaptcha";
import TrustBand from "@/components/TrustBand";

import GroupFields from "./RegistrationForm/GroupFields";
import PrivateFields from "./RegistrationForm/PrivateFields";
import KidsFields from "./RegistrationForm/KidsFields";
import LeadFields, {
  isValidPhone,
  isValidEmail,
} from "./RegistrationForm/LeadFields";
import CapacityBanner from "./RegistrationForm/CapacityBanner";
import PostSubmitView from "./RegistrationForm/PostSubmitView";
import NotifyMeForm from "@/components/NotifyMeForm";
import type {
  CourseType,
  FormatType,
  LevelType,
  SubmittedData,
} from "./RegistrationForm/types";
import type { Cohort } from "@/lib/cohortTypes";
import type { KidsSlot } from "@/hooks/useKidsSlots";
import CheckoutEmailGate from "@/components/CheckoutEmailGate";

const WHATSAPP_URL = "https://wa.me/40763124514";

interface RegistrationFormSectionProps {
  defaultCourseType?: CourseType;
  defaultFormat?: FormatType;
  defaultLevel?: LevelType;
  /** When true, lock the course type + level to defaults (used on dedicated course pages). */
  lockSelection?: boolean;
  /**
   * When true, hide the course-type selector (the type is fixed to
   * defaultCourseType) but keep everything else — level, format, draft
   * restore — editable. Used by the homepage "Curs de grup" / "Lecții
   * private" cards so each opens a form scoped to that one course type.
   */
  lockCourseType?: boolean;
  lessonType?: "group" | "private";
  /** One group's own page: that exact group is chosen, in its language. */
  defaultCohort?: {
    id: string;
    teaching_language: "ro" | "en";
    /** YYYY-MM-DD: decides whether the early-start box is needed. */
    start_date?: string | null;
  };
  embedded?: boolean;
  onBack?: () => void;
}

export const STORAGE_KEY = "registration_form_draft";

/** Which field rejected a submit — also the value reported to analytics. */
type InvalidField =
  | "name"
  | "cohort"
  | "course_type"
  | "format"
  | "level"
  | "center"
  | "gdpr"
  | "early_start"
  | "phone"
  | "email"
  | "child_name"
  | "child_age"
  | null;

const RegistrationFormSection = ({
  defaultCourseType,
  defaultFormat,
  defaultLevel,
  lockSelection = false,
  lockCourseType = false,
  lessonType = "group",
  defaultCohort,
  embedded = false,
  onBack,
}: RegistrationFormSectionProps = {}) => {
  const { t, lang } = useI18n();
  const { get: getCapacity } = useGroupCapacities();

  const [courseType, setCourseType] = useState<CourseType | "">(
    defaultCourseType ?? "",
  );
  const [format, setFormat] = useState<FormatType | "">(defaultFormat ?? "");
  const [level, setLevel] = useState<LevelType | "">(defaultLevel ?? "A1");
  const [center, setCenter] = useState<string>("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [childName, setChildName] = useState("");
  const [childAge, setChildAge] = useState("");
  const [message, setMessage] = useState("");
  const [gdpr, setGdpr] = useState(false);
  const [formatError, setFormatError] = useState(false);
  const [centerError, setCenterError] = useState(false);
  /**
   * Which field rejected the last submit, if any.
   *
   * Only `format` and `center` used to mark themselves; the other five checks
   * fired a toast and returned. On a phone a toast that names a field you
   * cannot see is close to no error at all — you press submit, something
   * flashes, nothing on screen changes, and you leave.
   */
  const [invalidField, setInvalidField] = useState<InvalidField>(null);
  /** Submit has been attempted, so fields never blurred still show their errors. */
  const [submitAttempted, setSubmitAttempted] = useState(false);
  /** Fires registration_start once, on the first real interaction. */
  const startedRef = useRef(false);
  const [referralCode, setReferralCode] = useState("");
  const [showReferral, setShowReferral] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [privateQuantity, setPrivateQuantity] = useState<number>(1);
  // Private lessons, step 2: the details are in, now the day and time, then
  // payment. Nothing is a booking — or a lead — until the payment clears.
  const [privatePay, setPrivatePay] = useState<{
    registrationId: string;
    email: string;
    quantity: number;
    format: "online" | "physical";
  } | null>(null);
  // Which of those two the scheduler is actually showing. The heading above it
  // said "Pasul 2 din 3 — alege ziua și ora" the whole way through, including
  // on the payment screen, so the last step of a three-step flow never
  // appeared: you were paying under a heading telling you to pick a time.
  const [privatePayPhase, setPrivatePayPhase] = useState<"pick" | "pay">(
    "pick",
  );
  const [groupPlan, setGroupPlan] = useState<"monthly" | "full">("monthly");
  const [payDeposit, setPayDeposit] = useState(false);
  const [submittedData, setSubmittedData] = useState<SubmittedData | null>(
    null,
  );
  const [honeypot, setHoneypot] = useState("");
  const [cohortId, setCohortId] = useState<string | null>(
    defaultCohort?.id ?? null,
  );
  // The language the chosen class is taught in, which is not necessarily the
  // language the form was filled in. Kept so the registration records what the
  // student actually signed up for.
  const [cohortLanguage, setCohortLanguage] = useState<"ro" | "en" | null>(
    defaultCohort?.teaching_language ?? null,
  );
  // The chosen group's first day (YYYY-MM-DD). A group starting within the
  // 14-day withdrawal period is joined only with the student's request for
  // the lessons to start in that time (owner, 17 Nov 2026: "protect me from
  // free lessons"); asked here so that cash, transfer and centre payers make
  // it too, not only card payers at checkout.
  const [cohortStart, setCohortStart] = useState<string | null>(
    defaultCohort?.start_date ?? null,
  );
  const [earlyStartTicked, setEarlyStartTicked] = useState(false);
  // The database refused the sign-up because the group starts within 14 days
  // and this page did not know its start date: ask now.
  const [earlyStartForced, setEarlyStartForced] = useState(false);
  const needsEarlyStart =
    courseType === "group" &&
    !!cohortId &&
    (startsInsideWithdrawal(cohortStart) || earlyStartForced);
  const [kidsSlotId, setKidsSlotId] = useState<string | null>(null);
  const [depositCheckoutFailed, setDepositCheckoutFailed] = useState(false);
  const [retryingDeposit, setRetryingDeposit] = useState(false);
  // create-checkout requires a confirmed registration email, so the deposit
  // redirect waits behind the email-code step instead of failing with a 403.
  const [depositNeedsVerify, setDepositNeedsVerify] = useState(false);

  // Kids: in person only for now (the online option comes later, see
  // t.kidsFormatNote), whatever the child's age.
  const kidsOnlineAllowed = courseType !== "kids";

  useEffect(() => {
    if (courseType === "kids" && format === "online") setFormat("fizic");
  }, [courseType, format]);

  /* Restore draft from sessionStorage on mount */
  useEffect(() => {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    try {
      const draft = JSON.parse(raw);
      // Course-specific fields (type/level/format/plan) must only be restored
      // when the draft belongs to the SAME context this form was opened for.
      // Otherwise a leftover draft — e.g. an A2→B1 group form — repaints a form
      // opened for a different audience (the kids CTA showed the B1 group form).
      // Skip when the selection is locked (dedicated routes) or when a specific
      // course type was requested and the draft is for a different one.
      const typeMatches =
        !defaultCourseType ||
        !draft.courseType ||
        draft.courseType === defaultCourseType;
      if (!lockSelection && typeMatches) {
        if (draft.courseType) setCourseType(draft.courseType);
        if (draft.format !== undefined) setFormat(draft.format);
        if (draft.level) setLevel(draft.level);
        if (draft.center !== undefined) setCenter(draft.center);
        if (draft.childName !== undefined) setChildName(draft.childName);
        if (draft.childAge !== undefined) setChildAge(draft.childAge);
        if (draft.privateQuantity !== undefined)
          setPrivateQuantity(draft.privateQuantity);
        if (draft.groupPlan !== undefined) setGroupPlan(draft.groupPlan);
        if (draft.payDeposit !== undefined) setPayDeposit(draft.payDeposit);
      }
      // Identity fields are context-independent — safe to carry across.
      if (draft.name !== undefined) setName(draft.name);
      if (draft.phone !== undefined) setPhone(draft.phone);
      if (draft.email !== undefined) setEmail(draft.email);
      if (draft.message !== undefined) setMessage(draft.message);
      if (draft.gdpr !== undefined) setGdpr(draft.gdpr);
      if (draft.referralCode !== undefined) setReferralCode(draft.referralCode);
    } catch {
      // ignore corrupted drafts
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Save draft to sessionStorage on every field change */
  useEffect(() => {
    if (submitted) return;
    const draft = {
      courseType,
      format,
      level,
      center,
      name,
      phone,
      email,
      childName,
      childAge,
      message,
      gdpr,
      referralCode,
      privateQuantity,
      groupPlan,
      payDeposit,
    };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  }, [
    courseType,
    format,
    level,
    center,
    name,
    phone,
    email,
    childName,
    childAge,
    message,
    gdpr,
    referralCode,
    privateQuantity,
    groupPlan,
    payDeposit,
    submitted,
  ]);

  const onCourseChange = (value: CourseType) => {
    setCourseType(value);
    setFormat("");
    setCenter("");
    setPayDeposit(false);
    if (value !== "private") setPrivateQuantity(1);
    if (value !== "group") setGroupPlan("monthly");
    if (value !== "group") setCohortId(null);
    if (value !== "kids") setKidsSlotId(null);
  };

  const reset = () => {
    sessionStorage.removeItem(STORAGE_KEY);
    setCourseType("");
    setFormat("");
    setLevel("A1");
    setCenter("");
    setName("");
    setPhone("");
    setEmail("");
    setChildName("");
    setChildAge("");
    setMessage("");
    setGdpr(false);
    setSubmitted(false);
    setPrivateQuantity(1);
    setGroupPlan("monthly");
    setPayDeposit(false);
    setCohortId(null);
    setKidsSlotId(null);
    setDepositCheckoutFailed(false);
    setDepositNeedsVerify(false);
  };

  const attemptKidsDepositCheckout = async (
    regId: string,
    emailAddr: string,
    recipientName: string,
  ) => {
    try {
      const { data: ck, error: ckErr } = await supabase.functions.invoke(
        "create-checkout",
        {
          body: {
            courseType: "kids_deposit",
            email: emailAddr,
            name: recipientName,
            registrationId: regId,
          },
        },
      );
      if (ckErr) throw ckErr;
      if (!ck?.url) throw new Error("create-checkout returned no redirect URL");
      setDepositCheckoutFailed(false);
      toast.info(t.kidsWaitlistRedirect);
      window.location.href = ck.url;
    } catch (err) {
      console.error("Kids deposit checkout failed", err);
      setDepositCheckoutFailed(true);
      toast.error(t.mainLeadError);
    }
  };

  const handleRetryDepositCheckout = async () => {
    if (!submittedData) return;
    setRetryingDeposit(true);
    await attemptKidsDepositCheckout(
      submittedData.registrationId,
      submittedData.email,
      submittedData.name,
    );
    setRetryingDeposit(false);
  };

  const capacity = courseType === "kids" ? getCapacity("kids", null) : null;

  /** Note the first real interaction, so the funnel has a real starting point. */
  const noteStart = () => {
    if (startedRef.current) return;
    startedRef.current = true;
    trackRegistrationStart((courseType || "unknown") as CourseType | "unknown");
  };

  /**
   * Reject the submission and say so where the visitor is looking: mark the
   * field, scroll it into view, focus it, and record which field it was so the
   * drop-off can be read from analytics instead of guessed at.
   */
  const fail = (
    field: Exclude<InvalidField, null>,
    message: string,
    elementId?: string,
  ) => {
    setInvalidField(field);
    if (field === "format") setFormatError(true);
    if (field === "center") setCenterError(true);
    toast.error(message);
    // The early-start box and the child's two fields are not tracked fields:
    // analytics events and their values stay as they are (owner's rule).
    if (
      field !== "early_start" &&
      field !== "child_name" &&
      field !== "child_age"
    )
      trackRegistrationValidationFailed(
        field,
        (courseType || "unknown") as CourseType | "unknown",
      );
    const el = elementId ? document.getElementById(elementId) : null;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      // focus after the scroll so the browser doesn't fight the animation
      window.setTimeout(() => el.focus({ preventScroll: true }), 250);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Honeypot: silently drop bot submissions
    if (honeypot) {
      setSubmitted(true);
      return;
    }

    setFormatError(false);
    setCenterError(false);
    setInvalidField(null);
    setSubmitAttempted(true);

    if (!courseType) {
      fail("course_type", t.mainLeadErrorCourseType, "courseType");
      return;
    }
    if (!format) {
      fail(
        "format",
        courseType === "kids"
          ? t.mainLeadErrorKidsFormat
          : t.mainLeadErrorFormat,
        "format",
      );
      return;
    }
    if (courseType === "group" && !level) {
      fail("level", t.mainLeadErrorLevel, "level");
      return;
    }
    if (courseType === "group" && !cohortId) {
      fail(
        "cohort",
        lang === "en"
          ? "Choose a group before continuing."
          : "Alege o grupă înainte de a continua.",
        "cohort-selection",
      );
      return;
    }
    if (format === "fizic" && !center) {
      fail("center", t.mainLeadErrorLocation, "center");
      return;
    }
    // The child's name and age were checked only by the browser ("required"),
    // in the browser's language; the form is noValidate now, so here.
    if (courseType === "kids" && !childName.trim()) {
      fail(
        "child_name",
        lang === "en"
          ? "Fill in the child's name."
          : "Completează numele copilului.",
        "childName",
      );
      return;
    }
    if (courseType === "kids" && !childAge.trim()) {
      fail(
        "child_age",
        lang === "en"
          ? "Fill in the child's age."
          : "Completează vârsta copilului.",
        "childAge",
      );
      return;
    }
    if (!gdpr) {
      fail("gdpr", t.gdprRequired, "gdpr");
      return;
    }
    if (needsEarlyStart && !earlyStartTicked) {
      fail(
        "early_start",
        lang === "en"
          ? "Your group starts within the 14-day withdrawal period: tick the box to join it, or choose a group that starts later."
          : "Grupa ta începe în cele 14 zile de retragere: bifează căsuța ca să intri în ea sau alege o grupă care începe mai târziu.",
        "early-start",
      );
      return;
    }
    // Name, email, phone, course type and format are required on every form
    // (owner's rule, 27 October 2026); the database refuses a registration
    // without them too (migration 20261027121000_required_registration_fields).
    if (!name.trim()) {
      fail("name", t.nameRequiredError, "name");
      return;
    }
    if (!isValidPhone(phone)) {
      fail("phone", t.validPhoneError, "phone");
      return;
    }
    if (!email.trim() || !isValidEmail(email)) {
      fail("email", t.validEmailError, "email");
      return;
    }

    trackRegistrationSubmit(courseType as CourseType, { email, phone });
    setSubmitting(true);
    try {
      // reCAPTCHA v3 verification is intentionally soft: a missing token or
      // a verify-call failure lets the submission through rather than
      // blocking a real user over a script-load hiccup. This is a deliberate
      // choice, not a gap — the actual abuse gate for this endpoint is the
      // per-IP rate limit enforced server-side (see the
      // trg_registration_rate_limit trigger on the registrations table),
      // which can't be bypassed by simply omitting a reCAPTCHA token.
      const recaptchaToken = await getRecaptchaToken("registration");
      if (recaptchaToken) {
        const { data: verify, error: verifyErr } =
          await supabase.functions.invoke("verify-recaptcha", {
            body: { token: recaptchaToken },
          });
        // Block only on Google's own verdict (a low score, no error codes).
        // A broken key or Google project answers success:false with error
        // codes for everyone — October 2026: "Project … has been deleted"
        // kept every registration at step 1 — so that lets people through.
        const configProblem =
          !verify ||
          (Array.isArray(verify.errors) && verify.errors.length > 0) ||
          Boolean(verify.error);
        if (verifyErr || configProblem) {
          console.warn(
            "[registration] recaptcha unavailable, proceeding",
            verifyErr ?? verify,
          );
        } else if (verify.success === false) {
          toast.error(t.recaptchaFailed);
          setSubmitting(false);
          return;
        }
      } else {
        console.warn(
          "[registration] no recaptcha token — proceeding without verification",
        );
      }

      const id = crypto.randomUUID();
      const formType = courseType;
      const formTypeLabel =
        courseType === "group"
          ? "Grup"
          : courseType === "private"
            ? "Privat"
            : "Copii";

      const notesParts: string[] = [];
      if (courseType === "group" && level) notesParts.push(`Nivel: ${level}`);
      if (courseType === "private") {
        notesParts.push(
          `Lecții: ${privateQuantity}${privateQuantity >= 20 ? " (−15% auto)" : ""}`,
        );
      }
      if (courseType === "group") {
        notesParts.push(
          groupPlan === "full"
            ? "Plată: integrală în avans (−15%)"
            : "Plată: abonament lunar",
        );
      }
      if (courseType === "kids") {
        if (childName) notesParts.push(`Copil: ${childName}`);
        if (childAge) notesParts.push(`Vârstă: ${childAge}`);
        if (lessonType === "private") {
          notesParts.push(`Tip lecții: Private 1-la-1`);
          notesParts.push(
            `Lecții: ${privateQuantity}${privateQuantity >= 20 ? " (−15% auto)" : ""}`,
          );
        }
      }
      if (message) notesParts.push(`Message: ${message}`);
      const notes = notesParts.join(" | ") || null;

      const recipientName =
        courseType === "kids" && childName ? childName : name;
      // Persisted so create-payment-intent can charge the agreed amount
      // server-side instead of trusting a client-supplied quantity.
      // Group amounts are derived server-side from level+format (+ months for
      // the pay-in-full path), so group no longer carries a months "quantity".
      const quantity = courseType === "private" ? privateQuantity : 1;

      const { error } = await supabase.from("registrations").insert({
        id,
        form_type: formType,
        name: recipientName,
        phone,
        email: email || null,
        center: center || null,
        format,
        // The payment plan the buyer picked, read back by the payment
        // functions (embedded and hosted Stripe alike). Kids has no picker yet.
        plan: courseType === "group" ? groupPlan : "monthly",
        notes,
        child_age: courseType === "kids" ? childAge || null : null,
        level: courseType === "group" ? level || null : null,
        is_waitlist_deposit: courseType === "kids" && payDeposit,
        referral_code: referralCode.trim() || null,
        cohort_id: courseType === "group" ? cohortId : null,
        kids_slot_id: courseType === "kids" ? kidsSlotId : null,
        quantity,
        // The student's request to start inside the 14-day withdrawal period
        // (the box below). The database writes its own time over this one
        // (migration 20261117130000_early_start_on_signup).
        ...(courseType === "group" && needsEarlyStart && earlyStartTicked
          ? { early_start_requested_at: new Date().toISOString() }
          : {}),
        // Which language this student needs the class explained in. Taken from
        // the site language they filled the form in, the same way trials set
        // bookings.language. Without it an English-speaking registrant looked
        // exactly like a Romanian one, and there was nothing to notice before
        // putting them in a Romanian-language cohort.
        language: lang,
        // What they want to be taught in — taken from the class they picked, so
        // a Romanian speaker who chose the English group is recorded as such.
        // Falls back to the reading language when no cohort applies.
        teaching_language: cohortLanguage ?? lang,
        // A private purchase is not a lead until it is paid: the webhook sets
        // it to converted then. Left "incomplete", an abandoned one stays out
        // of the admin's list of real sign-ups.
        ...(courseType === "private" ? { lead_status: "incomplete" } : {}),
      });

      if (error) throw error;

      if (courseType === "private") {
        sessionStorage.removeItem(STORAGE_KEY);
        setPrivatePay({
          registrationId: id,
          email,
          quantity,
          format: format === "fizic" ? "physical" : "online",
        });
        return;
      }

      void supabase.functions.invoke("notify-registration", {
        body: { registrationId: id, email: email || "" },
      });

      trackGenerateLead(formTypeLabel, undefined, { email, phone });
      toast.success(t.mainLeadSuccess);
      setSubmittedData({
        courseType: courseType as CourseType,
        email: email || "",
        name: recipientName,
        registrationId: id,
        quantity: courseType === "kids" ? undefined : quantity,
        groupPlan: courseType === "group" ? groupPlan : undefined,
        waitlistDeposit: courseType === "kids" && payDeposit,
        cohortId: courseType === "group" ? cohortId : null,
        kidsSlotId: courseType === "kids" ? kidsSlotId : null,
        inRomania: phone.replace(/[\s\-().]/g, "").startsWith("+40"),
      });
      setSubmitted(true);
      sessionStorage.removeItem(STORAGE_KEY);

      if (courseType === "kids" && payDeposit) {
        setDepositNeedsVerify(true);
      }
    } catch (err) {
      console.error("Registration error", err);
      // The database refuses a full or closed group (it may have filled since
      // this page loaded); say so instead of a generic failure.
      const message =
        err && typeof err === "object" && "message" in err
          ? String((err as { message?: unknown }).message ?? "")
          : "";
      if (message.includes("group_full")) {
        toast.error(
          lang === "en"
            ? "This group has just filled up. Choose another group or join its waiting list."
            : "Grupa tocmai s-a ocupat. Alege altă grupă sau intră pe lista de așteptare.",
        );
      } else if (message.includes("early_start_required")) {
        setEarlyStartForced(true);
        setInvalidField("early_start");
        toast.error(
          lang === "en"
            ? "Your group starts within the 14-day withdrawal period: tick the box below to join it, or choose a group that starts later."
            : "Grupa ta începe în cele 14 zile de retragere: bifează căsuța de mai jos ca să intri în ea sau alege o grupă care începe mai târziu.",
        );
      } else if (message.includes("selected group is unavailable")) {
        toast.error(
          lang === "en"
            ? "This group is no longer open for registration. Choose another group."
            : "Grupa nu mai primește înscrieri. Alege altă grupă.",
        );
      } else {
        toast.error(t.mainLeadError);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (privatePay) {
    const en = lang === "en";
    return (
      <section className={embedded ? "space-y-4" : "py-section px-gutter"}>
        <div className={embedded ? "space-y-4" : "mx-auto max-w-3xl space-y-4"}>
          <button
            type="button"
            onClick={() => {
              setPrivatePay(null);
              setPrivatePayPhase("pick");
            }}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            ← {en ? "Change my details" : "Modifică datele"}
          </button>
          <div>
            <span className="mb-1 block text-sm font-bold uppercase tracking-[0.1em] text-foreground">
              {privatePayPhase === "pay"
                ? en
                  ? "Step 3 of 3"
                  : "Pasul 3 din 3"
                : en
                  ? "Step 2 of 3"
                  : "Pasul 2 din 3"}
            </span>
            <h3 className="font-display text-2xl font-bold text-foreground">
              {privatePayPhase === "pay"
                ? en
                  ? "Pay and confirm"
                  : "Plătește și confirmă"
                : en
                  ? "Choose the day and time"
                  : "Alege ziua și ora"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {privatePayPhase === "pay"
                ? en
                  ? "The card form is right here — we don't send you anywhere else. The lesson is booked the moment the payment goes through."
                  : "Plătești cu cardul aici, nu te trimitem pe altă pagină. Lecția se rezervă în momentul în care trece plata."
                : en
                  ? "Then you pay, and the lesson is confirmed. Nothing is booked until the payment goes through."
                  : "Apoi plătești și lecția e confirmată. Nu se rezervă nimic până nu trece plata."}
            </p>
          </div>
          <NativeScheduler
            eventType="paid"
            registrationId={privatePay.registrationId}
            purchase={{
              quantity: privatePay.quantity,
              email: privatePay.email,
              format: privatePay.format,
            }}
            onPhaseChange={setPrivatePayPhase}
          />
        </div>
      </section>
    );
  }

  if (submitted && submittedData && depositNeedsVerify) {
    return (
      <section className={embedded ? "" : "py-20 px-6 scroll-mt-24"}>
        <div className={embedded ? "" : "max-w-2xl mx-auto"}>
          <CheckoutEmailGate
            email={submittedData.email}
            english={lang === "en"}
            onVerified={() => {
              setDepositNeedsVerify(false);
              void attemptKidsDepositCheckout(
                submittedData.registrationId,
                submittedData.email,
                submittedData.name,
              );
            }}
          />
        </div>
      </section>
    );
  }

  if (submitted && submittedData) {
    return (
      <PostSubmitView
        data={submittedData}
        embedded={embedded}
        onReset={reset}
        depositCheckoutFailed={depositCheckoutFailed}
        retryingDeposit={retryingDeposit}
        onRetryDepositCheckout={handleRetryDepositCheckout}
      />
    );
  }

  return (
    <section
      id={embedded ? undefined : "inscriere"}
      className={embedded ? "" : "py-20 px-6 scroll-mt-24"}
    >
      <div className={embedded ? "" : "max-w-2xl mx-auto"}>
        {!embedded && (
          <div className="text-center mb-10">
            <h2 className="font-display text-display-lg font-bold tracking-tight text-foreground mb-3">
              {t.mainLeadTitle}
            </h2>
            <p className="text-muted-foreground">{t.mainLeadDesc}</p>
          </div>
        )}
        {embedded && onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            ← {t.navCourses}
          </button>
        )}

        {/* noValidate: every check is the form's own, said in the page's
            language under the field. With the browser's validation on, an
            empty field got the browser's "Please fill out this field" bubble,
            in the browser's language, before any of them ran (QA, 28 Nov
            2026). */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className={
            embedded
              ? "space-y-5"
              : "bg-card rounded-3xl border border-[#E7E1D6] p-6 sm:p-8 space-y-5 dark:border-border"
          }
        >
          {/* Honeypot — hidden from real users, attractive to bots */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            aria-hidden="true"
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            style={{ display: "none" }}
          />

          {/* The form in three labelled parts — the course, your details, then
              confirm — so a long form reads as a few short steps. Layout
              only: every field and rule below is unchanged. */}
          <StepHeading n={1} title={lang === "en" ? "Your course" : "Cursul"} />

          {/* Course type */}
          {(lockSelection || lockCourseType) && courseType ? null : (
            <div className="space-y-2">
              <Label htmlFor="courseType">{t.mainLeadCourseTypeLabel} *</Label>
              <Select
                value={courseType}
                onValueChange={(v) => {
                  noteStart();
                  setInvalidField(null);
                  trackRegistrationStep("course_type", v as CourseType, v);
                  onCourseChange(v as CourseType);
                }}
              >
                <SelectTrigger
                  id="courseType"
                  aria-invalid={invalidField === "course_type" || undefined}
                  className={
                    invalidField === "course_type"
                      ? "border-destructive focus:ring-destructive"
                      : ""
                  }
                >
                  <SelectValue placeholder={t.mainLeadCourseTypePlaceholder} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="group">{t.mainLeadCourseGroup}</SelectItem>
                  <SelectItem value="private">
                    {t.mainLeadCoursePrivate}
                  </SelectItem>
                  <SelectItem value="kids">{t.mainLeadCourseKids}</SelectItem>
                </SelectContent>
              </Select>
              {invalidField === "course_type" && (
                <p className="text-xs text-destructive">
                  {t.mainLeadErrorCourseType}
                </p>
              )}
            </div>
          )}

          {/* The kids' course is not open yet (owner, 27 October 2026): no
              sign-up and no deposit, only "notify me" -- shown below the
              form, since it is a form of its own. */}
          {!kidsCourseClosed(courseType) && (
            <>
              {/* Format */}
              {courseType && (
                <div className="space-y-2">
                  <Label htmlFor="format">{t.labelFormat} *</Label>
                  <Select
                    value={format}
                    onValueChange={(v) => {
                      noteStart();
                      setFormat(v as FormatType);
                      setCohortId(null);
                      setFormatError(false);
                      setInvalidField(null);
                      trackRegistrationStep(
                        "format",
                        (courseType || "unknown") as CourseType | "unknown",
                        v,
                      );
                    }}
                  >
                    <SelectTrigger
                      id="format"
                      aria-invalid={formatError || undefined}
                      className={
                        formatError
                          ? "border-destructive focus:ring-destructive"
                          : ""
                      }
                    >
                      <SelectValue placeholder={t.labelFormat} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="fizic">
                        {t.privateFormatPhysical}
                      </SelectItem>
                      {kidsOnlineAllowed && (
                        <SelectItem value="online">
                          {t.privateFormatOnline}
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  {formatError && (
                    <p className="text-xs text-destructive">
                      {courseType === "kids"
                        ? t.mainLeadErrorKidsFormat
                        : t.mainLeadErrorFormat}
                    </p>
                  )}
                  {courseType === "kids" && (
                    <p className="text-xs text-muted-foreground">
                      {t.kidsFormatNote}
                    </p>
                  )}
                </div>
              )}

              {/* Group: level + months */}
              {courseType === "group" && (
                <GroupFields
                  level={level}
                  onLevelChange={(lvl) => {
                    noteStart();
                    setInvalidField(null);
                    trackRegistrationStep("level", "group", lvl);
                    setLevel(lvl);
                    setCohortId(null);
                  }}
                  levelError={invalidField === "level"}
                  format={format}
                  groupPlan={groupPlan}
                  onGroupPlanChange={setGroupPlan}
                  cohortError={invalidField === "cohort"}
                  cohortId={cohortId}
                  onCohortChange={(c) => {
                    setCohortId(c?.id ?? null);
                    setCohortLanguage(c?.teaching_language ?? null);
                    setCohortStart(c?.start_date ?? null);
                    setEarlyStartTicked(false);
                    setEarlyStartForced(false);
                  }}
                  locked={lockSelection && !!defaultLevel}
                />
              )}

              {/* Private: quantity */}
              {courseType === "private" && (
                <PrivateFields
                  privateQuantity={privateQuantity}
                  onPrivateQuantityChange={setPrivateQuantity}
                  format={format || "online"}
                />
              )}

              {/* Center for physical */}
              {format === "fizic" && (
                <div className="space-y-2">
                  <Label htmlFor="center">{t.mainLeadLocationLabel} *</Label>
                  <Select
                    value={center}
                    onValueChange={(v) => {
                      setCenter(v);
                      setCenterError(false);
                    }}
                  >
                    <SelectTrigger
                      id="center"
                      aria-invalid={centerError || undefined}
                      className={
                        centerError
                          ? "border-destructive focus:ring-destructive"
                          : ""
                      }
                    >
                      <SelectValue
                        placeholder={t.mainLeadLocationPlaceholder}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Bucuresti - Centru (Raduga)">
                        {t.mainLeadLocationBucharestCentru}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {centerError && (
                    <p className="text-xs text-destructive">
                      {t.mainLeadErrorLocation}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {t.mainLeadLocationHelp}
                  </p>
                </div>
              )}

              {/* Online info */}
              {format === "online" && (
                <div className="rounded-xl border border-brand-green/25 bg-brand-green/5 px-4 py-3">
                  <p className="text-sm font-semibold text-foreground">
                    {t.mainLeadOnlineInfoTitle}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t.mainLeadOnlineInfoDesc}
                  </p>
                </div>
              )}

              {/* Capacity banner: kids only. A group's seats are counted per
              cohort in the cohort picker — a level-wide total mixed the
              running groups with the ones still open and read "full" while
              the new groups had every seat free. */}
              {capacity && courseType === "kids" && (
                <CapacityBanner capacity={capacity} />
              )}

              {/* Kids: child fields + (conditional) waitlist deposit */}
              {courseType === "kids" && (
                <>
                  <KidsFields
                    childName={childName}
                    childAge={childAge}
                    payDeposit={lessonType === "private" ? false : payDeposit}
                    capacity={lessonType === "private" ? null : capacity}
                    kidsSlotId={kidsSlotId}
                    onKidsSlotChange={(s) => setKidsSlotId(s?.id ?? null)}
                    onChildNameChange={setChildName}
                    onChildAgeChange={setChildAge}
                    onPayDepositChange={setPayDeposit}
                    showErrors={submitAttempted}
                  />
                  {lessonType === "private" && (
                    <PrivateFields
                      privateQuantity={privateQuantity}
                      onPrivateQuantityChange={setPrivateQuantity}
                      format="online"
                      basePriceOnline={150}
                    />
                  )}
                </>
              )}

              <StepHeading
                n={2}
                title={lang === "en" ? "Your details" : "Datele tale"}
              />

              {/* Contact + message */}
              <LeadFields
                showErrors={submitAttempted}
                courseType={courseType}
                name={name}
                phone={phone}
                email={email}
                message={message}
                onNameChange={setName}
                onPhoneChange={setPhone}
                onEmailChange={setEmail}
                onMessageChange={setMessage}
              />

              <StepHeading
                n={3}
                title={lang === "en" ? "Confirm" : "Confirmă"}
              />

              <p className="text-xs text-muted-foreground">
                {courseType === "private"
                  ? lang === "en"
                    ? "Next you choose the day and time, then you pay. The lesson is confirmed once paid, and Ibra writes to introduce himself."
                    : "Urmează să alegi ziua și ora, apoi plătești. Lecția e confirmată după plată, iar Ibra îți scrie ca să se prezinte."
                  : courseType === "group"
                    ? lang === "en"
                      ? "After sending, you pay online: the payment confirms your place in the group. Ibra then writes to you on WhatsApp to introduce himself."
                      : "După trimitere plătești online: plata îți confirmă locul în grupă. Apoi Ibra îți scrie pe WhatsApp ca să se prezinte."
                    : t.mainLeadCallbackNote}
              </p>

              {needsEarlyStart && (
                <div
                  id="early-start"
                  className={`space-y-2 rounded-lg border p-4 ${
                    invalidField === "early_start"
                      ? "border-destructive"
                      : "border-border"
                  }`}
                >
                  <p className="text-sm text-muted-foreground">
                    {cohortStart
                      ? lang === "en"
                        ? `Your group ${cohortStart <= bucharestDay() ? "started" : "starts"} on ${longDay(cohortStart, "en")}, within the 14 days in which you can withdraw from the contract (Terms, section 4). To join it, tick the box. If you would rather not, choose a group that starts later.`
                        : `Grupa ta ${cohortStart <= bucharestDay() ? "a început" : "începe"} pe ${longDay(cohortStart, "ro")}, în cele 14 zile în care te poți retrage din contract (Termeni, secțiunea 4). Ca să intri în ea, bifează căsuța. Dacă nu vrei, alege o grupă care începe mai târziu.`
                      : lang === "en"
                        ? "Your group starts within the 14 days in which you can withdraw from the contract (Terms, section 4). To join it, tick the box. If you would rather not, choose a group that starts later."
                        : "Grupa ta începe în cele 14 zile în care te poți retrage din contract (Termeni, secțiunea 4). Ca să intri în ea, bifează căsuța. Dacă nu vrei, alege o grupă care începe mai târziu."}
                  </p>
                  <label className="flex items-start gap-3 text-sm text-foreground">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0"
                      checked={earlyStartTicked}
                      onChange={(e) => {
                        setEarlyStartTicked(e.target.checked);
                        if (e.target.checked) setInvalidField(null);
                      }}
                    />
                    <span>{EARLY_START_BOX[lang === "en" ? "en" : "ro"]}</span>
                  </label>
                </div>
              )}

              {/* The right of withdrawal, said before the sign-up is sent
                  (Terms, section 4); the confirmation email repeats it. */}
              {courseType && newRefundRulesInForce() && (
                <p
                  className="text-xs text-muted-foreground"
                  data-withdrawal-note
                >
                  {WITHDRAWAL_NOTE.text[lang === "en" ? "en" : "ro"]}{" "}
                  <a
                    href={WITHDRAWAL_NOTE.href[lang === "en" ? "en" : "ro"]}
                    target="_blank"
                    rel="noopener"
                    className="underline hover:text-foreground"
                  >
                    {WITHDRAWAL_NOTE.link[lang === "en" ? "en" : "ro"]}
                  </a>
                  .
                </p>
              )}

              <GdprCheckbox
                checked={gdpr}
                onCheckedChange={(v) => {
                  setGdpr(v);
                  if (v) setInvalidField(null);
                }}
                error={invalidField === "gdpr" ? t.gdprRequired : undefined}
              />

              {/* The referral code is for the few who have one, so it opens on
              request instead of being a field everyone has to read past. */}
              {showReferral || referralCode ? (
                <div className="space-y-1.5">
                  <Label
                    htmlFor="referralCode"
                    className="text-sm text-muted-foreground font-normal"
                  >
                    {t.referralCodeLabel}
                  </Label>
                  <Input
                    id="referralCode"
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value)}
                    placeholder={t.referralCodePlaceholder}
                    maxLength={64}
                    autoComplete="off"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowReferral(true)}
                  className="text-sm font-medium text-brand-green hover:underline underline-offset-4"
                >
                  {t.referralCodePlaceholder}
                </button>
              )}

              <Button
                type="submit"
                className="w-full h-12 rounded-xl text-base font-semibold"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    {t.groupSubmitting}
                  </>
                ) : courseType === "private" ? (
                  lang === "en" ? (
                    "Continue: choose the day and time →"
                  ) : (
                    "Continuă: alege ziua și ora →"
                  )
                ) : courseType === "group" ? (
                  lang === "en" ? (
                    "Send and continue to payment →"
                  ) : (
                    "Trimite și continuă la plată →"
                  )
                ) : (
                  t.mainLeadSubmit
                )}
              </Button>

              <div className="text-center">
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  {t.ctaButton}
                </a>
              </div>
            </>
          )}
        </form>

        {courseType === "kids" && (
          <div className="mt-5 rounded-3xl border border-dashed border-border bg-muted/20 p-6 sm:p-8">
            <h3 className="mb-2 text-lg font-bold text-foreground">
              {lang === "en"
                ? "Kids' courses are not open yet"
                : "Cursurile pentru copii nu sunt încă deschise"}
            </h3>
            <p className="mb-4 text-sm text-muted-foreground">
              {lang === "en"
                ? "In person only, at the centre in Bucharest, for children aged 6–11. Groups of up to 6 children, 60-minute lessons, up to 8 lessons a month. Leave your details and we'll let you know when they start."
                : "Doar fizic, la centru, în București, pentru copii de 6–11 ani. Grupe de maximum 6 copii, lecții de 60 de minute, maximum 8 lecții pe lună. Lasă-ne datele și te anunțăm când pornesc."}
            </p>
            <NotifyMeForm
              context="kids_group"
              label={
                lang === "en"
                  ? "Kids' courses (ages 6–11)"
                  : "Cursuri pentru copii (6–11 ani)"
              }
            />
          </div>
        )}

        {!submitted && <TrustBand />}
      </div>
    </section>
  );
};

/**
 * The kids' course is not open yet (owner, 27 October 2026): picking it shows
 * "notify me" instead of the sign-up. A function rather than an inline
 * comparison so the kids fields below stay type-checked for when it opens.
 */
const kidsCourseClosed = (courseType: string): boolean => courseType === "kids";

/** A numbered part of the sign-up form, in the homepage's label style. */
const StepHeading = ({ n, title }: { n: number; title: string }) => (
  <div className="flex items-center gap-3 border-t border-[#E7E1D6] pt-5 first-of-type:border-t-0 first-of-type:pt-0 dark:border-border">
    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-green text-xs font-bold text-white">
      {n}
    </span>
    <span className="text-sm font-bold uppercase tracking-[0.1em] text-foreground">
      {title}
    </span>
  </div>
);

export default RegistrationFormSection;
