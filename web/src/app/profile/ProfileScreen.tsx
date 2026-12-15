"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { PROFILE_STALE } from "@/lib/navFlags";
import { openInReader, useLastReadInView } from "@/lib/reader";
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
import { SelectMode } from "./Select";
import { DeleteConfirm, deleteCopy, DraftHoldSheet } from "./StackActions";
import { useHold } from "./useHold";
import { createClient } from "@/lib/supabase/client";
import BucketsTab from "./BucketsTab";
import ProfileMenu from "./ProfileMenu";
import { ProfileBar, ProfileHero } from "./ProfileHead";
import { matchesQuery, NoMatch, SEARCH_FROM, SearchBox } from "./ProfileSearch";
import { ConnectTab, LayoutIcon, ProfileTabs, TabMenu, TabMenuDivider, TabMenuRow } from "./ProfileTabs";
import { type Layout, useLayout } from "./useLayout";
import p from "./Profile.module.css";
import { PlainActions, PlainTabs, PRIVATE_LABEL, type PrivateKey, PrivateTiles, useBucketsToDo, usePlainLook } from "./PlainProfile";

export type ProfileTab = "mine" | "buckets" | "saved" | "reposts" | "drafts" | "connect";

/** Your profile's tabs (P2). Buckets shows your buckets as tiles (Phase 4, PR 2); Drafts has no count.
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
  // Changes kept as a draft elsewhere (P8; an edit left from a Stack page): the lists here may be the browser's earlier
  // copy (Back), so they reload once.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(PROFILE_STALE) !== "1") return;
      sessionStorage.removeItem(PROFILE_STALE);
    } catch {
      return;
    }
    router.refresh();
  }, [router]);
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
  // Select mode (P7): which tab is selecting. Starting it leaves Move mode first; leaving it (Cancel, Back, a switch)
  // clears this.
  const [selecting, setSelecting] = useState<null | "mine" | "drafts">(null);
  const startSelect = (t: "mine" | "drafts") => leaveModes(() => setSelecting(t));
  const setQuery = (q: string) => replaceParams({ q: q || null });

  const lists = useStackLists((data?.mine ?? []).filter((st) => !removed.has(st.id)));
  const [stacksLayout, setStacksLayout] = useLayout(viewer?.id ?? "", "mine");
  const [draftsLayout, setDraftsLayout] = useLayout(viewer?.id ?? "", "drafts");
  // Back from scrolling through Stacks opened here: the last one read is in view (Task 9b).
  useLastReadInView(!!viewer && !!data);
  const plain = usePlainLook();
  // Plain look: the magnifier beside the pills opens the search on this tab and list (Javonie, Dec 15). Another tab or
  // list starts closed again.
  const [searchFor, setSearchFor] = useState<string | null>(null);
  const searchKey = `${tab}:${list}`;
  const searchOpen = searchFor === searchKey || !!query;
  // Focus goes to the bar once it's on screen.
  const focusSearch = useRef(false);
  useEffect(() => {
    if (!focusSearch.current) return;
    focusSearch.current = false;
    document.querySelector<HTMLInputElement>("[data-profile-search] input")?.focus();
  }, [searchFor]);
  const toDo = useBucketsToDo(viewer?.id ?? "");
  const engagementOf = useEngagementLookup();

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

  // Plain look (pack 03): Buckets, Saved, Drafts and Private are tiles; the open one is the third pill beside Stacks
  // and Reposts.
  const opened: PrivateKey | null = tab === "buckets" || tab === "saved" || tab === "drafts" ? tab : tab === "mine" && list === "hidden" ? "private" : null;
  const pickPlain = (k: "mine" | "reposts" | PrivateKey) => {
    if (k === opened || (k === "mine" && tab === "mine" && list === "public")) {
      if (k === "mine" || k === "private") return setMenu("mine");
      if (k === "drafts") return setMenu("drafts");
      return;
    }
    setMenu(null);
    const to = k === "mine" ? { tab: null, list: null } : k === "private" ? { tab: null, list: "private" } : { tab: k, list: null };
    leaveModes(() => replaceParams({ ...to, q: null }));
  };
  const plainTabs: { key: "mine" | "reposts" | PrivateKey; label: string; menu?: boolean }[] = [
    { key: "mine", label: "Stacks", menu: true },
    { key: "reposts", label: "Reposts" },
    ...(opened ? [{ key: opened, label: PRIVATE_LABEL[opened], menu: opened !== "buckets" && opened !== "saved" }] : []),
  ];
  const tabMenu =
    menu === "mine" && tab === "mine" ? (
      <TabMenu label="Stacks" onClose={() => setMenu(null)}>
        {(close) => (
          <>
            {/* Plain: Public and Private are the Stacks pill and the Private tile, so the menu keeps the rest. */}
            {!plain && (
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
              </>
            )}
            <LayoutRow layout={stacksLayout} set={setStacksLayout} close={close} />
            <TabMenuRow icon={<SelectIcon />} label="Select stacks" onClick={() => close(() => startSelect("mine"))} />
          </>
        )}
      </TabMenu>
    ) : menu === "drafts" && tab === "drafts" ? (
      <TabMenu label="Drafts" onClose={() => setMenu(null)}>
        {(close) => (
          <>
            <LayoutRow layout={draftsLayout} set={setDraftsLayout} close={close} />
            <TabMenuRow icon={<SelectIcon />} label="Select drafts" onClick={() => close(() => startSelect("drafts"))} />
          </>
        )}
      </TabMenu>
    ) : null;

  const savedCount = data.saved.filter((st) => engagementOf(st).saved).length;
  // The lists that have a search (from SEARCH_FROM stacks, as in Party): Stacks (Public or Private) and Saved.
  const searchable = (tab === "mine" && lists[list].length >= SEARCH_FROM) || (tab === "saved" && savedCount >= SEARCH_FROM);
  // Tapping it again closes an empty search.
  const openSearch = () => {
    if (searchOpen && !query) return setSearchFor(null);
    focusSearch.current = true;
    setSearchFor(searchKey);
  };

  return (
    <main className={`${shell.screen} ${p.page} ${p.ownPage}`}>
      {/* The share card shows the Public count only (your Invite Only and Private Stacks aren't counted). */}
      <ProfileBar right={<ProfileMenu profile={viewer} publicCount={lists.public.length} />}>
        <span className={p.wordmark}>
          stack<span className={p.wordmarkDot}>.</span>
        </span>
      </ProfileBar>
      <div className={p.scroll}>
        <ProfileHero profile={viewer} stackCount={lists.public.length + lists.hidden.length} followers={data.counts.followers} following={data.counts.following} />
        <div className={p.plOnly}>
          <PlainActions profile={viewer} onEdit={() => setEditing("profile")} onEditLinks={() => setEditing("links")} />
          <PrivateTiles
            toDo={toDo}
            saved={savedCount}
            drafts={data.drafts.filter((d) => !removed.has(d.id)).length}
            hidden={lists.hidden.length}
            selected={opened}
            onPick={pickPlain}
          />
          <PlainTabs tabs={plainTabs} selected={opened ?? (tab === "reposts" ? "reposts" : "mine")} onSelect={pickPlain} menu={plain ? tabMenu : null} onSearch={searchable ? openSearch : undefined} searchOpen={searchOpen} hint={opened === "buckets" ? (toDo === null ? undefined : `${toDo} to do`) : opened === "drafts" ? "Not published" : opened === "private" ? "Only you" : undefined} />
        </div>
        <div className={p.partyOnly}>
          <ProfileTabs
            tabs={TABS.map((t) => (t.key === "mine" && list === "hidden" ? { ...t, label: "🔒 Private" } : t))}
            selected={tab}
            onSelect={selectTab}
            menu={plain ? null : tabMenu}
          />
        </div>
        <div>
          {(["mine", "saved", "reposts", "drafts"] as const).includes(tab as ProfileList) && data.failed.includes(tab as ProfileList) ? (
            <ReadFailed what={{ mine: "your stacks", saved: "your saved stacks", reposts: "your reposts", drafts: "your drafts" }[tab as ProfileList]} />
          ) : (
            <>
              {tab === "drafts" && (
                <Drafts
                  drafts={data.drafts.filter((d) => !removed.has(d.id))}
                  layout={draftsLayout}
                  selecting={selecting === "drafts"}
                  onSelectEnd={() => setSelecting(null)}
                  onDeleted={(ids) => setRemoved((r) => new Set([...r, ...ids]))}
                  leaveRef={leaveRef}
                />
              )}
              {tab === "saved" && <Saved saved={data.saved} query={query} onQuery={setQuery} plSearchClosed={!searchOpen} />}
              {/* Keyed by list: a new list starts with its own (empty) search. */}
              {tab === "mine" && <MyStacks key={list} stacks={lists[list]} list={list} layout={stacksLayout} query={query} onQuery={setQuery} onDeleted={(id) => setRemoved((r) => new Set(r).add(id))} leaveRef={leaveRef} selecting={selecting === "mine"} onSelectEnd={() => setSelecting(null)} plSearchClosed={!searchOpen} />}
              {tab === "reposts" && <Reposts reposts={data.reposts} />}
            </>
          )}
          {tab === "buckets" && <BucketsTab ownerId={viewer.id} handle={viewer.handle} />}
          {tab === "connect" && <ConnectTab profile={viewer} onEditLinks={() => setEditing("links")} />}
        </div>
      </div>
      {editing === "profile" && <EditProfileSheet onClose={() => setEditing(null)} />}
      {editing === "links" && <EditLinksSheet onClose={() => setEditing(null)} />}
    </main>
  );
}

