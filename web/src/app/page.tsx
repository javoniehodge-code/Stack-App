import FeedScreen from "./FeedScreen";
import { fetchBucketTiles } from "@/lib/buckets";
import { fetchFeed, fetchFollowing } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";

export default async function FeedPage() {
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  // Your buckets for the bucket list above the feed (signed out: none).
  const [stacks, following, buckets] = await Promise.all([
    fetchFeed(sb, viewerId, { page: 0, following: false }),
    fetchFollowing(sb, viewerId),
    viewerId ? fetchBucketTiles(sb, viewerId) : Promise.resolve([]),
  ]);
  return <FeedScreen initial={stacks} following={following} buckets={buckets} bucketsOwner={viewerId} />;
}
