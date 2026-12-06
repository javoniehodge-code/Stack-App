import type { Metadata, Viewport } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { plainText, stackTheme, themeHex } from "@/lib/format";
import { stackPath } from "@/lib/links";
import { fetchCurrentHandle, fetchFollowing, fetchStackByHandle } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import LinkPage from "./LinkPage";
import DetailScreen from "../../s/[id]/DetailScreen";

// A Stack at its readable address, /{username}/{slug} (agreed Nov 27). An old username forwards to the current one;
// /s/{id} forwards here.
const clean = (h: string) => decodeURIComponent(h).replace(/^@/, "").toLowerCase();

// One request for the Stack and its author (fetchStackByHandle), so the page doesn't wait on three in a row. Signed
// in, with its comments (the Stack page); signed out, only their count (the link page reads them when opened).
// `linkPage`: the link page (the share sheet's ?preview=link) also gets only the count, signed in or not.
function find(sb: SupabaseClient, viewerId: string | null, handle: string, slug: string, linkPage = false) {
  return fetchStackByHandle(sb, viewerId, clean(handle), decodeURIComponent(slug).toLowerCase(), viewerId && !linkPage ? "threads" : "count");
}

// The Stack as anyone sees it, looked up once per request for the title and the theme colour (no comment threads).
const findPublic = cache(async (handle: string, slug: string) => find(await createClient(), null, handle, slug));

// The browser's theme colour (its toolbars, the status bar, the bounce past either end) is the Stack's colour
// (Dec 4), so it reaches every edge; other screens keep the app's cream.
export async function generateViewport({ params }: PageProps<"/[handle]/[slug]">): Promise<Viewport> {
  const { handle, slug } = await params;
  const stack = await findPublic(handle, slug);
  return stack ? { themeColor: themeHex(stackTheme(stack).color) } : {};
}

export async function generateMetadata({ params }: PageProps<"/[handle]/[slug]">): Promise<Metadata> {
  const { handle, slug } = await params;
  const stack = await findPublic(handle, slug);
  if (!stack) return { title: "Stack not found" };
  const first = stack.sections.flatMap((x) => x.lines).slice(0, 3).map((l) => plainText(l.text)).join(" · ");
  return {
    title: stack.title,
    description: `${stack.line_count} lines by @${stack.author.handle}${first ? ` — ${first}` : ""}`,
    openGraph: { title: stack.title, description: first, type: "article" },
    // Invite Only (unlisted) stacks open from their link but stay out of search engines.
    ...(stack.visibility && stack.visibility !== "public" ? { robots: { index: false } } : {}),
  };
}

export default async function StackBySlugPage({ params, searchParams }: PageProps<"/[handle]/[slug]">) {
  const { handle, slug } = await params;
  const { comment, from, choose, preview } = await searchParams;
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  const linkPage = !viewerId || preview === "link";
  const [stack, following] = await Promise.all([find(sb, viewerId, handle, slug, linkPage), fetchFollowing(sb, viewerId)]);
  if (!stack) {
    // A username its owner has since changed: the same Stack under the current one.
    const current = await fetchCurrentHandle(sb, clean(handle));
    if (current) {
      const moved = await find(sb, viewerId, current, slug, linkPage);
      if (moved) {
        const q = new URLSearchParams();
        if (typeof comment === "string") q.set("comment", comment);
        if (typeof from === "string") q.set("from", from);
        if (typeof choose === "string") q.set("choose", choose);
        if (typeof preview === "string") q.set("preview", preview);
        redirect(stackPath(moved) + (q.size ? `?${q}` : ""));
      }
    }
    notFound();
  }
  // Signed out, a Stack's link shows the link page; signed in, the normal Stack page (Dec 6 sharing handoff § 5).
  // ?preview=link is the share sheet's Link tab showing the link page to whoever is sharing (signed in or not).
  if (linkPage) return <LinkPage stack={stack} preview={preview === "link"} />;
  return (
    <DetailScreen
      stack={stack}
      following={following.includes(stack.author.id)}
      openComposer={comment === "1"}
      fromCreate={from === "create"}
      openChoose={choose === "picks"}
    />
  );
}
