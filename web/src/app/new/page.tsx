import type { Metadata } from "next";
import { blankDraft, fetchEditTarget, withPickIds } from "@/lib/drafts";
import { MAX_TITLE } from "@/lib/format";
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { Draft } from "@/lib/types";
import CreateScreen from "../create/CreateScreen";

export const metadata: Metadata = { title: "New Stack" };

/** "{title} (copy)", kept within the title limit. */
function copyTitle(title: string) {
  const suffix = " (copy)";
  const t = title.trim();
  return (t.length + suffix.length > MAX_TITLE ? t.slice(0, MAX_TITLE - suffix.length).trimEnd() : t) + suffix;
}

/**
 * A copy of one of your own published Stacks (Duplicate, Dec 5; DU-2 to DU-5): everything it has, the title as
 * "{title} (copy)", the picks with new ids, and nothing that ties it to the original (no remix link). Null when it
 * isn't yours, isn't published or doesn't exist, so nothing of anyone else's is copied.
 */
async function duplicateOf(id: string): Promise<Draft | null> {
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  if (!viewerId) return null;
  const found = await fetchEditTarget(sb, viewerId, id);
  if (!found) return null;
  const { live } = found;
  // The picks lose their ids, so withPickIds gives them new ones: the copy's picks are its own.
  const sections = live.sections.map((sec) => ({ ...sec, lines: sec.lines.map((line) => ({ ...line, id: undefined, pendingId: undefined })) }));
  return withPickIds({ ...live, id: null, title: copyTitle(live.title), sections, forkedFromId: null });
}

/**
 * A new stack, opening on Build with the caret in the title. It becomes /drafts/<id> once its first save lands.
 * ?duplicate=<id>: a copy of one of your Stacks instead, saved (as a draft) only once you change something.
 */
export default async function NewPage({ searchParams }: PageProps<"/new">) {
  const { duplicate } = await searchParams;
  const copy = typeof duplicate === "string" ? await duplicateOf(duplicate) : null;
  if (copy) return <CreateScreen key={`duplicate-${duplicate}`} initial={copy} start="build" />;
  return <CreateScreen key="new" initial={blankDraft()} start="build" startPick={crypto.randomUUID()} />;
}
