import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { UIMessage } from "ai";
import { MessageCircleQuestion, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { COPY, loadMessages } from "@/components/ask/copy";
import { useI18n } from "@/lib/i18n";
import { coversContent, isTyping } from "@/lib/floatingSpot";
import { cn } from "@/lib/utils";

/**
 * The course assistant — a floating panel on every page.
 *
 * One continuous conversation, kept in the visitor's own browser: no account,
 * no server-side transcript. The model is reached through /api/chat, which
 * holds the gateway key and the course facts.
 *
 * Only the button below is on every page. The chat arrives when someone asks
 * for it, because it brings the AI SDK, streamdown, shiki and mermaid with it —
 * around three megabytes that used to sit in the root route's module graph, so
 * the server parsed all of it before rendering any page.
 */
const AskChat = lazy(() => import("@/components/ask/AskChat"));

/**
 * How the button shows: with its label, as a round icon, or not at all.
 *
 * It sits on the right (owner, 30 Nov 2026: "move it to the right and make it
 * not obstruct writing"). It used to float bottom-left over whatever was
 * there — the /trial time slots and the prices on a phone, a running group's
 * next lesson on a computer (QA, 28 Nov 2026). Now it keeps off the page
 * (src/lib/floatingSpot.ts): hidden while the visitor types or scrolls, and
 * when the page comes to rest it shows with its label if nothing is under
 * that, as a round icon if only the icon's corner is free, and not at all
 * otherwise. A keyboard user who tabs to it always sees it.
 */
type Look = "full" | "icon" | "hidden";

const AskAssistant = () => {
  const { lang } = useI18n();
  const copy = COPY[lang];
  const [open, setOpen] = useState(false);
  const [initialMessages, setInitialMessages] = useState<UIMessage[] | null>(
    null,
  );
  const [look, setLook] = useState<Look>("full");
  const buttonRef = useRef<HTMLButtonElement>(null);
  /** The button's width with its label, measured while it had it. */
  const fullWidth = useRef(0);

  useEffect(() => {
    if (open) return;
    let idle: number | undefined;
    let scrolling = false;
    const decide = () => {
      const button = buttonRef.current;
      if (!button) return;
      const active = document.activeElement;
      // A keyboard user on the button sees it (focus-visible), so leave it.
      if (button.contains(active)) return;
      if (isTyping(active)) return setLook("hidden");
      const r = button.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (button.dataset["look"] === "full") fullWidth.current = r.width;
      const icon = {
        left: r.right - r.height,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
      };
      // The label only from sm up; a phone always gets the round icon.
      const wide =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(min-width: 640px)").matches;
      const full = { ...icon, left: r.right - (fullWidth.current || r.width) };
      if (wide && fullWidth.current && !coversContent(full, button))
        setLook("full");
      else if (!coversContent(icon, button)) setLook("icon");
      else setLook("hidden");
    };
    const later = (ms: number) => {
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        scrolling = false;
        decide();
      }, ms);
    };
    // Out of the way while the page moves; back once it rests, if there is
    // room for it.
    const onScroll = () => {
      if (!scrolling) {
        scrolling = true;
        setLook("hidden");
      }
      later(200);
    };
    const onFocus = () => window.setTimeout(decide, 0);
    const onClick = () => later(300);
    const first = window.requestAnimationFrame(decide);
    const settle = window.setTimeout(decide, 1200);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onClick);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onFocus);
    document.addEventListener("click", onClick);
    // Content that loads or opens without a scroll (time slots, an answer).
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => later(150))
        : null;
    observer?.observe(document.body);
    return () => {
      window.cancelAnimationFrame(first);
      window.clearTimeout(settle);
      window.clearTimeout(idle);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onClick);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onFocus);
      document.removeEventListener("click", onClick);
      observer?.disconnect();
    };
  }, [open]);

  const openPanel = () => {
    // Read the saved conversation at open time: the server HTML never contains it.
    if (initialMessages === null) setInitialMessages(loadMessages());
    setOpen(true);
  };

  return (
    <>
      {!open && (
        <Button
          ref={buttonRef}
          type="button"
          onClick={openPanel}
          aria-label={copy.open}
          title={copy.open}
          data-look={look}
          className={cn(
            "ask-assistant-fab fixed bottom-4 right-4 z-40 h-12 gap-2 rounded-full shadow-lg transition-opacity duration-200 sm:bottom-5 sm:right-5",
            look === "full"
              ? "w-12 px-0 sm:w-auto sm:pl-4 sm:pr-5"
              : "w-12 px-0",
            look === "hidden" &&
              // Opacity only: a transform would move the box this measures.
              "pointer-events-none opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100",
          )}
        >
          <MessageCircleQuestion className="size-5" />
          <span
            className={cn("hidden text-sm", look === "full" && "sm:inline")}
          >
            {copy.open}
          </span>
        </Button>
      )}

      {open && initialMessages !== null && (
        <div
          className={cn(
            "ask-assistant-panel fixed z-[60] flex flex-col overflow-hidden border border-border bg-background shadow-2xl",
            "inset-x-3 bottom-3 max-h-[80vh] rounded-2xl",
            "sm:inset-x-auto sm:bottom-5 sm:right-5 sm:h-[560px] sm:max-h-[calc(100vh-2.5rem)] sm:w-[400px]",
          )}
          role="dialog"
          aria-label={copy.title}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
            <div>
              <p className="text-sm font-semibold">{copy.title}</p>
              <p className="text-xs text-muted-foreground">{copy.subtitle}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={copy.close}
              onClick={() => setOpen(false)}
            >
              <X className="size-4" />
            </Button>
          </div>
          <Suspense
            fallback={
              <p className="flex-1 px-4 py-6 text-sm text-muted-foreground">
                {copy.loading}
              </p>
            }
          >
            <AskChat initialMessages={initialMessages} lang={lang} />
          </Suspense>
        </div>
      )}
    </>
  );
};

export default AskAssistant;
