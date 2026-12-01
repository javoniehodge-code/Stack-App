import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { profilePath } from "@/lib/links";
import { fetchCurrentHandle, fetchFollowCounts, fetchFollowing, fetchProfileByHandle, fetchProfileLists } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import UserScreen from "../u/[handle]/UserScreen";

// A profile at its readable address, /{username} (agreed Nov 27). A username its owner has since changed forwards to
// the current one; /u/{username} forwards here.
const clean = (h: string) => decodeURIComponent(h).replace(/^@/, "").toLowerCase();

export async function generateMetadata({ params }: PageProps<"/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const profile = await fetchProfileByHandle(await createClient(), clean(handle));
  if (!profile) return { title: "Profile not found" };
  return { title: `${profile.name} (@${profile.handle})`, description: profile.bio || `Stacks by @${profile.handle}` };
}

export default async function ProfilePage({ params }: PageProps<"/[handle]">) {
  const { handle } = await params;
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  // Who the viewer follows doesn't depend on the profile: started now, not after it.
  const followingP = fetchFollowing(sb, viewerId);
  const profile = await fetchProfileByHandle(sb, clean(handle));
  if (!profile) {
    const current = await fetchCurrentHandle(sb, clean(handle));
    if (current) redirect(profilePath(current));
    notFound();
  }
  if (profile.id === viewerId) redirect("/profile");
  const [{ stacks, reposts }, counts, following] = await Promise.all([fetchProfileLists(sb, viewerId, profile.id), fetchFollowCounts(sb, profile.id), followingP]);
  return <UserScreen profile={profile} stacks={stacks} reposts={reposts} counts={counts} following={following.includes(profile.id)} />;
}
