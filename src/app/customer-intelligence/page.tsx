import { redirect } from "next/navigation";

// There is no Overview page in V1 (docs/customer-intelligence.md §3): the
// Intelligence Brief now lives in the layout, shown above every sub-page, so
// a separate summary page would just duplicate it. This keeps bare
// /customer-intelligence links (the homepage included) from 404ing.
export default function CustomerIntelligenceIndexPage() {
  redirect("/customer-intelligence/insights");
}
