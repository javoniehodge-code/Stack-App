"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { useAuth } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import cards from "@/components/Cards.module.css";
import { plural, stackTheme, timeAgo } from "@/lib/format";
import { useEngagement, useEngagementLookup } from "@/lib/store";
import type { DraftSummary } from "@/lib/drafts";
import type { MyRepost, Stack } from "@/lib/types";
import { GridCard, Tile, TileBadge } from "@/components/StackCards";
import EditLinksSheet from "./EditLinksSheet";
import EditProfileSheet from "./EditProfileSheet";
import MyStacks, { type LeaveModes, type StackList, useStackLists } from "./MyStacks";
import ProfileMenu from "./ProfileMenu";
import { ProfileBar, ProfileFooter, ProfileHero } from "./ProfileHead";
import { matchesQuery, NoMatch, SEARCH_FROM, SearchBox } from "./ProfileSearch";
import { BucketsSoon, ConnectTab, LayoutIcon, ProfileTabs, TabMenu, TabMenuDivider, TabMenuRow } from "./ProfileTabs";
import { type Layout, useLayout } from "./useLayout";
import p from "./Profile.module.css";

export type ProfileTab = "mine" | "buckets" | "saved" | "reposts" | "drafts" | "connect";

/** Your profile's tabs (P2). Buckets is a "coming soon" tab for now (decision 9, amended Dec 1); Drafts has no count.
 * Stacks ▾ and Drafts ▾ have menus (P5b, P8). */
const TABS: { key: ProfileTab; label: string; menu?: boolean }[] = [
  { key: "mine", label: "Stacks", menu: true },
  { key: "buckets", label: "Buckets" },
  { key: "saved", label: "Saved" },
  { key: "reposts", label: "Reposts" },
  { key: "drafts", label: "Drafts", menu: true },
  { key: "connect", label: "Connect" },
];
/** A list that couldn't be read shows "Couldn't load", never as empty (P4a). */
export type ProfileList = "mine" | "saved" | "reposts" | "drafts";
type Data = { mine: Stack[]; saved: Stack[]; reposts: MyRepost[]; drafts: DraftSummary[]; counts: { followers: number; following: number }; failed: ProfileList[] };

