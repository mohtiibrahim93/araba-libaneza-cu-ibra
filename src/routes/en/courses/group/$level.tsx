import { createFileRoute, redirect } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import CursGrupLevel, { isGroupLevel } from "@/pages/courses/CursGrupLevel";
import { groupLevelSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/en/courses/group/$level")({
  validateSearch: groupLevelSearch,
  // An unknown level is a 301 to the group hub, answered on the server.
  beforeLoad: ({ params }) => {
    if (!isGroupLevel(params.level))
      throw redirect({ href: "/en/courses/group", statusCode: 301 });
  },
  head: ({ params }) => seoHead(`/en/courses/group/${params.level}`),
  component: CursGrupLevel,
});
