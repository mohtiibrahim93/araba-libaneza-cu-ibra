import { forwardRef } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { scrollToAnchor, scrollToAnchorWhenReady } from "@/lib/scrollToAnchor";
import { useI18n } from "@/lib/i18n";
import { homePathFor, isHomePath } from "@/lib/homePath";

type Props = React.AnchorHTMLAttributes<HTMLAnchorElement> & {
  /** In-page anchor like "#courses" (or full path with hash like "/#courses") */
  to: string;
};

/**
 * Anchor that always works, even when the user is on a non-root route.
 * - If on a homepage ("/" or "/en"), smooth-scrolls to the target.
 * - Otherwise, navigates to the homepage of the current language ("/en" for
 *   English readers, "/" for Romanian) then scrolls after mount.
 */
const AnchorLink = forwardRef<HTMLAnchorElement, Props>(
  ({ to, onClick, children, ...rest }, ref) => {
    const location = useLocation();
    const navigate = useNavigate();
    const { lang } = useI18n();

    const hash = to.startsWith("#") ? to : to.slice(to.indexOf("#"));
    const id = hash.replace(/^#/, "");
    const home = homePathFor(lang);
    const href = home + hash;

    const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
      onClick?.(e);
      if (e.defaultPrevented) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      if (!isHomePath(location.pathname)) {
        navigate({ href });
        scrollToAnchorWhenReady(id);
        return;
      }
      scrollToAnchor(id, { updateHash: true });
    };

    return (
      <a ref={ref} href={href} onClick={handleClick} {...rest}>
        {children}
      </a>
    );
  },
);
AnchorLink.displayName = "AnchorLink";

export default AnchorLink;
