import { notFound } from "next/navigation";
import CardCounts from "./CardCounts";

// A test page for the plain-look check (e2e/plain-look-counts.e2e.mjs): Trending and feed cards with simulated
// counts, so no large database fixtures are needed. Only served when CARD_HARNESS=1 (never set on Vercel).
export const dynamic = "force-dynamic";

export default function Page() {
  if (process.env.CARD_HARNESS !== "1") notFound();
  return <CardCounts />;
}
