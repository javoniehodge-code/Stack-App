import type { Metadata } from "next";
import { linkMeta } from "@/lib/linkMeta";
import { cache } from "react";
import { redirect } from "next/navigation";
import { bucketPath, fetchBucketPage } from "@/lib/buckets";
import { fetchCurrentHandle } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import BucketLinkPage from "./BucketLinkPage";
import BucketScreen from "./BucketScreen";

// A bucket's page, /{username}/lists/{slug} (Phase 4, PR 2). Unsorted (/…/lists/unsorted) is its owner's only.
// What the viewer may see is decided by bucket_page in the database; null shows "Not available".
const clean = (h: string) => decodeURIComponent(h).replace(/^@/, "").toLowerCase();
const cleanSlug = (s: string) => decodeURIComponent(s).toLowerCase();

// When the server read the page (per request; this page is never cached as a whole).
const readTime = () => Date.now();

// Once per request, as the viewer: the page, its title and its colour.
const find = cache(async (handle: string, slug: string) => {
  try {
    return await fetchBucketPage(await createClient(), clean(handle), cleanSlug(slug));
  } catch {
    return null;
  }
});

export async function generateMetadata({ params }: PageProps<"/[handle]/lists/[slug]">): Promise<Metadata> {
  const { handle, slug } = await params;
  const page = await find(handle, slug);
  if (!page) return { title: "Not available", robots: { index: false } };
  // A private one or Unsorted (its owner, signed in) keeps the default preview, like the picture.
  if (page.bucket.visibility === "private" || page.bucket.unsorted) return { title: `${page.bucket.name} · @${page.owner.handle}`, robots: { index: false } };
  // Link previews (link previews pack § 2): "{List} · {First name}'s list" and "{N} to do · {M} done".
  const first = page.owner.name.trim().split(/\s+/)[0] || page.owner.handle;
  const done = page.items.filter((i) => i.done_at).length;
  const description = `${page.items.length - done} to do · ${done} done`;
  return {
    title: `${page.bucket.name} · @${page.owner.handle}`,
    description,
    ...linkMeta(`${page.bucket.name} · ${first}’s list`, description, "article"),
    // Only Public buckets are for search engines.
    ...(page.bucket.visibility !== "public" ? { robots: { index: false } } : {}),
  };
}

export default async function BucketPage({ params, searchParams }: PageProps<"/[handle]/lists/[slug]">) {
  const { handle, slug } = await params;
  const { preview } = await searchParams;
  const page = await find(handle, slug);
  if (!page) {
    // A username its owner has since changed: the same bucket under the current one.
    const current = await fetchCurrentHandle(await createClient(), clean(handle));
    if (current && current !== clean(handle)) redirect(bucketPath(current, cleanSlug(slug)) + (preview === "link" ? "?preview=link" : ""));
  }
  // The link page (sharing pack § 5): signed out, or the share screen's Link tab (?preview=link). Never Unsorted.
  if (page && !page.bucket.unsorted && (preview === "link" || !(await getViewerId(await createClient())))) return <BucketLinkPage page={page} preview={preview === "link"} />;
  // When it was read: a copy the browser keeps for Back (the router's cache) is read again on arrival.
  return <BucketScreen page={page} readAt={readTime()} />;
}
