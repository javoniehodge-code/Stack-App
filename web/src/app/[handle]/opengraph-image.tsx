import { ImageResponse } from "next/og";
import { headers } from "next/headers";
import { stackTheme } from "@/lib/format";
import { profilePath } from "@/lib/links";
import { emojiImage, OG_SIZE, ProfileOg } from "@/lib/ogImages";
import { photoUrl } from "@/lib/photo";
import { fetchProfileByHandle, fetchVisitorStacks } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

// A profile's link preview (sharing pack § 4): its share image, with their Public Stacks only.
export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Profile on Tundra";

export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const sb = await createClient();
  const profile = await fetchProfileByHandle(sb, decodeURIComponent(handle).replace(/^@/, "").toLowerCase());
  const host = (await headers()).get("host") ?? "";
  if (!profile) return new ImageResponse(<div style={{ display: "flex", width: "100%", height: "100%", background: "#ffffff" }} />, size);
  const stacks = await Promise.all(
    (await fetchVisitorStacks(sb, null, profile.id)).map(async (st, i) => {
      const t = stackTheme(st);
      // Only the four drawn need their emoji.
      return { title: st.title, emoji: t.emoji, color: t.color, picks: st.line_count, category: st.categories?.[0] ?? null, emojiSrc: i < 4 ? await emojiImage(t.emoji) : null };
    }),
  );
  return new ImageResponse(<ProfileOg name={profile.name} handle={profile.handle} photo={profile.photo ? photoUrl(profile.photo) : null} stacks={stacks} url={`${host}${profilePath(profile.handle)}`} />, size);
}
