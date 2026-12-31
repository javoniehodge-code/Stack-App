import type { Metadata } from "next";
import { linkMeta } from "@/lib/linkMeta";
import { notFound, redirect } from "next/navigation";
import { fetchBucketTiles } from "@/lib/buckets";
import { profilePath } from "@/lib/links";
import { fetchCurrentHandle, fetchFollowCounts, fetchFollowing, fetchProfileByHandle, fetchUserReposts, fetchVisitorStacks } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import UserScreen from "../u/[handle]/UserScreen";

// A profile at its readable address, /{username} (agreed Nov 27). A username its owner has since changed forwards to
// the current one; /u/{username} forwards here.
const clean = (h: string) => decodeURIComponent(h).replace(/^@/, "").toLowerCase();

export async function generateMetadata({ params }: PageProps<"/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const profile = await fetchProfileByHandle(await createClient(), clean(handle));
  if (!profile) return { title: "Profile not found" };
  // Link previews (link previews pack § 2): "{Name} (@{handle})", the bio or "Stacks by @{handle}".
  const title = `${profile.name} (@${profile.handle})`;
  const description = profile.bio?.trim() || `Stacks by @${profile.handle}`;
  return { title, description, ...linkMeta(title, description, "profile") };
}

export default async function ProfilePage({ params, searchParams }: PageProps<"/[handle]">) {
  const { handle } = await params;
  const { preview } = await searchParams;
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  // Who the viewer follows doesn't depend on the profile: started now, not after it.
  const followingP = fetchFollowing(sb, viewerId);
  const profile = await fetchProfileByHandle(sb, clean(handle));
  if (!profile) {
    const current = await fetchCurrentHandle(sb, clean(handle));
    if (current) redirect(profilePath(current) + (preview === "link" ? "?preview=link" : ""));
    notFound();
  }
  // The link page (sharing pack § 4): signed out, or the share screen's Link tab (?preview=link, also for the owner).
  const link = preview === "link" ? "preview" : !viewerId ? "out" : undefined;
  if (profile.id === viewerId && !link) redirect("/profile");
  // Their public lists (bucket_tiles gives a visitor only those, and none between people who block each other) and
  // their reposts.
  const [stacks, counts, following, buckets, reposts] = await Promise.all([
    // The link page lists only Public Stacks, also in the owner's preview.
    // A list that can't be read shows "Couldn't load" with Try again (null), never "No stacks yet".
    fetchVisitorStacks(sb, link ? null : viewerId, profile.id).catch(() => null),
    fetchFollowCounts(sb, profile.id),
    followingP,
    // Their public lists only (bucket_tiles), and the link page shows only what anyone signed out can see.
    fetchBucketTiles(sb, profile.id),
    fetchUserReposts(sb, link ? null : viewerId, profile.id).catch(() => null),
  ]);
  // The link page has the same three tabs (profile tabs pack; Javonie, Dec 31). Only public lists, also in the owner's
  // own preview (where bucket_tiles would give them all of theirs).
  return <UserScreen profile={profile} stacks={stacks ?? []} stacksFailed={stacks === null} repostsFailed={reposts === null} counts={counts} following={following.includes(profile.id)} buckets={buckets.filter((b) => b.visibility === "public" && !b.unsorted)} reposts={reposts ?? []} link={link} />;
}
