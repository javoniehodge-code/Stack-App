import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { fetchEditTarget, stackToDraft, withPickIds } from "@/lib/drafts";
import { MAX_TITLE, stackTheme } from "@/lib/format";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
import { createClient, getViewerId } from "@/lib/supabase/server";
import type { Draft } from "@/lib/types";
import CreateScreen from "../create/CreateScreen";
import NewStack from "./NewStack";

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
/** A Stack's lines under fresh ids (see duplicateOf). */
const freshIds = (sections: Draft["sections"]) =>
  sections.map((sec) => ({
    ...sec,
    lines: sec.lines.map((line) =>
      typeof line.id === "string" && UUID.test(line.id) && (line.format === "num" || line.format === "bullet")
        ? { ...line, id: crypto.randomUUID(), pendingId: undefined }
        : { ...line, id: undefined, pendingId: undefined },
    ),
  }));

/**
 * Remix (10i, Dec 13): someone else's published Stack you can open, whose author allows remixes. Your unpublished
 * remix draft of it if you have one (`{ draft }`); otherwise a copy with the same title (no "(copy)"), picks under new
 * ids with their links and dates, and `forkedFromId` set, so publishing links back to it. Null when there's nothing
 * to remix (signed out, your own, not published or not yours to open, or remixing is off).
 */
async function remixOf(id: string): Promise<{ draft: string } | Draft | null> {
  if (!UUID.test(id)) return null;
  const sb = await createClient();
  const viewerId = await getViewerId(sb);
  if (!viewerId) return null;
  const [{ data: row }, { data: tags }, { data: mine }] = await Promise.all([
    sb.from("stacks").select("*, author:profiles!author_id(allow_remix)").eq("id", id).eq("status", "published").maybeSingle(),
    sb.from("stack_tags").select("tag").eq("stack_id", id),
    sb.from("drafts").select("id").eq("owner_id", viewerId).eq("remixed_from", id).is("edit_of", null).order("updated_at", { ascending: false }).limit(1),
  ]);
  if (!row || row.author_id === viewerId || row.author?.allow_remix === false) return null;
  if (mine?.length) return { draft: mine[0].id };
  const live = stackToDraft(
    row,
    (tags ?? []).map((t) => t.tag as string),
  );
  const theme = live.theme ?? stackTheme({ title: live.title });
  return withPickIds({ ...live, id: null, sections: freshIds(live.sections), forkedFromId: id, visibility: "public", theme, earns: null, earnsLinks: null });
}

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
  const sections = freshIds(live.sections);
  // The theme it shows, worked out from the original title before that changes (a Stack without a stored theme shows
  // the one its title suggests, and "(copy)" could suggest another).
  const theme = live.theme ?? stackTheme({ title: live.title });
  return withPickIds({ ...live, id: null, title: copyTitle(live.title), sections, forkedFromId: null, theme, earns: null, earnsLinks: null });
}

/**
 * A new stack, opening on Build with the caret in the title. It becomes /drafts/<id> once its first save lands.
 * ?duplicate=<id>: a copy of one of your Stacks instead, saved (as a draft) only once you change something.
 * ?remix=<id>: your remix of someone else's Stack (remixOf): your draft of it, or a copy saved once you change something.
 */
export default async function NewPage({ searchParams }: PageProps<"/new">) {
  const { duplicate, remix } = await searchParams;
  if (typeof remix === "string") {
    const r = await remixOf(remix);
    if (r && "draft" in r) redirect(`/drafts/${r.draft}`);
    if (r) return <CreateScreen key={`remix-${remix}`} initial={r} start="build" copy />;
  }
  const copy = typeof duplicate === "string" ? await duplicateOf(duplicate) : null;
  if (copy) return <CreateScreen key={`duplicate-${duplicate}`} initial={copy} start="build" copy />;
  // A plain new Stack: signed out too, as a guest draft on this device (NewStack).
  return <NewStack startPick={crypto.randomUUID()} />;
}
