import FeedScreen from "../FeedScreen";
import { fetchBucketTiles } from "@/lib/buckets";
import { fetchFeed, fetchFollowing } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { Stack } from "@/lib/types";

const NONE: Stack[] = [];

export default async function FeedPage() {
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  // Your buckets for the bucket list above the feed (signed out: none).
  const [stacks, following, buckets] = await Promise.all([
    // A failed read shows "Couldn't load stacks" with Try again on the feed, not an error page or an empty feed.
    fetchFeed(sb, viewerId, { page: 0, following: false }).catch(() => null),
    fetchFollowing(sb, viewerId),
    viewerId ? fetchBucketTiles(sb, viewerId) : Promise.resolve([]),
  ]);
  return <FeedScreen initial={stacks ?? NONE} initialFailed={stacks === null} following={following} buckets={buckets} bucketsOwner={viewerId} />;
}
