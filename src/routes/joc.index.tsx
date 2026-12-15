import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import Joaca from "@/pages/Joaca";
import { gameSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/joc/")({
  validateSearch: gameSearch,
  head: () => seoHead("/joc"),
  component: Joaca,
});
