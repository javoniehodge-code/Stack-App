import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { editDraftToDraft, fetchEditDraft, fetchEditTarget, withPickIds } from "@/lib/drafts";
import { createClient, getViewerId } from "@/lib/supabase/server";
import CreateScreen from "./CreateScreen";

export const metadata: Metadata = { title: "Edit Stack" };

/**
 * ?edit=<id> edits one of your published stacks. Unsaved edits live in a draft that points at the stack
 * (edit_of); opening the stack again reopens them. A new stack is /new and a draft is /drafts/<id>; older
 * /create and /create?draft=<id> links go there. `&from=drafts`: opened from Profile › Drafts (P8), so leaving returns
 * there.
 */
export default async function CreatePage({ searchParams }: PageProps<"/create">) {
  const { draft, edit, from } = await searchParams;
  if (typeof draft === "string") redirect(`/drafts/${encodeURIComponent(draft)}`);
  if (typeof edit !== "string") redirect("/new");
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  if (!viewerId || !/^[0-9a-f-]{36}$/i.test(edit)) redirect("/new");
  // The Stack and any edits saved earlier, read at the same time (both only ever the viewer's own). The edits are used
  // only when the Stack is theirs and published; otherwise start from the stack as it is.
  const [found, pending] = await Promise.all([fetchEditTarget(sb, viewerId, edit), fetchEditDraft(sb, viewerId, edit)]);
  if (!found) redirect("/new");
  const initial = pending ? editDraftToDraft(pending, found.live) : found.live;
  const target = pending?.base_version ? { ...found.target, baseVersion: pending.base_version } : found.target;
  return <CreateScreen key={`edit-${target.stackId}`} initial={withPickIds(initial)} start="build" edit={target} fromDrafts={from === "drafts"} />;
}
