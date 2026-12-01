import type { Metadata } from "next";
import { fetchDrafts } from "@/lib/drafts";
import { fetchAuthorStacks, fetchFollowCounts, fetchMyReposts, fetchSaved } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import ProfileScreen, { type ProfileList } from "./ProfileScreen";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  if (!viewerId) return <ProfileScreen data={null} />;
  // Each list is read strictly: one that fails shows "Couldn't load" on its tab instead of looking empty (P4a).
  const [mine, saved, reposts, drafts, counts] = await Promise.allSettled([
    fetchAuthorStacks(sb, viewerId, viewerId, true),
    fetchSaved(sb, viewerId, true),
    fetchMyReposts(sb, viewerId, true),
    fetchDrafts(sb, viewerId, true),
    fetchFollowCounts(sb, viewerId),
  ]);
  const failed: ProfileList[] = [];
  const got = <T,>(r: PromiseSettledResult<T>, list: ProfileList, empty: T): T => {
    if (r.status === "fulfilled") return r.value;
    failed.push(list);
    return empty;
  };
  const data = {
    mine: got(mine, "mine", []),
    saved: got(saved, "saved", []),
    reposts: got(reposts, "reposts", []),
    drafts: got(drafts, "drafts", []),
    counts: counts.status === "fulfilled" ? counts.value : { followers: 0, following: 0 },
    failed,
  };
  return <ProfileScreen key={viewerId} data={data} />;
}
