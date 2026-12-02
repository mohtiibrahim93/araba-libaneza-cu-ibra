/**
 * Yalla — the practice game, embedded from /public/yalla.
 *
 * The game is a self-contained static app (its own content bank, learning
 * engine, teacher workspace and Anki export) served from this domain rather
 * than a third-party host. It is framed rather than ported because its styles
 * are global and would otherwise collide with the site's; the iframe keeps the
 * two CSS worlds apart while still serving everything from one origin.
 *
 * Same origin is what makes the rest work: the microphone grant below, the
 * game's relative asset paths, and its localStorage progress all depend on it.
 *
 * Progress lives in the visitor's own browser. A visitor needs no account;
 * a student who signs in also gets it kept in step with the account across
 * devices (src/lib/studentSync.ts). Without signing in, the game's own
 * transfer control is how a learner moves progress.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useCardOverrides, type CardOverrides } from "@/hooks/useCardOverrides";
import { ExternalLink } from "lucide-react";

type YallaGameProps = {
  /** Which of the game's own views to open on. `journey` is the practice game. */
  mode?: "journey" | "placement" | "speaking" | "exports";
  /** Romanian by default; the chrome around the game follows the site language. */
  lang?: "ro" | "en";
  /** Show only the opened view, without the game's menu, XP or teacher link
   *  (the level test's "test only" choice; see public/yalla/i18n.js). */
  focus?: boolean;
  /** Bumped when a signed-in student's saved progress replaced the device's;
   *  remounts the frame so the game loads it (src/components/StudentAccount.tsx). */
  version?: number;
  /** A student is signed in, so the progress is kept in step with the account
   *  (useStudentSync). The game then drops its own "saved in this browser; on
   *  another device you start with a new passport" line, which is no longer
   *  true and contradicted the account box next to it (QA, 28 Nov 2026). */
  accountSync?: boolean;
};

const COPY = {
  ro: {
    open: "Deschide pe tot ecranul",
    label: "Yalla — joc de arabă libaneză",
  },
  en: { open: "Open full screen", label: "Yalla — Lebanese Arabic game" },
} as const;

// The frame's accessible name, in the reader's language.
const TITLES: Record<
  "ro" | "en",
  Record<NonNullable<YallaGameProps["mode"]>, string>
> = {
  ro: {
    journey: "Yalla — joacă și învață",
    placement: "Yalla — orientare, versiune pilot",
    speaking: "Yalla — exersează cu voce tare",
    exports: "Yalla — exporturi",
  },
  en: {
    journey: "Yalla — play and learn",
    placement: "Yalla — placement, pilot version",
    speaking: "Yalla — practise out loud",
    exports: "Yalla — exports",
  },
};

