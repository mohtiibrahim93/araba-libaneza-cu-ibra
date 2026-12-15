import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { resolveRedirect } from "@/lib/redirects";

/**
 * Every path no other route matches.
 *
 * Legacy or "obvious" URLs (/contact, /pricing, /en/courses, …) get a 301 to
 * the closest real page here, before anything renders, so the server answers
 * with a real redirect instead of a 404 page that navigates away in the
 * browser. Anything else is a genuine 404 (the root's NotFound view).
 */
export const Route = createFileRoute("/$")({
  beforeLoad: ({ location }) => {
    const target = resolveRedirect(location.pathname);
    if (target) throw redirect({ href: target, statusCode: 301 });
    throw notFound();
  },
});
