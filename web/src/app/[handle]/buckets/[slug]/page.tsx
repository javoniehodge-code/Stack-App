import type { Metadata, Viewport } from "next";
import { cache } from "react";
import { redirect } from "next/navigation";
import { bucketPath, fetchBucketPage, tileColor } from "@/lib/buckets";
import { themeHex } from "@/lib/format";
import { fetchCurrentHandle } from "@/lib/queries";
import { createClient, getViewerId } from "@/lib/supabase/server";
import BucketLinkPage from "./BucketLinkPage";
import BucketScreen from "./BucketScreen";

// A bucket's page, /{username}/buckets/{slug} (Phase 4, PR 2). Unsorted (/…/buckets/unsorted) is its owner's only.
// What the viewer may see is decided by bucket_page in the database; null shows "Not available".
const clean = (h: string) => decodeURIComponent(h).replace(/^@/, "").toLowerCase();
const cleanSlug = (s: string) => decodeURIComponent(s).toLowerCase();

// Once per request, as the viewer: the page, its title and its colour.
const find = cache(async (handle: string, slug: string) => {
  try {
    return await fetchBucketPage(await createClient(), clean(handle), cleanSlug(slug));
  } catch {
    return null;
  }
});

export async function generateViewport({ params }: PageProps<"/[handle]/buckets/[slug]">): Promise<Viewport> {
  const { handle, slug } = await params;
  const page = await find(handle, slug);
  return page ? { themeColor: themeHex(tileColor(page.bucket)) } : {};
}

export async function generateMetadata({ params }: PageProps<"/[handle]/buckets/[slug]">): Promise<Metadata> {
  const { handle, slug } = await params;
  const page = await find(handle, slug);
  if (!page) return { title: "Not available", robots: { index: false } };
  return {
    title: `${page.bucket.name} · @${page.owner.handle}`,
    description: `A bucket list by @${page.owner.handle}`,
    // Link previews in messages and social apps (sharing pack § 5).
    openGraph: { title: `${page.bucket.name} · ${page.owner.name}'s bucket list`, description: `A bucket list by @${page.owner.handle}` },
    // Only Public buckets are for search engines.
    ...(page.bucket.visibility !== "public" ? { robots: { index: false } } : {}),
  };
}

export default async function BucketPage({ params, searchParams }: PageProps<"/[handle]/buckets/[slug]">) {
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
  return <BucketScreen page={page} />;
}
