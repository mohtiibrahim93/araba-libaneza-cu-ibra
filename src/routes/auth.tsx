import { createFileRoute, redirect } from "@tanstack/react-router";

// The old sign-in screen duplicated "Contul meu" (StudentAccount), which is
// where students sign in now. The address stays alive as a permanent redirect
// so old links and bookmarks still land somewhere useful. There is no /en/auth.
export const Route = createFileRoute("/auth")({
  beforeLoad: () => {
    throw redirect({ href: "/contul-meu", statusCode: 301 });
  },
});
