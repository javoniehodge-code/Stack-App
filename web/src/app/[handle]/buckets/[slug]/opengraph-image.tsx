import { ImageResponse } from "next/og";
import { headers } from "next/headers";
import { fetchBucketPage, sortItems, tileColor } from "@/lib/buckets";
import { shortDate } from "@/lib/format";
import { BucketOg, emojiImage, OG_SIZE } from "@/lib/ogImages";
import { createClient } from "@/lib/supabase/server";

// A bucket's link preview (sharing pack § 5): the first page of its share image. Unsorted and unknown buckets get a
// blank picture (their page says Not available).
export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Bucket list on Tundra";

export default async function Image({ params }: { params: Promise<{ handle: string; slug: string }> }) {
  const { handle, slug } = await params;
  const page = await fetchBucketPage(await createClient(), decodeURIComponent(handle).replace(/^@/, "").toLowerCase(), decodeURIComponent(slug).toLowerCase()).catch(() => null);
  if (!page || page.bucket.unsorted) return new ImageResponse(<div style={{ display: "flex", width: "100%", height: "100%", background: "#ffffff" }} />, size);
  const host = (await headers()).get("host") ?? "";
  const items = sortItems(page.items).map((i) => ({ heading: i.heading, note: i.note ?? null, done: i.done_at ? shortDate(i.done_at) : null }));
  return new ImageResponse(
    <BucketOg name={page.bucket.name} emojiSrc={await emojiImage(page.bucket.emoji)} color={tileColor(page.bucket)} ownerFirst={page.owner.name.trim().split(/\s+/)[0] || page.owner.handle} items={items} url={host} />,
    size,
  );
}
