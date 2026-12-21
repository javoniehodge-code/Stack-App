import { fetchBucketPage, sortItems, tileColor } from "@/lib/buckets";
import { anonClient, cardResponse, defaultCard, ListCard, OG_CARD } from "@/lib/ogCards";
import { emojiImage } from "@/lib/ogEmoji";

// A list's link preview (link previews pack, 04; the pack's "bucket"). Private, Unsorted or missing: the default.
export const size = OG_CARD;
export const contentType = "image/png";
export const alt = "A list on Tundra";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ handle: string; slug: string }> }) {
  const { handle, slug } = await params;
  const page = await fetchBucketPage(anonClient(), decodeURIComponent(handle).replace(/^@/, "").toLowerCase(), decodeURIComponent(slug).toLowerCase()).catch(() => null);
  if (!page || page.bucket.unsorted || page.bucket.visibility === "private") return defaultCard();
  return cardResponse(
    <ListCard
      name={page.bucket.name}
      emoji={page.bucket.emoji}
      emojiSrc={await emojiImage(page.bucket.emoji)}
      color={tileColor(page.bucket)}
      ownerFirst={page.owner.name.trim().split(/\s+/)[0] || page.owner.handle}
      items={sortItems(page.items).map((i) => ({ name: i.heading, done: !!i.done_at }))}
    />,
  );
}
