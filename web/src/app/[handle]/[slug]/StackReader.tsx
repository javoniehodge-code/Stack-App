"use client";

import { useAuth } from "@/components/AppProviders";
import type { Stack } from "@/lib/types";
import DetailScreen from "../../s/[id]/DetailScreen";
import { BrowseArrows, BrowseBox, BrowseTabs } from "./BrowseNav";
import { useBrowse } from "./useBrowse";

/**
 * The Stack page, with the Stacks around it (Stack browsing pack, Dec 31): a tab on each side on a phone, the list's
 * box beside the Stack on a wide desktop, round arrows in between, and ← → on a keyboard (useBrowse).
 */
export default function StackReader({ opened, followingIds, openComposer, fromCreate, openChoose }: { opened: Stack; followingIds: string[]; openComposer: boolean; fromCreate: boolean; openChoose: boolean }) {
  const { viewer } = useAuth();
  const b = useBrowse(opened, viewer?.id ?? null);
  const { current, show } = b;
  return (
    <DetailScreen
      key={current.id}
      stack={current}
      following={followingIds.includes(current.author.id)}
      openComposer={current.id === opened.id && openComposer}
      fromCreate={current.id === opened.id && fromCreate}
      openChoose={current.id === opened.id && openChoose}
      reader={{
        onDeleted: b.onDeleted,
        nav: b.nav ? <BrowseSteps b={b} /> : null,
        aside: b.nav && b.seq ? <BrowseBox seq={b.seq} rows={b.rows} cur={b.cur} onOpen={(r) => show(r, b.rows.findIndex((x) => x.id === r.id) < b.i ? -1 : 1)} /> : null,
      }}
    />
  );
}

/** The side tabs (phones) and the round arrows (narrower desktop windows). */
export function BrowseSteps({ b }: { b: ReturnType<typeof useBrowse> }) {
  const { prevRow, nextRow, show } = b;
  return (
    <>
      <BrowseTabs prev={prevRow} next={nextRow} onPrev={() => show(prevRow, -1)} onNext={() => show(nextRow, 1)} />
      <BrowseArrows prev={prevRow} next={nextRow} onPrev={() => show(prevRow, -1)} onNext={() => show(nextRow, 1)} />
    </>
  );
}
