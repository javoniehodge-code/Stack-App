import { stackTheme } from "@/lib/format";
import { anonClient, cardResponse, defaultCard, OG_CARD, ProfileCard } from "@/lib/ogCards";
import { emojiImage } from "@/lib/ogEmoji";
import { photoUrl } from "@/lib/photo";
import { fetchProfileByHandle, fetchVisitorStacks } from "@/lib/queries";

// A profile's link preview (link previews pack, 03): their Public Stacks only, pinned first. Missing: the default.
export const size = OG_CARD;
export const contentType = "image/png";
export const alt = "A profile on Tundra";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const sb = anonClient();
  const profile = await fetchProfileByHandle(sb, decodeURIComponent(handle).replace(/^@/, "").toLowerCase()).catch(() => null);
  if (!profile) return defaultCard();
  const all = await fetchVisitorStacks(sb, null, profile.id);
  const stacks = await Promise.all(
    all.slice(0, 3).map(async (st) => {
      const t = stackTheme(st);
      return { title: st.title, emoji: t.emoji, color: t.color, picks: st.line_count, emojiSrc: await emojiImage(t.emoji) };
    }),
  );
  return cardResponse(<ProfileCard name={profile.name} handle={profile.handle} photo={profile.photo ? photoUrl(profile.photo) : null} bio={profile.bio?.trim() || null} count={all.length} stacks={stacks} />);
}