/** Select stacks / Select drafts (a checked box). */
function SelectIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M8.5 12.5l2.5 2.5 4.5-5" />
    </svg>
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

/** Your drafts as tiles (P4a, P8; screenshot 14): the band in the chosen theme, a dashed Draft badge, the first lines
 * and when it was last edited, newest first. Tapping one opens it in the editor at Build (an edit draft in edit mode);
 * press and hold (right-click, the keyboard ⋯) for Edit and Delete draft. Drafts ▾ › Select drafts (P7). */
function Drafts({
  drafts,
  layout,
  selecting,
  onSelectEnd,
  onDeleted,
  leaveRef,
}: {
  drafts: DraftSummary[];
  layout: Layout;
  selecting: boolean;
  onSelectEnd: () => void;
  onDeleted: (ids: string[]) => void;
  leaveRef: React.RefObject<LeaveModes | null>;
}) {
  const router = useRouter();
  const toast = useToast();
  const { viewer } = useAuth();
  // Answers that arrive after leaving the tab, Log out or a change of account are ignored (no toasts, no refresh for
  // someone else), as in MyStacks.
  const owner = useRef<string | null>(null);
  useEffect(() => {
    owner.current = viewer?.id ?? null;
    return () => {
      owner.current = null;
    };
  }, [viewer?.id]);
  const [hold, setHold] = useState<DraftSummary | null>(null);
  const [confirm, setConfirm] = useState<DraftSummary | null>(null);
  const { bind, swallowed } = useHold((id) => {
    const d = drafts.find((x) => x.id === id);
    if (d) setHold(d);
  });
  // Opening from here starts at Build (?from=drafts; a refresh then restores the saved step), and an edit returns here.
  const open = (d: DraftSummary) => router.push(d.editOf ? `/create?edit=${d.editOf}&from=drafts` : `/drafts/${d.id}?from=drafts`);
  const themeOf = (d: DraftSummary) => d.theme ?? stackTheme({ title: d.title || "Untitled Stack" });
  const editedAgo = (d: DraftSummary) => {
    const when = timeAgo(d.updatedAt);
    return when === "just now" ? when : `${when} ago`;
  };
  // One draft, by the same all-or-nothing delete as Select drafts (a fresh request each confirm).
  async function remove(d: DraftSummary) {
    const me = owner.current;
    const { error } = await createClient().rpc("delete_drafts", { p_ids: [d.id], p_request: crypto.randomUUID() });
    if (me === null || owner.current !== me) return !error;
    if (error && error.code !== "P0002") {
      toast("Couldn't delete this draft. Try again.");
      return false;
    }
    // P0002: already gone (deleted elsewhere); the list refreshes either way.
    onDeleted([d.id]);
    toast("Draft deleted");
    router.refresh();
    return true;
  }
  // Empty inside Select mode too (after deleting the last drafts): Select mode stays mounted until it closes itself,
  // stepping back over its own and the confirm's history entries.
  const empty = <div className={cards.empty}>No drafts. Anything you start and leave lands here.</div>;
  const grid = (selected?: Set<string>, toggle?: (id: string) => void) =>
    drafts.length === 0 ? (
      empty
    ) : (
      <div className={layout === "list" ? p.rowList : p.tileGrid}>
        {drafts.map((d) => {
          const theme = themeOf(d);
          return (
            <Tile
              key={d.id}
              id={d.id}
              emoji={theme.emoji}
              color={theme.color}
              badge={<TileBadge kind="draft" />}
              title={d.title || "Untitled Stack"}
              lines={d.preview.map((text, i) => ({ num: String(i + 1).padStart(2, "0"), text }))}
              count={plural(d.lineCount, "line")}
              meta={`Edited ${editedAgo(d)}`}
              plMeta={`${plural(d.lineCount, "pick")} · Edited ${editedAgo(d)}`}
              plAction="Continue editing →"
              plDraft
              onOpen={toggle ? () => toggle(d.id) : () => !swallowed() && open(d)}
              row={layout === "list"}
              selected={selected ? selected.has(d.id) : undefined}
              onMore={toggle ? undefined : () => setHold(d)}
              pressProps={toggle ? undefined : bind(d.id)}
            />
          );
        })}
      </div>
    );
  // Drafts ▾ › Select drafts (P7): the same Select mode as Stacks; deleting an edit draft leaves its live Stack.
  if (selecting) {
    const ids = drafts.map((d) => d.id);
    return (
      <SelectMode kind="drafts" shown={ids} all={ids} onEnded={onSelectEnd} onDeleted={onDeleted} leaveRef={leaveRef}>
        {(selected, toggle) => grid(selected, toggle)}
      </SelectMode>
    );
  }
  return (
    <>
      {grid()}
      {drafts.length > 0 && <div className={p.listHint}>Tap a draft to keep editing · press and hold for options</div>}
      {hold && (
        <DraftHoldSheet
          title={hold.title || "Untitled Stack"}
          theme={themeOf(hold)}
          edited={editedAgo(hold)}
          onClose={() => setHold(null)}
          onEdit={() => open(hold)}
          onDelete={() => setConfirm(hold)}
        />
      )}
      {confirm && <DeleteConfirm copy={deleteCopy({ kind: "drafts", count: 1 })} onClose={() => setConfirm(null)} onConfirm={() => remove(confirm)} />}
    </>
  );
}

