import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import MyBookings from "@/pages/MyBookings";
import { myBookingsSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/rezervari")({
  validateSearch: myBookingsSearch,
  head: () => seoHead("/rezervari"),
  component: () => <MyBookings lang="ro" />,
});
