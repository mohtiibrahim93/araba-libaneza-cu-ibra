import {
  lazy,
  Suspense,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { supabase } from "@/integrations/supabase/client";

import { Button } from "@/components/ui/button";
import { ToastAction } from "@/components/ui/toast";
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
import {
  Loader2,
  Trash2,
  Download,
  Users,
  CreditCard,
  Repeat,
  Gift,
  ClipboardList,
  CalendarDays,
  CalendarClock,
  GraduationCap,
  Newspaper,
  Settings,
  LineChart,
  Baby,
  ScrollText,
  Gamepad2,
  Route,
  Clock,
  HeartPulse,
  Inbox,
  Mail,
  UserPlus,
  Wallet,
  BarChart3,
  FileText,
  Languages,
  Home,
  Layers,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import AdminShell, { type AdminSection } from "@/components/admin/AdminShell";
import AdminSearch from "@/components/admin/AdminSearch";
import PersonSheet from "@/components/admin/PersonSheet";
import WeekLessons from "@/components/admin/WeekLessons";
import CohortSessionsAdmin from "@/components/admin/CohortSessionsAdmin";
import CohortCalendarNames from "@/components/admin/CohortCalendarNames";
import CapacitiesAdmin from "@/components/CapacitiesAdmin";
import ManualSignupsAdmin from "@/components/ManualSignupsAdmin";
import ManualStudentForm from "@/components/admin/ManualStudentForm";
import GroupStatusQuick from "@/components/admin/GroupStatusQuick";
import CohortsAdmin from "@/components/admin/CohortsAdmin";
import CourseOverviewAdmin from "@/components/admin/CourseOverviewAdmin";
import FormingCohortsAdmin from "@/components/admin/FormingCohortsAdmin";
import PrivateLessonsAdmin from "@/components/admin/PrivateLessonsAdmin";
const BlogAdmin = lazy(() => import("@/components/admin/BlogAdmin"));
const ResourcesAdmin = lazy(() => import("@/components/admin/ResourcesAdmin"));
const PagesAdmin = lazy(() => import("@/components/admin/PagesAdmin"));
const SiteTextsAdmin = lazy(() => import("@/components/admin/SiteTextsAdmin"));
const BacklinksAdmin = lazy(() => import("@/components/admin/BacklinksAdmin"));
import CourseRequestsAdmin, {
  unreadCount,
} from "@/components/admin/CourseRequestsAdmin";
import ContactMessagesAdmin from "@/components/admin/ContactMessagesAdmin";
import BookingSettingsAdmin from "@/components/admin/BookingSettingsAdmin";
import BookingsAdmin from "@/components/BookingsAdmin";
import CalendarHealth from "@/components/admin/CalendarHealth";
import StudentJourneyAdmin from "@/components/admin/StudentJourneyAdmin";
import TrialFunnelAdmin from "@/components/admin/TrialFunnelAdmin";
const AnalyticsAdmin = lazy(() => import("@/components/admin/AnalyticsAdmin"));
import TodayAdmin, { type TodaySummary } from "@/components/admin/TodayAdmin";
import StudentProgressAdmin from "@/components/admin/StudentProgressAdmin";
import CreditsAdmin from "@/components/admin/CreditsAdmin";
import ForceDeleteDialog from "@/components/admin/ForceDeleteDialog";
import KidsSlotsAdmin from "@/components/admin/KidsSlotsAdmin";
const AuditLogAdmin = lazy(() => import("@/components/admin/AuditLogAdmin"));
const CardOverridesAdmin = lazy(
  () => import("@/components/admin/CardOverridesAdmin"),
);

/**
 * Rarely used tabs load when opened, not with the admin (audit P3 #6: the
 * admin bundle was ~840 KB). Radix mounts only the open tab.
 */
const TabLoading = () => (
  <p className="py-8 text-center text-sm text-muted-foreground">Se încarcă…</p>
);
import AdminLogin from "@/components/admin/AdminLogin";
import SettingsTab from "@/components/admin/SettingsTab";
import RegistrationFilters from "@/components/admin/RegistrationFilters";
import CourseFilters from "@/components/admin/CourseFilters";
import {
  describeRegistrationCourse,
  emptyCourseFilters,
  matchesCourseFilters,
} from "@/lib/adminCourseFilters";
import PrivateLeadStats from "@/components/admin/PrivateLeadStats";
import RegistrationsTable, {
  type CancelPreview,
  type RefundPreview,
} from "@/components/admin/RegistrationsTable";
import {
  leadSegment,
  leadSegmentLabels,
  leadStatusLabels,
  LEAD_STATUSES,
  type CourseTypeFilter,
  type LeadSegment,
  type EmailSettings,
  type LeadStatus,
  type LeadStatusFilter,
  type Registration,
} from "@/components/admin/types";
import {
  exportAllRegistrationsCsv,
  exportPrivateLeadsCsv,
  exportPrivateLeadsPdf,
} from "@/lib/adminExport";
import { adminErrorText, invokeAdmin } from "@/lib/adminAuth";
import { lovable } from "@/integrations/lovable";

const Admin = () => {
  const [authenticated, setAuthenticated] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [cancelingId, setCancelingId] = useState<string | null>(null);
  const [courseTypeFilter, setCourseTypeFilter] =
    useState<CourseTypeFilter>("all");
  const [leadStatusFilter, setLeadStatusFilter] =
    useState<LeadStatusFilter>("all");
  // Lead-uri / Cursanți / Închise. A specific status or group chosen below
  // shows everyone with it, whichever tab they belong to.
  // "all" = everyone (owner, 3 Nov 2026: "Toate statusurile" still kept only
  // the selected tab, so it never showed everyone).
  const [segment, setSegment] = useState<LeadSegment | "all">("leads");
  const [privateMessageSearch, setPrivateMessageSearch] = useState("");
  const [courseDetailsFilter, setCourseDetailsFilter] =
    useState(emptyCourseFilters);
  const [selectedGroup, setSelectedGroup] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [emailSettings, setEmailSettings] = useState<EmailSettings>({
    sender_name: "Centrul de Arabă Libaneză",
    sender_email: "noreply@centruldearabalibaneza.com",
  });
  const [savingEmailSettings, setSavingEmailSettings] = useState(false);
  const [testEmail, setTestEmail] = useState("");
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState<{
    id: string;
    status: LeadStatus;
  } | null>(null);
  const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(async () => {
    const { data, error: fnError } = await invokeAdmin({});
    if (fnError) throw fnError;
    if (data?.error) throw new Error(data.error);
    setRegistrations(data.data);
    if (data.settings) setEmailSettings(data.settings);
  }, []);

  useEffect(() => {
    let cancelled = false;
    // The user the lists were last loaded for (null: signed out or failed).
    let loadedFor: string | null = null;
    const checkSession = async (hasSession: boolean) => {
      if (!hasSession) {
        if (!cancelled) {
          setAuthenticated(false);
          setCheckingSession(false);
        }
        return;
      }
      try {
        await loadData();
        if (!cancelled) setAuthenticated(true);
        void invokeAdmin<{ unhandled?: number }>({
          action: "list_contact_messages",
        })
          .then(
            ({ data }) =>
              !cancelled && setUnhandledMessages(data?.unhandled ?? 0),
          )
          .catch(() => undefined);
        void invokeAdmin<{ data?: { status: string }[]; unread?: number }>({
          action: "list_course_requests",
        })
          .then(
            ({ data }) =>
              !cancelled &&
              setUnreadRequests(unreadCount(data?.data ?? [], data?.unread)),
          )
          .catch(() => undefined);
        void invokeAdmin<{ isOwner?: boolean }>({ action: "whoami" })
          .then(({ data }) => !cancelled && setIsOwner(data?.isOwner === true))
          .catch(() => undefined);
        // Read Google Calendar once on opening, so a lesson moved, added or
        // deleted there shows here at once rather than at the next 15-minute
        // run. In the background: the panel is usable meanwhile, and the
        // lists reload when it finishes.
        void invokeAdmin({ action: "sync_calendar" })
          .then(() => (!cancelled ? loadData() : undefined))
          .catch(() => undefined);
      } catch (err) {
        // A failed load may be tried again by the next sign-in.
        loadedFor = null;
        if (!cancelled) {
          setAuthenticated(false);
          const msg = err instanceof Error ? err.message : String(err);
          // Surface allowlist failures so the user knows why they're stuck on the login screen.
          if (/neautorizat|unauthori[sz]ed/i.test(msg)) {
            setError(
              "Contul Google folosit nu are drepturi de admin. Cere să fie adăugat în lista de administratori.",
            );
            await supabase.auth.signOut();
          } else if (/invalid jwt|401|session|token/i.test(msg)) {
            // Expired or rejected sign-in token: ask for a fresh sign-in
            // instead of leaving a blank screen.
            setError("Sesiunea a expirat. Te rugăm să te autentifici din nou.");
            await supabase.auth.signOut();
          } else {
            setError("Nu am putut încărca panoul de admin. Reîncearcă.");
          }
        }
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    };

    // Load once per signed-in user. getSession answers on opening; the auth
    // listener only reports a sign-in or sign-out after that. INITIAL_SESSION
    // repeats what getSession said and TOKEN_REFRESHED (hourly) changes
    // nothing on screen, so neither reloads the lists or re-syncs Google
    // Calendar.
    const handleSession = (
      session: { user?: { id?: string; email?: string } } | null,
    ) => {
      setAdminEmail(session?.user?.email ?? "");
      const user = session?.user?.id ?? null;
      if (user && user === loadedFor) return;
      loadedFor = user;
      checkSession(!!session);
    };
    supabase.auth.getSession().then(({ data }) => handleSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") return;
      handleSession(session);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [loadData]);

  const filteredRegistrations = useMemo(() => {
    const messageTerms = privateMessageSearch
      .trim()
      .toLocaleLowerCase("ro-RO")
      .split(/\s+/)
      .filter(Boolean);

    return registrations.filter((r) => {
      const matchesCourse =
        courseTypeFilter === "all" || r.form_type === courseTypeFilter;
      const status = (r.lead_status || "new") as LeadStatus;
      // "Toate" means every real lead. Trial forms abandoned before a slot was
      // chosen are kept as a record but stay out of the default list — they are
      // not bookings, and mixing them in is what made the admin unusable. They
      // are still one click away by selecting the "Incomplet" status.
      const matchesStatus =
        leadStatusFilter === "all"
          ? !!selectedGroup || status !== "incomplete"
          : status === leadStatusFilter;
      const matchesSegment =
        leadStatusFilter !== "all" ||
        !!selectedGroup ||
        segment === "all" ||
        leadSegment(r) === segment;
      const matchesPrivateMessage =
        messageTerms.length === 0 ||
        (r.form_type === "private" &&
          messageTerms.every((term) =>
            (r.notes || "").toLocaleLowerCase("ro-RO").includes(term),
          ));
      return (
        matchesCourse &&
        matchesStatus &&
        matchesSegment &&
        matchesPrivateMessage &&
        matchesCourseFilters(
          describeRegistrationCourse(r),
          courseDetailsFilter,
        ) &&
        (!selectedGroup || r.cohort_id === selectedGroup.id)
      );
    });
  }, [
    registrations,
    courseTypeFilter,
    leadStatusFilter,
    privateMessageSearch,
    courseDetailsFilter,
    selectedGroup,
    segment,
  ]);

  const segmentCounts = useMemo(() => {
    const counts: Record<LeadSegment | "all", number> = {
      all: 0,
      leads: 0,
      students: 0,
      closed: 0,
    };
    for (const r of registrations) {
      if ((r.lead_status || "new") === "incomplete") continue;
      counts[leadSegment(r)] += 1;
      counts.all += 1;
    }
    return counts;
  }, [registrations]);

  // How many registrations have each status, shown in the status filter.
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of registrations) {
      const st = r.lead_status || "new";
      counts[st] = (counts[st] ?? 0) + 1;
    }
    return counts;
  }, [registrations]);

  const privateLeadCounts = useMemo(() => {
    const initial = LEAD_STATUSES.reduce(
      (acc, status) => {
        acc[status] = 0;
        return acc;
      },
      { total: 0 } as Record<LeadStatus | "total", number>,
    );
    return registrations.reduce((counts, r) => {
      if (r.form_type !== "private") return counts;
      const status = (r.lead_status || "new") as LeadStatus;
      // The total is what "Lead-uri private" shows when clicked: every
      // status but incomplete, which the list hides unless chosen.
      if (status !== "incomplete") counts.total += 1;
      if (status in counts) counts[status] += 1;
      return counts;
    }, initial);
  }, [registrations]);

  const privateFilteredRegistrations = useMemo(
    () => filteredRegistrations.filter((r) => r.form_type === "private"),
    [filteredRegistrations],
  );

  // Which admin tab is open; PrivateLeadStats / stat cards can jump to "leads".
  const [activeTab, setActiveTab] = useState("today");
  // The redesign's always-there pieces: search, one person's page, and what
  // Acasă learned on load (calendar health, people waiting on a reply).
  const [searchOpen, setSearchOpen] = useState(false);
  // Bumped when a group's calendar name changes, so the lessons panel re-reads.
  const [calendarNamesVersion, setCalendarNamesVersion] = useState(0);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  const [personId, setPersonId] = useState<string | null>(null);
  const [calendarOk, setCalendarOk] = useState<boolean | null>(null);
  const [peopleToDo, setPeopleToDo] = useState(0);
  // Contact-form messages nobody has marked "Rezolvat" yet (badge on "Mesaje").
  const [unhandledMessages, setUnhandledMessages] = useState(0);
  // Waiting-list requests nobody has looked at yet, status 'new' (badge on
  // "Cereri de curs").
  const [unreadRequests, setUnreadRequests] = useState(0);
  const reloadRegistrations = useCallback(() => {
    void loadData().catch(() => undefined);
  }, [loadData]);
  const onTodayLoaded = useCallback((s: TodaySummary) => {
    setCalendarOk(s.calendarOk);
    setPeopleToDo(s.peopleToDo);
  }, []);

  const newLast7 = useMemo(() => {
    const since = Date.now() - 7 * 86_400_000;
    const recent = registrations.filter(
      (r) =>
        Date.parse(r.created_at) >= since &&
        (r.lead_status || "new") !== "incomplete",
    );
    return {
      total: recent.length,
      trials: recent.filter((r) => r.form_type === "trial").length,
    };
  }, [registrations]);

  const stats = useMemo(() => {
    const incomplete = registrations.filter(
      (r) => (r.lead_status || "new") === "incomplete",
    ).length;
    const total = registrations.length - incomplete;
    return { total, incomplete };
  }, [registrations]);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: window.location.origin + "/admin",
      });
      if (result.error) {
        setError("Eroare la autentificare. Încearcă din nou.");
        setLoading(false);
      }
      // On success, onAuthStateChange (registered above) picks up the new
      // session and calls loadData(); if the account isn't in the
      // ADMIN_EMAILS allowlist, loadData() will fail and authenticated stays false.
    } catch {
      setError("Eroare la autentificare. Încearcă din nou.");
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setAuthenticated(false);
    setRegistrations([]);
    setSelected(new Set());
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    const filteredIds = filteredRegistrations.map((r) => r.id);
    const allFilteredSelected =
      filteredIds.length > 0 && filteredIds.every((id) => selected.has(id));
    setSelected(allFilteredSelected ? new Set() : new Set(filteredIds));
  };

  const [isOwner, setIsOwner] = useState(false);
  const handleDelete = async (force = false) => {
    if (selected.size === 0) return;
    setDeleting(true);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "delete",
        ids: Array.from(selected),
        force,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      await loadData();
      const deleted =
        typeof data?.deleted === "number" ? data.deleted : selected.size;
      const blocked = typeof data?.blocked === "number" ? data.blocked : 0;
      toast({
        title: `${deleted} șters${deleted === 1 ? "ă" : "e"}`,
        description:
          blocked > 0
            ? `${blocked} au primit bani și nu pot fi șterse — folosește „Anonimizează" (păstrează banii, șterge datele personale).`
            : undefined,
        variant: blocked > 0 ? "destructive" : undefined,
      });
      setSelected(new Set());
    } catch (err) {
      // The server says why (owner only, Google refused, credits left…).
      const message = await adminErrorText(err);
      toast({
        title: "Eroare la ștergere",
        description: message ?? undefined,
        variant: "destructive",
      });
      // A failure after the delete itself (credits left) changed the list.
      void loadData().catch(() => undefined);
    } finally {
      setDeleting(false);
    }
  };

  const [anonymizing, setAnonymizing] = useState(false);
  const handleAnonymize = async () => {
    if (selected.size === 0) return;
    setAnonymizing(true);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "anonymize",
        ids: Array.from(selected),
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      await loadData();
      toast({
        title: `${data?.anonymized ?? 0} înscrieri anonimizate`,
        description:
          "Datele personale au fost șterse; plățile și istoricul rămân.",
      });
      setSelected(new Set());
    } catch (err) {
      toast({
        title: "Eroare la anonimizare",
        description: (await adminErrorText(err)) ?? undefined,
        variant: "destructive",
      });
    } finally {
      setAnonymizing(false);
    }
  };

  /**
   * What the published policy returns, before anything is charged back.
   * `lessonsTaken` is the owner's input: the lessons already delivered are not
   * refundable, and nothing in the system knows how many those are.
   */
  const previewRefund = useCallback(
    async (id: string, lessonsTaken: number) => {
      const { data, error: fnError } = await invokeAdmin({
        action: "preview_refund",
        id,
        lessons_taken: lessonsTaken,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      return data.data as RefundPreview;
    },
    [],
  );

  const handleRefund = async (
    id: string,
    reason: string,
    lessonsTaken: number,
  ) => {
    setRefundingId(id);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "refund",
        id,
        refund_reason: reason || null,
        lessons_taken: lessonsTaken,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      setRegistrations((prev) =>
        prev.map((r) => (r.id === id ? { ...r, ...data.data } : r)),
      );
      toast({
        title: "Rambursare procesată",
        description: data?.refund_label
          ? `S-au returnat ${data.refund_label} conform politicii.`
          : undefined,
      });
    } catch (err) {
      toast({
        title: "Rambursare eșuată",
        description: (await adminErrorText(err)) ?? undefined,
        variant: "destructive",
      });
    } finally {
      setRefundingId(null);
    }
  };

  const previewCancelSubscription = async (id: string) => {
    const { data, error: fnError } = await invokeAdmin({
      action: "preview_cancel_subscription",
      id,
    });
    if (fnError) throw fnError;
    if (data?.error) throw new Error(data.error);
    return data.data as CancelPreview;
  };

  const handleCancelSubscription = async (id: string) => {
    setCancelingId(id);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "cancel_subscription",
        id,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      setRegistrations((prev) =>
        prev.map((r) => (r.id === id ? { ...r, ...data.data } : r)),
      );
      const refunded =
        typeof data.refund_amount === "number" ? data.refund_amount : 0;
      toast({
        title: "Abonament anulat",
        description: data.refund_failed
          ? `Lunile viitoare sunt oprite, dar rambursarea a eșuat${refunded > 0 ? ` (rambursat doar ${(refunded / 100).toLocaleString("ro-RO")} lei)` : ""}. Fă rambursarea manual din Stripe.`
          : refunded > 0
            ? `Lunile viitoare sunt oprite. Rambursat ${(refunded / 100).toLocaleString("ro-RO")} lei.`
            : "Lunile viitoare sunt oprite. Fără rambursare.",
        ...(data.refund_failed ? { variant: "destructive" as const } : {}),
      });
    } catch (err) {
      toast({
        title: "Anulare eșuată",
        description: (await adminErrorText(err)) ?? undefined,
        variant: "destructive",
      });
    } finally {
      setCancelingId(null);
    }
  };

  const handleStatusChange = async (id: string, leadStatus: LeadStatus) => {
    const previous = registrations;
    const previousLead = registrations.find((r) => r.id === id);
    const previousStatus = previousLead?.lead_status || "new";
    if (previousStatus === leadStatus) return;

    if (undoTimeoutRef.current) {
      clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }

    setUpdatingStatus({ id, status: leadStatus });
    setRegistrations((current) =>
      current.map((r) => (r.id === id ? { ...r, lead_status: leadStatus } : r)),
    );

    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "update_status",
        id,
        lead_status: leadStatus,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);

      const undoToast = toast({
        title: `Status schimbat în ${leadStatusLabels[leadStatus]}`,
        description: "Poți reveni la statusul anterior pentru câteva secunde.",
        action: (
          <ToastAction
            altText="Anulează schimbarea de status"
            onClick={async () => {
              if (undoTimeoutRef.current) {
                clearTimeout(undoTimeoutRef.current);
                undoTimeoutRef.current = null;
              }
              setUpdatingStatus({ id, status: previousStatus });
              setRegistrations((current) =>
                current.map((r) =>
                  r.id === id ? { ...r, lead_status: previousStatus } : r,
                ),
              );
              try {
                const { data: undoData, error: undoFnError } =
                  await invokeAdmin({
                    action: "update_status",
                    id,
                    lead_status: previousStatus,
                  });
                if (undoFnError) throw undoFnError;
                if (undoData?.error) throw new Error(undoData.error);
                undoToast.dismiss();
              } catch {
                setRegistrations((current) =>
                  current.map((r) =>
                    r.id === id ? { ...r, lead_status: leadStatus } : r,
                  ),
                );
                toast({
                  title: "Undo nu a putut fi aplicat",
                  variant: "destructive",
                });
              } finally {
                setUpdatingStatus(null);
              }
            }}
          >
            Undo
          </ToastAction>
        ),
      });

      undoTimeoutRef.current = setTimeout(() => {
        undoToast.dismiss();
        undoTimeoutRef.current = null;
      }, 6000);
    } catch (err) {
      setRegistrations(previous);
      toast({
        title: "Statusul nu a putut fi actualizat",
        description: (await adminErrorText(err)) ?? undefined,
        variant: "destructive",
      });
    } finally {
      setUpdatingStatus((current) =>
        current?.id === id && current.status === leadStatus ? null : current,
      );
    }
  };

  const handleEmailSettingsSubmit = async (
    e: React.FormEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    setSavingEmailSettings(true);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "update_email_settings",
        sender_name: emailSettings.sender_name,
        sender_email: emailSettings.sender_email,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      if (data?.settings) setEmailSettings(data.settings);
      toast({ title: "Setările expeditorului au fost salvate" });
    } catch {
      toast({
        title: "Setările nu au putut fi salvate",
        variant: "destructive",
      });
    } finally {
      setSavingEmailSettings(false);
    }
  };

  const handleTestEmailSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const recipient = testEmail.trim();
    if (!recipient) return;
    setSendingTestEmail(true);
    try {
      const { data, error: fnError } = await invokeAdmin({
        action: "send_test_email",
        recipient_email: recipient,
        status_url: `${window.location.origin}/private-status/exemplu`,
      });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      toast({ title: "Emailul de test a fost trimis" });
    } catch {
      toast({
        title: "Emailul de test nu a putut fi trimis",
        variant: "destructive",
      });
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleExport = useCallback(
    () =>
      exportAllRegistrationsCsv(
        filteredRegistrations,
        courseTypeFilter,
        leadStatusFilter,
      ),
    [filteredRegistrations, courseTypeFilter, leadStatusFilter],
  );

  const handlePrivateCsvExport = useCallback(
    () =>
      exportPrivateLeadsCsv(
        privateFilteredRegistrations,
        leadStatusFilter,
        privateMessageSearch,
      ),
    [privateFilteredRegistrations, leadStatusFilter, privateMessageSearch],
  );

  const handlePrivatePdfExport = useCallback(
    () =>
      exportPrivateLeadsPdf(
        privateFilteredRegistrations,
        leadStatusFilter,
        privateMessageSearch,
      ),
    [privateFilteredRegistrations, leadStatusFilter, privateMessageSearch],
  );

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <AdminLogin
        loading={loading}
        error={error}
        onGoogleSignIn={handleGoogleSignIn}
      />
    );
  }

  /**
   * The eight places (October 2026 redesign, drawn in Claude Design; "Lecții
   * private" added since). Twenty-five screens, grouped by what you are
   * doing — people, the week, groups, private lessons, numbers, the site,
   * settings — and each
   * place shows its screens as tabs along the top. Acasă (was "Azi") is the
   * home screen: a worklist rather than all-time totals, which Rapoarte has.
   *
   * Every `value` here is matched by a <TabsContent value="..."> below. Renaming
   * one without the other makes a section unreachable with no error anywhere,
   * which is what src/test/admin-nav-reachable.test.ts exists to catch.
   */
  const sections: AdminSection[] = [
    {
      id: "home",
      label: "Acasă",
      icon: Home,
      primary: true,
      items: [
        {
          value: "today",
          label: "Acasă",
          icon: Home,
          hint: "Ce are nevoie de tine azi. Cifrele pe perioade sunt în Rapoarte.",
        },
      ],
    },
    {
      id: "people",
      label: "Cursanți",
      icon: Users,
      primary: true,
      badge: peopleToDo,
      items: [
        {
          value: "leads",
          label: "Înscrieri",
          icon: ClipboardList,
          badge: stats.total,
          hint: "Toate cererile și plățile. Apasă pe un nume pentru fișa lui.",
        },
        {
          value: "journey",
          label: "Parcurs",
          icon: Route,
          hint: "De la prima cerere până la înscriere",
        },
        {
          value: "student-progress",
          label: "Cu cont Yalla",
          icon: Gamepad2,
          hint: "Testul de nivel și progresul din joc",
        },
        {
          value: "course-requests",
          label: "Cereri de curs",
          icon: Inbox,
          badge: unreadRequests,
          hint: "Cereri pentru grupe care nu există încă",
        },
        {
          value: "messages",
          label: "Mesaje",
          icon: Mail,
          badge: unhandledMessages,
          hint: "Mesajele din formularul de contact și starea emailurilor",
        },
        {
          value: "manual-signups",
          label: "Înscrieri externe",
          icon: UserPlus,
          hint: "Cursanți veniți din afara site-ului",
        },
        {
          value: "credits",
          label: "Credite",
          icon: Wallet,
          hint: "Creditul fiecărui cursant: cât, de unde, până când",
        },
      ],
    },
    {
      id: "schedule",
      label: "Program",
      icon: CalendarDays,
      primary: true,
      items: [
        {
          value: "week",
          label: "Săptămâna",
          icon: CalendarDays,
          hint: "Lecțiile rezervate, pe zile și ore",
        },
        {
          value: "bookings",
          label: "Toate lecțiile",
          icon: ClipboardList,
          hint: "Rezervările cursanților",
        },
        {
          value: "availability",
          label: "Disponibilitate",
          icon: Clock,
          hint: "Orele în care se pot rezerva lecții",
        },
        {
          value: "kids-slots",
          label: "Sloturi copii",
          icon: Baby,
          hint: "Intervalele pentru cursurile de copii",
        },
        {
          value: "calendar-health",
          label: "Sănătate calendar",
          icon: HeartPulse,
          hint: "Sincronizarea cu Google Calendar",
        },
      ],
    },
    {
      id: "groups",
      label: "Grupe",
      icon: Layers,
      primary: true,
      items: [
        {
          value: "cohorts",
          label: "Grupele",
          icon: GraduationCap,
          hint: "Fiecare grupă, programul și starea ei",
        },
        {
          value: "capacities",
          label: "Capacități",
          icon: Users,
          hint: "Minim și maxim de locuri pe grupă",
        },
      ],
    },
    {
      id: "private",
      label: "Lecții private",
      icon: CalendarClock,
      primary: true,
      items: [
        {
          value: "private-lessons",
          label: "Înscrieri și lecții",
          icon: CalendarClock,
          hint: "Online și în persoană, de pe site sau adăugate manual",
        },
      ],
    },
    {
      id: "reports",
      label: "Rapoarte",
      icon: BarChart3,
      items: [
        {
          value: "analytics",
          label: "Analiză",
          icon: BarChart3,
          hint: "Cifrele tale pe o perioadă aleasă. Restul panoului numără tot timpul.",
        },
      ],
    },
    {
      id: "site",
      label: "Site",
      icon: Newspaper,
      secondary: true,
      items: [
        {
          value: "blog",
          label: "Blog",
          icon: Newspaper,
          hint: "Articolele de pe site",
        },
        {
          value: "resources",
          label: "Resurse",
          icon: FileText,
          hint: "Materiale descărcabile",
        },
        {
          value: "pages",
          label: "Pagini",
          icon: FileText,
          hint: "Texte și SEO pe pagini",
        },
        {
          value: "site-texts",
          label: "Texte site",
          icon: Languages,
          hint: "Toate textele afișate pe site",
        },
        {
          value: "card-overrides",
          label: "Cartonașe joc",
          icon: Gamepad2,
          hint: "Corecturile pe cartonașele din joc",
        },
        {
          value: "seo",
          label: "SEO",
          icon: LineChart,
          hint: "Backlink-uri și sănătatea domeniului",
        },
      ],
    },
    {
      id: "settings",
      label: "Setări",
      icon: Settings,
      secondary: true,
      items: [
        {
          value: "settings",
          label: "Setări",
          icon: Settings,
          hint: "Email, plăți și cont",
        },
        {
          value: "audit-log",
          label: "Jurnal",
          icon: ScrollText,
          hint: "Cine a șters, anonimizat sau rambursat. Doar de citit.",
        },
      ],
    },
  ];

  const person = personId
    ? (registrations.find((r) => r.id === personId) ?? null)
    : null;

  const showGroupRegistrations = (id: string, name: string) => {
    setSelectedGroup({ id, name });
    setCourseTypeFilter("all");
    setLeadStatusFilter("all");
    setPrivateMessageSearch("");
    setCourseDetailsFilter(emptyCourseFilters());
    setActiveTab("leads");
  };

  return (
    <AdminShell
      sections={sections}
      active={activeTab}
      onChange={setActiveTab}
      adminEmail={adminEmail}
      onLogout={handleLogout}
      calendarOk={calendarOk}
      onSearch={openSearch}
      onAddExternal={() => setActiveTab("manual-signups")}
    >
      <AdminSearch
        open={searchOpen}
        onOpenChange={setSearchOpen}
        registrations={registrations}
        onPick={setPersonId}
      />
      <PersonSheet
        person={person}
        onChanged={() =>
          void loadData().catch(() =>
            toast({
              title: "Contact salvat; reîncarcă lista pentru datele noi.",
              variant: "destructive",
            }),
          )
        }
        onClose={() => setPersonId(null)}
        onStatusChange={handleStatusChange}
        updating={!!person && updatingStatus?.id === person.id}
        onShowInTable={() => {
          setSelectedGroup(null);
          setCourseTypeFilter("all");
          setLeadStatusFilter(
            person?.lead_status === "incomplete" ? "incomplete" : "all",
          );
          if (person) setSegment(leadSegment(person));
          setPrivateMessageSearch("");
          setCourseDetailsFilter(emptyCourseFilters());
          setPersonId(null);
          setActiveTab("leads");
        }}
      />
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        {/* ── Acasă: lista de lucru (cine așteaptă un răspuns sau o plată) ── */}
        <TabsContent value="today" className="mt-0 space-y-6">
          <TodayAdmin
            onGoToLeads={() => setActiveTab("leads")}
            onOpenPerson={setPersonId}
            onGo={setActiveTab}
            newLast7={newLast7}
            onLoaded={onTodayLoaded}
            onChanged={reloadRegistrations}
          />
        </TabsContent>

        {/* ── Parcurs: de la prima cerere până la înscriere ─────────────── */}
        <TabsContent value="journey" className="mt-0 space-y-6">
          <StudentJourneyAdmin />
          <TrialFunnelAdmin />
        </TabsContent>

        {/* ── Credite: lecții rămase de la anulări ─────────────────────── */}
        <TabsContent value="credits" className="mt-0 space-y-6">
          <CreditsAdmin />
        </TabsContent>
        {/* ── Elevi cu cont: test de nivel + progres din joc ─────────────── */}
        <TabsContent value="student-progress" className="mt-0 space-y-6">
          <StudentProgressAdmin />
        </TabsContent>

        {/* ── Analiză: aceleași date, dar pe o perioadă ────────────────── */}
        <TabsContent value="analytics" className="mt-0">
          <Suspense fallback={<TabLoading />}>
            <AnalyticsAdmin />
          </Suspense>
        </TabsContent>

        {/* ── Înscrieri: filtre + tabel + export ───────────────────────── */}
        <TabsContent value="leads" className="mt-0 space-y-4">
          {/* The private-lead status counts, above the table they filter —
                clicking one sets the filter below rather than navigating. */}
          <PrivateLeadStats
            counts={privateLeadCounts}
            onSelect={(status) => {
              setSelectedGroup(null);
              setCourseTypeFilter("private");
              setLeadStatusFilter(status === "all" ? "all" : status);
              // Every tab, so the list holds exactly the rows the card counts.
              setSegment("all");
            }}
          />
          <div
            role="tablist"
            aria-label="Înscrieri"
            className="flex flex-wrap gap-2"
          >
            {(
              ["all", ...Object.keys(leadSegmentLabels)] as (
                LeadSegment | "all"
              )[]
            ).map((key) => {
              const active =
                leadStatusFilter === "all" && !selectedGroup && segment === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSegment(key);
                    setLeadStatusFilter("all");
                    setSelectedGroup(null);
                  }}
                  className={`min-h-10 rounded-full border px-4 text-sm font-semibold transition-colors ${active ? "border-brand-green bg-brand-green text-white" : "border-border hover:border-brand-green/60"}`}
                >
                  {key === "all" ? "Toate" : leadSegmentLabels[key]} ·{" "}
                  {segmentCounts[key]}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-foreground">
              Înscrieri{" "}
              <span className="text-muted-foreground font-normal">
                ({filteredRegistrations.length}/
                {leadStatusFilter === "incomplete" || selectedGroup
                  ? registrations.length
                  : stats.total}
                )
              </span>
              {leadStatusFilter === "all" &&
                !selectedGroup &&
                stats.incomplete > 0 && (
                  <button
                    type="button"
                    onClick={() => setLeadStatusFilter("incomplete")}
                    className="ml-2 rounded-full border border-border px-2 py-0.5 text-xs font-normal text-muted-foreground hover:text-foreground"
                    title="Formulare începute fără interval ales — nu sunt rezervări, deci nu apar în listă"
                  >
                    +{stats.incomplete} incomplet
                    {stats.incomplete === 1 ? "" : "e"}
                  </button>
                )}
            </h2>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExport}
                disabled={filteredRegistrations.length === 0}
              >
                <Download className="w-4 h-4" />
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrivateCsvExport}
                disabled={privateFilteredRegistrations.length === 0}
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Private CSV</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrivatePdfExport}
                disabled={privateFilteredRegistrations.length === 0}
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Private PDF</span>
              </Button>
            </div>
          </div>

          <RegistrationFilters
            courseType={courseTypeFilter}
            leadStatus={leadStatusFilter}
            privateMessageSearch={privateMessageSearch}
            onCourseTypeChange={(value) => {
              setCourseTypeFilter(value);
              setSelectedGroup(null);
            }}
            onLeadStatusChange={(value) => {
              setLeadStatusFilter(value);
              // "Toate statusurile" means everyone, not "everyone in the tab".
              if (value === "all") {
                setSegment("all");
                setSelectedGroup(null);
              }
            }}
            statusCounts={statusCounts}
            onPrivateMessageSearchChange={setPrivateMessageSearch}
            onReset={() => {
              setCourseTypeFilter("all");
              setLeadStatusFilter("all");
              setPrivateMessageSearch("");
              setCourseDetailsFilter(emptyCourseFilters());
              setSelectedGroup(null);
            }}
          />

          {selectedGroup && (
            <div className="flex items-center gap-2 text-sm">
              <span>Grupă: {selectedGroup.name}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedGroup(null)}
              >
                Toate grupele
              </Button>
            </div>
          )}
          <CourseFilters
            rows={registrations.map(describeRegistrationCourse)}
            value={courseDetailsFilter}
            onChange={setCourseDetailsFilter}
          />

          {/* Floating, so ticking a row never pushes the table (and the row
              under the cursor) down next to the red Șterge. */}
          {selected.size > 0 && (
            <div className="fixed inset-x-4 bottom-4 z-40 mx-auto flex h-12 max-w-3xl items-center justify-between rounded-lg border border-border bg-background px-gutter shadow-lg">
              <span className="text-sm text-muted-foreground">
                {selected.size} selectat{selected.size > 1 ? "e" : "ă"}
              </span>
              <div className="flex items-center gap-2">
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="sm" disabled={anonymizing}>
                      {anonymizing && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      Anonimizează
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        Anonimizezi {selected.size} înscrier
                        {selected.size === 1 ? "e" : "i"}?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Numele, emailul, telefonul și notele se șterg definitiv
                        (GDPR). Plățile, statusul și istoricul rămân intacte.
                        Acțiunea nu poate fi anulată.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Anulează</AlertDialogCancel>
                      <AlertDialogAction onClick={handleAnonymize}>
                        Anonimizează definitiv
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm" disabled={deleting}>
                      {deleting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <Trash2 className="w-4 h-4" />
                      Șterge
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Confirmare ștergere</AlertDialogTitle>
                      <AlertDialogDescription>
                        Ești sigur că vrei să ștergi {selected.size} înscrier
                        {selected.size === 1 ? "e" : "i"}? Acțiunea nu poate fi
                        anulată.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Anulează</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleDelete()}>
                        Șterge definitiv
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
                {/* Owner only (whoami.isOwner; the server checks OWNER_EMAIL). */}
                {isOwner && (
                  <ForceDeleteDialog
                    count={selected.size}
                    ids={Array.from(selected)}
                    disabled={deleting}
                    deleting={deleting}
                    onConfirm={() => handleDelete(true)}
                  />
                )}
              </div>
            </div>
          )}

          {registrations.length === 0 ? (
            <p className="text-center text-muted-foreground py-12">
              Nu există înscrieri momentan.
            </p>
          ) : filteredRegistrations.length === 0 ? (
            <p className="text-center text-muted-foreground py-12">
              Nu există lead-uri pentru filtrele selectate.
            </p>
          ) : (
            <div className="bg-background rounded-xl shadow-xs">
              <RegistrationsTable
                rows={filteredRegistrations}
                selected={selected}
                updatingStatus={updatingStatus}
                refundingId={refundingId}
                cancelingId={cancelingId}
                onToggleSelect={toggleSelect}
                onToggleAll={toggleAll}
                onStatusChange={handleStatusChange}
                onRefund={handleRefund}
                onPreviewRefund={previewRefund}
                onPreviewCancel={previewCancelSubscription}
                onCancelSubscription={handleCancelSubscription}
                onOpen={setPersonId}
              />
            </div>
          )}
        </TabsContent>

        {/* ── Program: săptămâna, lecții, disponibilitate ───────────────── */}
        <TabsContent value="week" className="mt-0 space-y-6">
          <WeekLessons />
        </TabsContent>

        <TabsContent value="bookings" className="mt-0 space-y-6">
          <BookingsAdmin
            onChanged={() => {
              void loadData().catch(() =>
                toast({
                  title: "Reîncarcă înscrierile pentru datele actualizate",
                  variant: "destructive",
                }),
              );
            }}
          />
        </TabsContent>

        <TabsContent value="private-lessons" className="mt-0 space-y-6">
          <PrivateLessonsAdmin
            registrations={registrations}
            onOpen={setPersonId}
            onChanged={() => {
              void loadData().catch(() =>
                toast({
                  title: "Reîncarcă înscrierile pentru datele actualizate",
                  variant: "destructive",
                }),
              );
            }}
          />
        </TabsContent>

        <TabsContent value="availability" className="mt-0 space-y-6">
          <BookingSettingsAdmin />
        </TabsContent>

        <TabsContent value="kids-slots" className="mt-0 space-y-6">
          <KidsSlotsAdmin />
        </TabsContent>

        <TabsContent value="calendar-health" className="mt-0 space-y-6">
          <CalendarHealth />
        </TabsContent>

        {/* ── Grupe: capacitate, contoare manuale, cohorte, cereri ─────── */}
        <TabsContent value="cohorts" className="mt-0 space-y-6">
          <GroupStatusQuick />
          <FormingCohortsAdmin onShowRegistrations={showGroupRegistrations} />
          <CohortSessionsAdmin key={calendarNamesVersion} />
          <CohortCalendarNames
            onChanged={() => setCalendarNamesVersion((v) => v + 1)}
          />
          <CourseOverviewAdmin onShowRegistrations={showGroupRegistrations} />
          <CohortsAdmin />
        </TabsContent>

        <TabsContent value="capacities" className="mt-0 space-y-6">
          <CapacitiesAdmin />
        </TabsContent>

        <TabsContent value="course-requests" className="mt-0 space-y-6">
          <CourseRequestsAdmin onUnreadChange={setUnreadRequests} />
        </TabsContent>

        <TabsContent value="messages" className="mt-0 space-y-6">
          <ContactMessagesAdmin onUnhandledChange={setUnhandledMessages} />
        </TabsContent>

        <TabsContent value="manual-signups" className="mt-0 space-y-6">
          <ManualStudentForm onAdded={reloadRegistrations} />
          <ManualSignupsAdmin />
        </TabsContent>

        {/* ── Blog: editare articole (CMS override) ────────────────────── */}
        <TabsContent value="blog" className="mt-0">
          <Suspense fallback={<TabLoading />}>
            <BlogAdmin />
          </Suspense>
        </TabsContent>

        {/* ── Resurse gratuite (lead magnets) ─────────────────────────── */}
        <TabsContent value="resources" className="mt-0">
          <Suspense fallback={<TabLoading />}>
            <ResourcesAdmin />
          </Suspense>
        </TabsContent>

        <TabsContent value="pages" className="mt-0">
          <Suspense fallback={<TabLoading />}>
            <PagesAdmin />
          </Suspense>
        </TabsContent>

        <TabsContent value="site-texts" className="mt-0">
          <Suspense fallback={<TabLoading />}>
            <SiteTextsAdmin />
          </Suspense>
        </TabsContent>

        <TabsContent value="card-overrides" className="mt-0">
          <Suspense fallback={<TabLoading />}>
            <CardOverridesAdmin />
          </Suspense>
        </TabsContent>

        <TabsContent value="seo" className="mt-0">
          <Suspense fallback={<TabLoading />}>
            <BacklinksAdmin />
          </Suspense>
        </TabsContent>

        {/* ── Jurnal: cine a făcut ce în panou ─────────────────────────── */}
        <TabsContent value="audit-log" className="mt-0">
          <Suspense fallback={<TabLoading />}>
            <AuditLogAdmin />
          </Suspense>
        </TabsContent>

        <TabsContent value="settings" className="mt-0">
          <SettingsTab
            emailSettings={emailSettings}
            savingEmailSettings={savingEmailSettings}
            onEmailSettingsChange={setEmailSettings}
            onEmailSettingsSubmit={handleEmailSettingsSubmit}
            testEmail={testEmail}
            sendingTestEmail={sendingTestEmail}
            onTestEmailChange={setTestEmail}
            onTestEmailSubmit={handleTestEmailSubmit}
            adminEmail={adminEmail}
            onLogout={handleLogout}
          />
        </TabsContent>
      </Tabs>
    </AdminShell>
  );
};

export default Admin;