/** Your reposts as tiles (P4a; screenshot 22): the maker's @handle, no note (the stored note is untouched). */
function Reposts({ reposts }: { reposts: MyRepost[] }) {
  const router = useRouter();
  const engagementOf = useEngagementLookup();
  // The sequence: the reposts still shown (one undone in this session has gone).
  const ids = reposts.filter((r) => engagementOf(r.stack).reposted).map((r) => r.stack.id);
  const open = (st: Stack) => openInReader(router, st, { ids, next: "Next in your Reposts", end: "That's all your Reposts", profile: "/profile" });
  if (reposts.length === 0) return <div className={cards.empty}>No reposts yet. Tap ↻ on any stack to share it here.</div>;
  return (
    <div className={p.tileGrid}>
      {reposts.map((r) => (
        <RepostTile key={r.stack.id} stack={r.stack} onOpen={() => open(r.stack)} />
      ))}
    </div>
  );
}

function RepostTile({ stack, onOpen }: { stack: Stack; onOpen: () => void }) {
  const e = useEngagement(stack);
  // Undone from the stack page in this session.
  if (!e.reposted) return null;
  return <GridCard stack={stack} repost onOpen={onOpen} />;
}

/** Your saved stacks as tiles (P4a; screenshot 21). A tile's bookmark unsaves it and it goes, with "Removed from Saved"
 * (P12; #21b). Search shows from 7 saved stacks. */
