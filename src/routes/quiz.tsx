import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import Quiz from "@/pages/Quiz";
import { quizSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/quiz")({
  validateSearch: quizSearch,
  head: () => seoHead("/quiz"),
  component: Quiz,
});
