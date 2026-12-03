import { redirect } from "next/navigation";

/**
 * /settings/stacks, Manage stacks before Profile v2 (retired in P10): an old link or bookmark opens the same list on
 * your profile instead, in place of this address (so Back doesn't land here). ?filter=drafts → Drafts; private or
 * unlisted → Private & Invite Only; anything else → Stacks. Signed out, the profile asks to sign in.
 */
export default async function OldManageStacks({ searchParams }: PageProps<"/settings/stacks">) {
  const { filter } = await searchParams;
  if (filter === "drafts") redirect("/profile?tab=drafts");
  if (filter === "private" || filter === "unlisted") redirect("/profile?list=private");
  redirect("/profile");
}
