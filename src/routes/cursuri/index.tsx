import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import Cursuri from "@/pages/courses/Cursuri";
import { coursesSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/cursuri/")({
  validateSearch: coursesSearch,
  head: () => seoHead("/cursuri"),
  component: Cursuri,
});