export default function ProfileScreen({ data }: { data: Data | null }) {
  const { viewer, requireAuth } = useAuth();
  const router = useRouter();
  const [editing, setEditing] = useState<null | "profile" | "links">(null);
  // Stacks ▾ / Drafts ▾: open while set.
  const [menu, setMenu] = useState<null | "mine" | "drafts">(null);
  // The tab (?tab=), the Stacks list (?list=private) and the search (?q=) live in the address, so a refresh, or Back
  // from a Stack opened here, comes back to them. Changes replace the current history entry instead of adding one, so
  // they never add steps to Back.
  const params = useSearchParams();
  const param = params.get("tab");
  const tab = TABS.some((t) => t.key === param) ? (param as ProfileTab) : "mine";
  const list: StackList = params.get("list") === "private" ? "hidden" : "public";
  const query = params.get("q") ?? "";
  const replaceParams = (set: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(set)) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    // Null state: Next then records the new address as its own and updates useSearchParams (as in Explore).
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  };
  // Move mode (P6) registers here while it's on; switching tabs or lists ends it first (02 §1.3), stepping back over its
  // history entry so no stray Back step is left.
  const leaveRef = useRef<LeaveModes | null>(null);
  const leaveModes = (then: () => void) => (leaveRef.current ? leaveRef.current(then) : then());
  const selectTab = (t: ProfileTab) => {
    // Tapping the selected Stacks or Drafts tab opens its menu (02 §1.3).
    if (t === tab && (t === "mine" || t === "drafts")) return setMenu(t);
    setMenu(null);
    // Switching tabs clears the search (02 §1.9a); the Stacks list stays.
    leaveModes(() => replaceParams({ tab: t === "mine" ? null : t, q: null }));
  };
  // Switching lists clears the search too.
  const setList = (l: StackList) => leaveModes(() => replaceParams({ list: l === "hidden" ? "private" : null, q: null }));
  // Stacks deleted here (P6) stay hidden, even if a refresh with older data comes back.
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const setQuery = (q: string) => replaceParams({ q: q || null });

  const lists = useStackLists((data?.mine ?? []).filter((st) => !removed.has(st.id)));
  const [stacksLayout, setStacksLayout] = useLayout(viewer?.id ?? "", "mine");
  const [draftsLayout, setDraftsLayout] = useLayout(viewer?.id ?? "", "drafts");

  if (!viewer || !data) {
    return (
      <main className={`${shell.screen} ${p.page} ${p.gate}`}>
        <h1 className={p.gateTitle}>Sign in to see your profile</h1>
        <div className={p.gateText}>Create a free account to save your lists and follow people.</div>
        <button className={p.gateButton} onClick={() => requireAuth(null, "Create a free account to save your lists and follow people.")}>
          Sign in / Create account
        </button>
      </main>
    );
  }

  return (
    <main className={`${shell.screen} ${p.page}`}>
      {/* The share card shows the Public count only (your Invite Only and Private Stacks aren't counted). */}
      <ProfileBar right={<ProfileMenu profile={viewer} publicCount={lists.public.length} />}>
        <span className={p.wordmark}>
          stack<span className={p.wordmarkDot}>.</span>
        </span>
      </ProfileBar>
      <div className={p.scroll}>
        <ProfileHero profile={viewer} stackCount={lists.public.length + lists.hidden.length} followers={data.counts.followers} following={data.counts.following} />
        <ProfileTabs
          tabs={TABS.map((t) => (t.key === "mine" && list === "hidden" ? { ...t, label: "🔒 Private" } : t))}
          selected={tab}
          onSelect={selectTab}
          menu={
            menu === "mine" && tab === "mine" ? (
              <TabMenu label="Stacks" onClose={() => setMenu(null)}>
                {(close) => (
                  <>
                    {(["public", "hidden"] as const).map((l) => (
                      <TabMenuRow
                        key={l}
                        icon={l === "public" ? "🌐" : "🔒"}
                        label={l === "public" ? "Public" : "Private & Invite Only"}
                        count={lists[l].length}
                        checked={list === l}
                        // After the menu's own history step is gone, so the change replaces the page's entry.
                        onClick={() => close(() => setList(l))}
                      />
                    ))}
                    <TabMenuDivider />
                    <LayoutRow layout={stacksLayout} set={setStacksLayout} close={close} />
                  </>
                )}
              </TabMenu>
            ) : menu === "drafts" && tab === "drafts" ? (
              <TabMenu label="Drafts" onClose={() => setMenu(null)}>
                {(close) => (
                  <>
                    <LayoutRow layout={draftsLayout} set={setDraftsLayout} close={close} />
                    <TabMenuDivider />
                    {/* Until press-and-hold and Select (P6/P7): deleting drafts is in Manage stacks › Drafts. */}
                    <TabMenuRow icon="🗑️" label="Delete drafts" onClick={() => close(() => router.push("/settings/stacks?filter=drafts"))} />
                  </>
                )}
              </TabMenu>
            ) : null
          }
        />
        <div>
          {(["mine", "saved", "reposts", "drafts"] as const).includes(tab as ProfileList) && data.failed.includes(tab as ProfileList) ? (
            <ReadFailed what={{ mine: "your stacks", saved: "your saved stacks", reposts: "your reposts", drafts: "your drafts" }[tab as ProfileList]} />
          ) : (
            <>
              {tab === "drafts" && <Drafts drafts={data.drafts} layout={draftsLayout} />}
              {tab === "saved" && <Saved saved={data.saved} query={query} onQuery={setQuery} />}
              {/* Keyed by list: a new list starts with its own (empty) search. */}
              {tab === "mine" && <MyStacks key={list} stacks={lists[list]} list={list} layout={stacksLayout} query={query} onQuery={setQuery} onDeleted={(id) => setRemoved((r) => new Set(r).add(id))} leaveRef={leaveRef} />}
              {tab === "reposts" && <Reposts reposts={data.reposts} />}
            </>
          )}
          {tab === "buckets" && <BucketsSoon />}
          {tab === "connect" && <ConnectTab profile={viewer} onEditLinks={() => setEditing("links")} />}
        </div>
        <ProfileFooter />
      </div>
      {editing === "profile" && <EditProfileSheet onClose={() => setEditing(null)} />}
      {editing === "links" && <EditLinksSheet onClose={() => setEditing(null)} />}
    </main>
  );
}

