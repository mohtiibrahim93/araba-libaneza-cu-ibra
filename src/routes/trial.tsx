import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import Trial from "@/pages/Trial";
import { trialSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/trial")({
  validateSearch: trialSearch,
  head: () => seoHead("/trial"),
  component: Trial,
});
