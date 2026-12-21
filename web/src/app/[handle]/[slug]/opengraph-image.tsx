import { flatten, isListFormat, plainText, stackTheme } from "@/lib/format";
import { anonClient, cardResponse, defaultCard, OG_CARD, StackCard } from "@/lib/ogCards";
import { emojiImage } from "@/lib/ogEmoji";
import { fetchStackByHandle } from "@/lib/queries";

// A Stack's link preview (link previews pack, 02). Private, hidden or missing: the default picture.
export const size = OG_CARD;
export const contentType = "image/png";
export const alt = "A Stack on Tundra";
export const revalidate = 3600;

export default async function Image({ params }: { params: Promise<{ handle: string; slug: string }> }) {
  const { handle, slug } = await params;
  const stack = await fetchStackByHandle(anonClient(), null, decodeURIComponent(handle).replace(/^@/, "").toLowerCase(), decodeURIComponent(slug).toLowerCase(), "count").catch(() => null);
  if (!stack || stack.visibility === "private" || stack.hidden_at) return defaultCard();
  const theme = stackTheme(stack);
  const picks = flatten(stack).filter((l) => isListFormat(l.format));
  return cardResponse(
    <StackCard
      title={stack.title}
      emoji={theme.emoji}
      emojiSrc={await emojiImage(theme.emoji)}
      color={theme.color}
      category={stack.categories?.[0] ?? null}
      picks={picks.length}
      by={stack.author.name}
      first={picks.slice(0, 3).map((p) => ({ num: p.num, name: plainText(p.text) }))}
    />,
  );
}
