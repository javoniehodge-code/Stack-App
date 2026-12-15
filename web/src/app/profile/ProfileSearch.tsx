"use client";

import { SearchIcon } from "@/components/icons";
import { flatten } from "@/lib/format";
import type { Stack } from "@/lib/types";
import p from "./Profile.module.css";

/** Search shows once the list on screen has more than this many (02 §1.9a). */
export const SEARCH_FROM = 7;

/** A Stack matches when its title or one of its lines contains the query (any case). */
export function matchesQuery(stack: Stack, query: string) {
  const q = query.trim().toLowerCase();
  return !q || stack.title.toLowerCase().includes(q) || flatten(stack).some((l) => l.text.toLowerCase().includes(q));
}

/** The search box above Stacks and Saved (03 "Search box", #01b, #21): a white pill with ✕ while there's text. */
export function SearchBox({
  value,
  onChange,
  placeholder,
  plClosed = false,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  /** Plain look: hidden until the magnifier beside the pills opens it (Javonie, Dec 15). Party always shows it. */
  plClosed?: boolean;
}) {
  return (
    <div className={p.searchWrap} data-profile-search="" data-pl-closed={plClosed || undefined}>
      <label className={p.search}>
        <SearchIcon size={15} color="oklch(22% 0.04 300)" width={2.4} />
        <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} enterKeyHint="search" />
        {value && (
          <button type="button" className={p.searchClear} onClick={() => onChange("")} aria-label="Clear search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </label>
    </div>
  );
}

/** "Nothing matches “…”." */
export const NoMatch = ({ query }: { query: string }) => <div className={p.noMatch}>{`Nothing matches “${query.trim()}”.`}</div>;
