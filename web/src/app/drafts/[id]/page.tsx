import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { blankDraft, fetchDraft, recordToDraft, withPickIds } from "@/lib/drafts";
import { createClient, getViewerId } from "@/lib/supabase/server";
import CreateScreen from "../../create/CreateScreen";

export const metadata: Metadata = { title: "Draft" };

/** One of your drafts, reopened at the step it reached (an older Title or Description step opens on Build). Edits to
 *  a published stack open as that stack's edit. `?from=drafts`: a tap in Profile › Drafts (P8), which opens Build
 *  instead (the editor then drops it from the address, so a refresh reopens at the saved step). */
export default async function DraftPage({ params, searchParams }: PageProps<"/drafts/[id]">) {
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const fromDrafts = from === "drafts";
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  // Signed out: the editor's own sign-in prompt.
  if (!viewerId) return <CreateScreen key="signed-out" initial={blankDraft()} start="build" startPick={crypto.randomUUID()} />;
  const draft = await fetchDraft(sb, viewerId, id);
  if (!draft) notFound();
  if (draft.edit_of) redirect(`/create?edit=${draft.edit_of}${fromDrafts ? "&from=drafts" : ""}`);
  return <CreateScreen key={`draft-${draft.id}`} initial={withPickIds(recordToDraft(draft))} start={fromDrafts ? "build" : draft.step} startPick={crypto.randomUUID()} />;
}
