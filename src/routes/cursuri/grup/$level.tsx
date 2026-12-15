import { createFileRoute, redirect } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import CursGrupLevel, { isGroupLevel } from "@/pages/courses/CursGrupLevel";

export const Route = createFileRoute("/cursuri/grup/$level")({
  // An unknown level is a 301 to the group hub, answered on the server.
  beforeLoad: ({ params }) => {
    if (!isGroupLevel(params.level))
      throw redirect({ href: "/cursuri/grup", statusCode: 301 });
  },
  head: ({ params }) => seoHead(`/cursuri/grup/${params.level}`),
  component: CursGrupLevel,
});
