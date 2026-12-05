import type { Metadata } from "next";
import { blankDraft, fetchEditTarget, withPickIds } from "@/lib/drafts";
import { MAX_TITLE, stackTheme } from "@/lib/format";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
  // The copy's picks are its own: a pick (it has an id and a list format) keeps everything exactly as it is, under a
  // fresh id, so the editor still reads it as a pick ("Ramen at fuunji.jp" stays as typed). A line from before picks
  // keeps no id, so the editor converts it as it does when such a Stack is edited (withPickIds gives it one).
  const sections = live.sections.map((sec) => ({
    ...sec,
    lines: sec.lines.map((line) =>
      typeof line.id === "string" && UUID.test(line.id) && (line.format === "num" || line.format === "bullet")
        ? { ...line, id: crypto.randomUUID(), pendingId: undefined }
        : { ...line, id: undefined, pendingId: undefined },
    ),
  }));
  // The theme it shows, worked out from the original title before that changes (a Stack without a stored theme shows
  // the one its title suggests, and "(copy)" could suggest another).
  const theme = live.theme ?? stackTheme({ title: live.title });
  return withPickIds({ ...live, id: null, title: copyTitle(live.title), sections, forkedFromId: null, theme });
}

/**
 * A new stack, opening on Build with the caret in the title. It becomes /drafts/<id> once its first save lands.
 * ?duplicate=<id>: a copy of one of your Stacks instead, saved (as a draft) only once you change something.
 */
export default async function NewPage({ searchParams }: PageProps<"/new">) {
  const { duplicate } = await searchParams;
  const copy = typeof duplicate === "string" ? await duplicateOf(duplicate) : null;
  if (copy) return <CreateScreen key={`duplicate-${duplicate}`} initial={copy} start="build" copy />;
  return <CreateScreen key="new" initial={blankDraft()} start="build" startPick={crypto.randomUUID()} />;
}
