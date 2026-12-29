import "server-only";
import { notFound } from "next/navigation";
import { createClient, getViewerId } from "@/lib/supabase/server";

/**
 * The reports inbox is for reviewers only (private.moderators). Anyone else, signed in or not, gets the app's Not
 * found, so the page doesn't even say it exists. This is only the first check: every mod_* function refuses anyone
 * who isn't a reviewer in the database too, and the reports themselves live where the API can't reach them.
 */
export async function requireReviewer() {
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  if (!viewerId) notFound();
  const { data, error } = await sb.rpc("am_moderator");
  if (error || data !== true) notFound();
  return { sb, viewerId };
}

/**
 * The numbers on the Team inbox's Reports / Feedback switch (open reports, new feedback). Null when they can't be read
 * (say, before the team inbox migration reaches the database): the switch then shows the words alone.
 */
export async function inboxCounts(sb: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await sb.rpc("mod_inbox_counts");
  if (error || !data || typeof data !== "object") return null;
  const d = data as { reports?: unknown; feedback?: unknown };
  return { reports: Number(d.reports) || 0, feedback: Number(d.feedback) || 0 };
}
