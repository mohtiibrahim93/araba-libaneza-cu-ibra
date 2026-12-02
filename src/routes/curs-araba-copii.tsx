import { createFileRoute, redirect } from "@tanstack/react-router";

// Merged into the official kids' course page (owner's plan, Dec 2026): its
// educational sections and FAQ now live on /cursuri/copii. The address stays
// alive as a permanent redirect, so its inbound links keep their value.
export const Route = createFileRoute("/curs-araba-copii")({
  beforeLoad: () => {
    throw redirect({ href: "/cursuri/copii", statusCode: 301 });
  },
});