function Saved({ saved, query: initial, onQuery, plSearchClosed = false }: { saved: Stack[]; query: string; onQuery: (q: string) => void; plSearchClosed?: boolean }) {
  // Typed here, mirrored to the address (?q=).
  const [query, setQuery] = useState(initial);
  const engagementOf = useEngagementLookup();
  const rows = saved.filter((st) => engagementOf(st).saved);
  const searching = rows.length >= SEARCH_FROM;
  const shown = searching ? rows.filter((st) => matchesQuery(st, query)) : rows;
  const router = useRouter();
  const ids = shown.map((st) => st.id);
  return (
    <>
      {searching && <SearchBox
          value={query}
          onChange={(q) => {
            setQuery(q);
            onQuery(q);
          }}
          placeholder="Search saved stacks"
          plClosed={plSearchClosed && !query}
        />}
      {shown.length > 0 && (
        <div className={p.tileGrid}>
          {shown.map((st) => (
            <GridCard
              key={st.id}
              stack={st}
              saved
              onOpen={() => openInReader(router, st, { ids, next: "Next in Saved", end: "That's everything in Saved", profile: "/profile" })}
            />
          ))}
        </div>
      )}
      {shown.length === 0 && (rows.length > 0 ? <NoMatch query={query} /> : <div className={cards.empty}>Nothing saved yet.</div>)}
    </>
  );
}
