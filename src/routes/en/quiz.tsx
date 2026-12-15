import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import Quiz from "@/pages/Quiz";
import { quizSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/en/quiz")({
  validateSearch: quizSearch,
  head: () => seoHead("/en/quiz"),
  component: Quiz,
});
