import { notFound } from "next/navigation";
import ShareImageHarness from "./ShareImageHarness";

// A test page for the share image (e2e/share-image-pack.e2e.mjs): the pack's Stacks in the real share sheet, without
// database fixtures. ?s=nfl|art|europe|long|mixed, &scheme=dark for the black look. Only served when CARD_HARNESS=1
// (never set on Vercel).
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: PageProps<"/dev/share-image">) {
  if (process.env.CARD_HARNESS !== "1") notFound();
  const { s } = await searchParams;
  return <ShareImageHarness which={typeof s === "string" ? s : "nfl"} />;
}