const YallaGame = ({
  mode = "journey",
  lang = "ro",
  focus = false,
  version = 0,
  accountSync = false,
}: YallaGameProps) => {
  // The frame follows the language the visitor is reading the site in:
  // public/yalla/i18n.js reads ?lang= and switches the game's interface, and
  // deck-language.js switches the content — card meanings, drills and their
  // options, lesson notes, topics and the level test. The deck is bilingual, so
  // the "in Romanian" warnings this comment used to point at are gone from the
  // CTAs; game-english-coverage.test.ts is what keeps it that way.
  const src = `/yalla/index.html?view=${mode}&lang=${lang}${focus ? "&focus=1" : ""}`;
  const c = COPY[lang];

  // The frame gets its src only after mount, and this is not a micro-
  // optimisation: the page is prerendered, so a src in the static HTML makes
  // the browser start fetching the game immediately, and hydration then
  // replaces the iframe element and starts the whole fetch again. Measured,
  // every one of the game's assets was requested twice — about a megabyte of
  // JavaScript begun and then aborted — while the page itself was still
  // trying to become interactive.
  //
  // Nothing is lost by deferring it. Crawlers never attribute iframe content
  // to the embedding page, so the static HTML was never indexing the game
  // anyway; /joaca ranks on its own prose either way.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Published teacher corrections, applied into the game once it has booted.
  //
  // The frame is same-origin, so the page can reach into it and call the
  // game's own YallaAcademy.commitEdits — the same entry point the teacher
  // workspace uses. That means no protocol to invent and no change to the
  // game: it applies published corrections through the code path it already
  // trusts.
  //
  // The published set is passed whole rather than card by card, so it is
  // self-healing: a correction the teacher reverts disappears for everyone on
  // the next load instead of lingering as an orphan nobody can see to remove.
  //
  // Local edits are layered on top. A teacher part-way through a batch has
  // unpublished work in this browser, and commitEdits replaces the whole map —
  // passing only the published set would silently destroy it.
  const published = useCardOverrides();
  const frameRef = useRef<HTMLIFrameElement>(null);

  const applyOverrides = useCallback(() => {
    const win = frameRef.current?.contentWindow as
      | (Window & {
          YallaAcademy?: { commitEdits?: (e: CardOverrides) => void };
          YALLA_TEACHER?: boolean;
        })
      | null
      | undefined;
    const commit = win?.YallaAcademy?.commitEdits;
    if (typeof commit !== "function") return false;
    try {
      let local: CardOverrides = {};
      try {
        local = JSON.parse(
          win!.localStorage.getItem("yalla-teacher-edits-v1") || "{}",
        );
      } catch {
        /* unreadable local edits are not a reason to skip published ones */
      }
      commit({ ...published, ...local });
      return true;
    } catch {
      // Never let a correction failure break the game. The bundled cards are
      // always a correct, if slightly stale, fallback.
      return false;
    }
  }, [published]);

  // "Publish corrections", shown only to a signed-in owner.
  //
  // Visibility is a convenience, not the security boundary: the edge function
  // checks the caller's email against ADMIN_EMAILS and the table has no public
  // write policy, so a signed-in non-admin pressing this gets a refusal from
  // the server rather than a write.
  const [signedIn, setSignedIn] = useState(false);
  const [publishing, setPublishing] = useState<
    "idle" | "saving" | "done" | "error"
  >("idle");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { supabase } = await import("@/integrations/supabase/client");
        const { data } = await supabase.auth.getSession();
        if (!data.session) return;
        // Students have accounts too now, so a session alone is not enough:
        // only a real admin (ADMIN_EMAILS, checked by the function) gets the
        // teacher controls.
        const { invokeAdmin } = await import("@/lib/adminAuth");
        const { data: who } = await invokeAdmin<{ isAdmin?: boolean }>({
          action: "whoami",
        });
        if (!cancelled) setSignedIn(Boolean(who?.isAdmin));
      } catch {
        /* not signed in, or offline — the control simply stays hidden */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const publish = useCallback(async () => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    setPublishing("saving");
    try {
      const edits = JSON.parse(
        win.localStorage.getItem("yalla-teacher-edits-v1") || "{}",
      );
      const { invokeAdmin } = await import("@/lib/adminAuth");
      const { data, error } = await invokeAdmin({
        action: "save_card_overrides",
        edits,
      });
      setPublishing(
        error || (data as { error?: string })?.error ? "error" : "done",
      );
    } catch {
      setPublishing("error");
    }
  }, []);

  // Tell the game an owner is present, which is what reveals its inline
  // "Corectează" controls. Learners never get them. This is presentation only:
  // an unsigned visitor who set the flag by hand could still edit nothing but
  // their own browser, because publishing goes through the admin function.
  useEffect(() => {
    if (!mounted || !signedIn) return;
    let tries = 0;
    const flag = () => {
      const win = frameRef.current?.contentWindow as
        (Window & { YALLA_TEACHER?: boolean }) | null;
      if (!win) return false;
      try {
        win.YALLA_TEACHER = true;
        return true;
      } catch {
        return false;
      }
    };
    if (flag()) return;
    const id = window.setInterval(() => {
      if (flag() || ++tries > 20) window.clearInterval(id);
    }, 250);
    return () => window.clearInterval(id);
  }, [mounted, signedIn]);

  // Tell the game whether the progress is also saved to an account, so its
  // footer says only what is true (public/yalla/app.js, YALLA_ACCOUNT). Set
  // again on every load of the frame: a reload starts a new document.
  const applyAccountFlag = useCallback(() => {
    const win = frameRef.current?.contentWindow as
      | (Window & { YALLA_ACCOUNT?: boolean; Event: typeof Event })
      | null
      | undefined;
    if (!win) return;
    try {
      win.YALLA_ACCOUNT = accountSync;
      // The frame's own Event: an event made here belongs to this page.
      win.dispatchEvent(new win.Event("yalla-account"));
    } catch {
      /* the frame is not ready yet; its load event sets it */
    }
  }, [accountSync]);
  useEffect(() => {
    if (mounted) applyAccountFlag();
  }, [mounted, applyAccountFlag]);

  useEffect(() => {
    if (!mounted || !Object.keys(published).length) return;
    // The game defines YallaAcademy while its own scripts run, which may be
    // after the frame's load event. Retry briefly rather than race it.
    if (applyOverrides()) return;
    let tries = 0;
    const id = window.setInterval(() => {
      if (applyOverrides() || ++tries > 20) window.clearInterval(id);
    }, 250);
    return () => window.clearInterval(id);
  }, [mounted, published, applyOverrides]);

  return (
    <section
      aria-label={c.label}
      className="w-full overflow-hidden rounded-xl border border-border bg-card shadow-xs"
    >
      <div className="flex min-h-12 items-center justify-between gap-4 border-b border-border bg-muted/30 px-4 sm:px-5">
        <span className="truncate text-sm font-semibold text-foreground">
          Yalla
        </span>
        {signedIn && (
          <button
            type="button"
            onClick={() => void publish()}
            disabled={publishing === "saving"}
            className="ml-auto mr-4 shrink-0 rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/60 disabled:opacity-60"
          >
            {publishing === "saving"
              ? "Se publică…"
              : publishing === "done"
                ? "Publicat ✓"
                : publishing === "error"
                  ? "Nu s-a publicat"
                  : "Publică corecturile"}
          </button>
        )}
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-primary transition-colors hover:text-foreground"
        >
          {c.open}
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
      {/* `key` forces a remount when the mode OR the language changes: the game
          reads both from the query string once, at start-up, so swapping the src
          alone would leave the previous frame rendered.

          The language half matters more than the mode half. An English visitor
          reaching /joc is served Romanian first — the path is not under /en/, so
          the server cannot know better — and the saved language is adopted just
          after hydration. Keying on the mode alone meant that switch changed the
          src and nothing else: the game stayed Romanian for every English
          visitor, and for anyone who used the language toggle here. */}
      <iframe
        ref={frameRef}
        key={`${mode}-${lang}-${focus ? "focus" : "full"}-${version}`}
        src={mounted ? src : undefined}
        onLoad={applyAccountFlag}
        title={TITLES[lang][mode]}
        allow="microphone 'self'"
        className="block h-[78dvh] min-h-[38rem] max-h-[56rem] w-full border-0 bg-card"
      />
    </section>
  );
};

export default YallaGame;