/** Show as list / Show as grid, in Stacks ▾ and Drafts ▾. */
function LayoutRow({ layout, set, close }: { layout: Layout; set: (l: Layout) => void; close: (then?: () => void) => void }) {
  const toList = layout === "grid";
  return (
    <TabMenuRow
      icon={<LayoutIcon list={toList} />}
      label={toList ? "Show as list" : "Show as grid"}
      onClick={() => {
        set(toList ? "list" : "grid");
        close();
      }}
    />
  );
}

/** A list that couldn't be read: says so, with Try again (never the empty message). */
function ReadFailed({ what }: { what: string }) {
  const router = useRouter();
  return (
    <div className={p.readFailed} role="alert">
      <div>{`Couldn't load ${what}.`}</div>
      <button type="button" className={p.retry} onClick={() => router.refresh()}>
        Try again
      </button>
    </div>
  );
}

/** Your drafts as tiles (P4a; screenshot 14): the band in the chosen theme, a dashed Draft badge, the first lines and
 * when it was last edited. Tapping one opens it in the editor. Deleting is in Manage stacks until P6/P7. */
function Drafts({ drafts, layout }: { drafts: DraftSummary[]; layout: Layout }) {
  const router = useRouter();
  if (drafts.length === 0) return <div className={cards.empty}>No drafts. Anything you start and leave lands here.</div>;
  return (
    <div className={layout === "list" ? p.rowList : p.tileGrid}>
      {drafts.map((d) => {
        const theme = d.theme ?? stackTheme({ title: d.title || "Untitled Stack" });
        const when = timeAgo(d.updatedAt);
        return (
          <Tile
            key={d.id}
            emoji={theme.emoji}
            color={theme.color}
            badge={<TileBadge kind="draft" />}
            title={d.title || "Untitled Stack"}
            lines={d.preview.map((text, i) => ({ num: String(i + 1).padStart(2, "0"), text }))}
            count={plural(d.lineCount, "line")}
            meta={`Edited ${when === "just now" ? when : `${when} ago`}`}
            onOpen={() => router.push(`/drafts/${d.id}`)}
            row={layout === "list"}
          />
        );
      })}
    </div>
  );
}

/** Your reposts as tiles (P4a; screenshot 22): the maker's @handle, no note (the stored note is untouched). */
function Reposts({ reposts }: { reposts: MyRepost[] }) {
  if (reposts.length === 0) return <div className={cards.empty}>No reposts yet. Tap ↻ on any stack to share it here.</div>;
  return (
    <div className={p.tileGrid}>
      {reposts.map((r) => (
        <RepostTile key={r.stack.id} stack={r.stack} />
      ))}
    </div>
  );
}

function RepostTile({ stack }: { stack: Stack }) {
  const e = useEngagement(stack);
  // Undone from the stack page in this session.
  if (!e.reposted) return null;
  return <GridCard stack={stack} repost />;
}

/** Your saved stacks as tiles (P4a; screenshot 21). A tile's bookmark unsaves it and it goes, with "Removed from Saved"
 * (P12; #21b). Search shows from 7 saved stacks. */
function Saved({ saved, query: initial, onQuery }: { saved: Stack[]; query: string; onQuery: (q: string) => void }) {
  // Typed here, mirrored to the address (?q=).
  const [query, setQuery] = useState(initial);
  const engagementOf = useEngagementLookup();
  const rows = saved.filter((st) => engagementOf(st).saved);
  const searching = rows.length >= SEARCH_FROM;
  const shown = searching ? rows.filter((st) => matchesQuery(st, query)) : rows;
  return (
    <>
      {searching && <SearchBox
          value={query}
          onChange={(q) => {
            setQuery(q);
            onQuery(q);
          }}
          placeholder="Search saved stacks"
        />}
      {shown.length > 0 && (
        <div className={p.tileGrid}>
          {shown.map((st) => (
            <GridCard key={st.id} stack={st} saved />
          ))}
        </div>
      )}
      {shown.length === 0 && (rows.length > 0 ? <NoMatch query={query} /> : <div className={cards.empty}>Nothing saved yet.</div>)}
    </>
  );
}
