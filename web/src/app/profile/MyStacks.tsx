"use client";

import { useState } from "react";
import { GridCard } from "@/components/StackCards";
import { useVisibilityLookup } from "@/lib/store";
import type { Profile, Stack } from "@/lib/types";
import { matchesQuery, NoMatch, SEARCH_FROM, SearchBox } from "./ProfileSearch";
import type { Layout } from "./useLayout";
import p from "./Profile.module.css";

export type StackList = "public" | "hidden";

/** Your Stacks for each list in Stacks ▾ (P5b): Public, or Private & Invite Only, with visibility changed in this session. */
export function useStackLists(stacks: Stack[]) {
  const visibilityOf = useVisibilityLookup();
  const pub = stacks.filter((st) => visibilityOf(st) === "public");
  const hidden = stacks.filter((st) => visibilityOf(st) !== "public");
  return { public: pub, hidden };
}

/**
 * Your own Stacks tab (P5b; 02 §1.4, screenshots 01–04): the list chosen in Stacks ▾, as tiles or rows, with the
 * featured Stack first (pins replace it in P5a). Search shows from 7 Stacks.
 */
export default function MyStacks({
  profile,
  stacks,
  list,
  layout,
  query: initial,
  onQuery,
}: {
  profile: Profile;
  stacks: Stack[];
  list: StackList;
  layout: Layout;
  /** The search from the address (?q=); typing here mirrors it back there. */
  query: string;
  onQuery: (q: string) => void;
}) {
  const [query, setQuery] = useState(initial);
  // Only a Public Stack shows as pinned.
  const pinned = list === "public" ? profile.pinned_stack_id : null;
  const rows = [...stacks].sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned));
  const searching = rows.length >= SEARCH_FROM;
  const shown = searching ? rows.filter((st) => matchesQuery(st, query)) : rows;

  return (
    <>
      {list === "hidden" && <div className={p.listNote}>🔒 Only you see this list. Invite Only stacks open for anyone with the link.</div>}
      {searching && <SearchBox
          value={query}
          onChange={(q) => {
            setQuery(q);
            onQuery(q);
          }}
          placeholder="Search your stacks"
        />}
      {shown.length > 0 && (
        <div className={layout === "list" ? p.rowList : p.tileGrid}>
          {shown.map((st) => (
            <GridCard key={st.id} stack={st} pinned={st.id === pinned} row={layout === "list"} />
          ))}
        </div>
      )}
      {shown.length === 0 && (rows.length > 0 ? <NoMatch query={query} /> : <div className={p.listEmpty}>{list === "public" ? "No stacks yet." : "No Private or Invite Only stacks."}</div>)}
    </>
  );
}
