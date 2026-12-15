import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import CursPrivate from "@/pages/courses/CursPrivate";
import { privateCourseSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/cursuri/private")({
  validateSearch: privateCourseSearch,
  head: () => seoHead("/cursuri/private"),
  component: CursPrivate,
});
