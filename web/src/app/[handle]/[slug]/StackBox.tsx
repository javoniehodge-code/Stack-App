"use client";

import { BAR_PATHS } from "@/lib/barIcons";
import { plural } from "@/lib/format";
import { BrowseBox } from "./BrowseNav";
import type { useBrowse } from "./useBrowse";

/** The box beside an open Stack on a wide desktop: the list's Stacks, each with its picks and comment count. */
export function StackBox({ b }: { b: ReturnType<typeof useBrowse> }) {
  if (!b.seq) return null;
  const seq = b.seq;
  const rows = b.rows.map((r) => ({
    id: r.id,
    title: r.title,
    emoji: r.emoji,
    color: r.color,
    meta: seq.creator ? `${r.author.name} · ${plural(r.picks, "pick")}` : [plural(r.picks, "pick"), r.category].filter(Boolean).join(" · "),
    endLabel: plural(r.comments, "comment"),
    end: (
      <>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d={BAR_PATHS.comment} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        </svg>
        {r.comments}
      </>
    ),
  }));
  return (
    <BrowseBox
      heading={seq.heading}
      rows={rows}
      cur={b.cur}
      onOpen={(id) => {
        const k = b.rows.findIndex((x) => x.id === id);
        b.show(b.rows[k], k < b.i ? -1 : 1);
      }}
    />
  );
}
