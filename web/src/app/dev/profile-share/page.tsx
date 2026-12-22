import { notFound } from "next/navigation";
import ProfileShareHarness from "./ProfileShareHarness";

// A test page for the profile share image and the share sheet (e2e/profile-share.e2e.mjs): made-up profiles in the
// real Share profile sheet, without database fixtures. ?p=renata|none|three|six|nobio|longbio|hidden|photo, &scheme=dark
// for the black look. Only served when CARD_HARNESS=1 (never set on Vercel).
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: PageProps<"/dev/profile-share">) {
  if (process.env.CARD_HARNESS !== "1") notFound();
  const { p } = await searchParams;
  return <ProfileShareHarness which={typeof p === "string" ? p : "renata"} />;
}
