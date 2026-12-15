import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import Booking from "@/pages/Booking";
import { bookingSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/booking/")({
  validateSearch: bookingSearch,
  head: () => seoHead("/booking"),
  component: Booking,
});
