import { createFileRoute } from "@tanstack/react-router";
import { seoHead } from "@/lib/seoHead";
import MyBookings from "@/pages/MyBookings";
import { myBookingsSearch } from "@/lib/searchSchemas";

export const Route = createFileRoute("/en/my-bookings")({
  validateSearch: myBookingsSearch,
  head: () => seoHead("/en/my-bookings"),
  component: () => <MyBookings lang="en" />,
});
