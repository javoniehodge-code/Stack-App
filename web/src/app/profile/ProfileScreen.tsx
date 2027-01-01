"use client";

import { useSearchParams } from "next/navigation";
import { pushAddress } from "@/lib/pushAddress";
import { useRouter } from "@/lib/router";
import ReadFailed from "@/components/ReadFailed";
import { useEffect, useRef, useState } from "react";
import { useAuth, useBack, useToast } from "@/components/AppProviders";
import { PROFILE_STALE } from "@/lib/navFlags";
import { openInReader, rowOf, useLastReadInView } from "@/lib/reader";
import shell from "@/components/AppShell.module.css";
import { plural, stackTheme, timeAgo } from "@/lib/format";
import { setEngagement, setVisibility, useEngagementLookup } from "@/lib/store";
import type { DraftSummary } from "@/lib/drafts";
import type { Stack } from "@/lib/types";
import { GridCard, Tile, TileBadge } from "@/components/StackCards";
import EditLinksSheet from "./EditLinksSheet";
import EditProfileSheet from "./EditProfileSheet";
import MyStacks, { type LeaveModes, type StackList, useStackLists } from "./MyStacks";
import { type SelectAction, SelectMode } from "./Select";
import { DeleteConfirm, deleteCopy, DraftHoldSheet } from "./StackActions";
import { useHold } from "./useHold";
import { createClient } from "@/lib/supabase/client";
import { ListTiles, NewListSheet, useBucketTiles } from "./BucketsTab";
import ProfileMenu from "./ProfileMenu";
import { HiddenNote, useOwnAccountHidden } from "@/components/ReportSheet";
import { ProfileBar, ProfileHero } from "./ProfileHead";
import { matchesQuery, NoMatch, SEARCH_FROM, SearchBox } from "./ProfileSearch";
import { type Layout, useLayout } from "./useLayout";
import { BUCKET_VISIBILITY } from "@/lib/buckets";
import t from "@/components/ThemedStack.module.css";
import p from "./Profile.module.css";
import { PlainActions } from "./PlainProfile";
import {
  CancelButton,
  EmptyTab,
  FirstTime,
  LockIcon,
  OneTimeNote,
  PlusIcon,
  RoundButton,
  SearchButton,
  SecondRow,
  Segments,
  SelectIcon,
  TabBar,
  type TabDef,
  useOneTimeNote,
  useTabSwipe,
  ViewIcon,
} from "./ProfileTabBar";

/** Your profile's tabs (profile tabs pack, Dec 31). Reposts live under Saved; Connect is the button under the bio. */
export type ProfileTab = "stacks" | "lists" | "saved" | "drafts";
const TABS: TabDef<ProfileTab>[] = [
  { key: "stacks", label: "Stacks", icon: "stacks" },
  { key: "lists", label: "Lists", icon: "lists" },
  { key: "saved", label: "Saved", icon: "saved" },
  { key: "drafts", label: "Drafts", icon: "drafts" },
];
const TAB_KEYS = TABS.map((x) => x.key);
/** A list that couldn't be read shows "Couldn't load", never as empty (P4a). */
export type ProfileList = "mine" | "saved" | "reposts" | "drafts";
type Data = { mine: Stack[]; saved: Stack[]; reposts: Stack[]; drafts: DraftSummary[]; counts: { followers: number; following: number }; failed: ProfileList[] };
type Selecting = null | "stacks" | "lists" | "saved" | "reposts" | "drafts";

/**
 * The tab and its second-row choice from the address. Older addresses still open the matching place: ?tab=mine,
 * ?tab=buckets, ?tab=connect (Stacks), ?tab=reposts (Saved › Reposts), ?list=private (Stacks › Private).
 */
function readPlace(params: URLSearchParams) {
  const raw = params.get("tab");
  const list = params.get("list");
  const tab: ProfileTab = raw === "lists" || raw === "buckets" ? "lists" : raw === "saved" || raw === "reposts" ? "saved" : raw === "drafts" ? "drafts" : "stacks";
  return { tab, sub: raw === "reposts" ? "reposts" : list };
}

export default function ProfileScreen({ data }: { data: Data | null }) {
  const { viewer, requireAuth } = useAuth();
  const router = useRouter();
  const back = useBack();
  const toast = useToast();
  const accountHidden = useOwnAccountHidden(viewer?.id);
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
  // The tab (?tab=) is its own address, so links and Back work; the second-row choice (?list=) and the search (?q=)
  // replace the current entry, so they never add steps to Back. Neither asks the server again (see pushAddress).
  const params = useSearchParams();
  const { tab, sub } = readPlace(params);
  const query = params.get("q") ?? "";
  const go = (set: Record<string, string | null>, push: boolean) => {
    const url = new URL(window.location.href);
    // Old forms go: the address says only what it means now.
    if (url.searchParams.get("tab") === "reposts" || url.searchParams.get("tab") === "buckets" || url.searchParams.get("tab") === "mine") url.searchParams.delete("tab");
    for (const [k, v] of Object.entries(set)) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    const to = url.pathname + url.search + url.hash;
    if (push) pushAddress(to);
    else window.history.replaceState(null, "", to);
  };
  // Move mode (P6) and Select register here while on; changing tabs or lists ends them first, stepping back over their
  // history entry so no stray Back step is left.
  const leaveRef = useRef<LeaveModes | null>(null);
  const leaveModes = (then: () => void) => (leaveRef.current ? leaveRef.current(then) : then());
  const [selecting, setSelecting] = useState<Selecting>(null);
  const startSelect = (s: Selecting) => leaveModes(() => setSelecting(s));
  const pickTab = (k: ProfileTab) => k !== tab && leaveModes(() => go({ tab: k === "stacks" ? null : k, list: null, q: null }, true));
  const pickSub = (v: string | null) => leaveModes(() => go({ tab: tab === "stacks" ? null : tab, list: v, q: null }, false));
  const swipe = useTabSwipe(TAB_KEYS, tab, pickTab);
  // Stacks deleted here (P6) stay hidden, even if a refresh with older data comes back.
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const setQuery = (q: string) => go({ q: q || null }, false);

  const lists = useStackLists((data?.mine ?? []).filter((st) => !removed.has(st.id)));
  const [stacksLayout, setStacksLayout] = useLayout(viewer?.id ?? "", "mine");
  const [savedLayout, setSavedLayout] = useLayout(viewer?.id ?? "", "saved");
  const [draftsLayout, setDraftsLayout] = useLayout(viewer?.id ?? "", "drafts");
  // Back from scrolling through Stacks opened here: the last one read is in view (Task 9b).
  useLastReadInView(!!viewer && !!data);
  // The magnifier on the second row opens the search on this tab and list (Javonie, Dec 31: left of View). Another tab
  // or list starts closed again.
  const [searchFor, setSearchFor] = useState<string | null>(null);
  const searchKey = `${tab}:${sub ?? ""}`;
  const searchOpen = searchFor === searchKey || !!query;
  const focusSearch = useRef(false);
  useEffect(() => {
    if (!focusSearch.current) return;
    focusSearch.current = false;
    document.querySelector<HTMLInputElement>("[data-profile-search] input")?.focus();
  }, [searchFor]);
  const buckets = useBucketTiles(viewer?.id ?? "");
  // Opening Lists reads them again (counts change after ticking items off on a list's page).
  const loadLists = buckets.load;
  useEffect(() => {
    if (tab === "lists") void loadLists();
  }, [tab, loadLists]);
  const [newList, setNewList] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const engagementOf = useEngagementLookup();
  const savedNote = useOneTimeNote("saved", !!viewer && tab === "saved");
  const draftsNote = useOneTimeNote("drafts", !!viewer && tab === "drafts");

  if (!viewer || !data) {
    return (
      <main className={`${shell.screen} ${p.gate}`} data-wide data-gate>
        <h1 className={p.gateTitle}>Sign in to see your profile</h1>
        <div className={p.gateText}>Create a free account to save your lists and follow people.</div>
        <button className={p.gateButton} onClick={() => requireAuth(null, "Create a free account to save your lists and follow people.")}>
          Sign in / Create account
        </button>
      </main>
    );
  }

  const list: StackList = sub === "private" ? "hidden" : "public";
  const listsPrivate = sub === "private";
  const savedSub: "saved" | "reposts" = sub === "reposts" ? "reposts" : "saved";
  const drafts = data.drafts.filter((d) => !removed.has(d.id));
  const savedRows = data.saved.filter((st) => engagementOf(st).saved);
  const repostRows = data.reposts.filter((st) => engagementOf(st).reposted);
  const allLists = buckets.tiles ?? [];
  const realLists = allLists.filter((x) => !x.unsorted);
  const shownLists = allLists.filter((x) => (listsPrivate ? x.visibility !== "public" : x.visibility === "public" && !x.unsorted));

  // The lists that have a search (from SEARCH_FROM): Stacks (Public or Private) and Saved.
  const searchable = (tab === "stacks" && lists[list].length >= SEARCH_FROM) || (tab === "saved" && savedSub === "saved" && savedRows.length >= SEARCH_FROM);
  const openSearch = () => {
    if (searchOpen && !query) return setSearchFor(null);
    focusSearch.current = true;
    setSearchFor(searchKey);
  };

  const failed = (k: ProfileList) => data.failed.includes(k);
  const sb = createClient();
  const me = viewer.id;

  // Select's actions besides Delete.
  const stackVisibility = (to: "public" | "private"): SelectAction => ({
    label: to === "private" ? "Make private" : "Make public",
    icon: to === "private" ? <LockIcon size={15} /> : undefined,
    run: async (ids) => {
      const { error } = await sb.rpc("set_stacks_visibility", { p_ids: ids, p_visibility: to });
      if (error) {
        toast(error.code === "P0002" ? "Some of these stacks changed or were deleted. Try again." : "Couldn't save that. Try again.");
        if (error.code === "P0002") router.refresh();
        return false;
      }
      ids.forEach((id) => setVisibility(id, to));
      toast(`${ids.length === 1 ? "1 stack" : `${ids.length} stacks`} made ${to}`);
      router.refresh();
      return true;
    },
  });
  const listVisibility = (to: "public" | "private"): SelectAction => ({
    label: to === "private" ? "Make private" : "Make public",
    icon: to === "private" ? <LockIcon size={15} /> : undefined,
    run: async (ids) => {
      const { error } = await sb.rpc("set_buckets_visibility", { p_ids: ids, p_visibility: to });
      if (error) {
        toast("Couldn't save that. Try again.");
        void loadLists();
        return false;
      }
      toast(ids.length === 1 ? BUCKET_VISIBILITY[to].toast : `${ids.length} lists made ${to}`);
      void loadLists();
      return true;
    },
  });
  // Remove from Saved, Undo repost: gone from the tab at once, put back if the server says no.
  const unmark = (kind: "saves" | "reposts", rows: Stack[]): SelectAction => ({
    label: kind === "saves" ? "Remove" : "Undo repost",
    run: async (ids) => {
      const before = rows.filter((st) => ids.includes(st.id)).map((st) => [st.id, engagementOf(st)] as const);
      for (const [id, e] of before) setEngagement(id, kind === "saves" ? { ...e, saved: false, saves: Math.max(0, e.saves - 1) } : { ...e, reposted: false, reposts: Math.max(0, e.reposts - 1) });
      const { error } = await sb.from(kind).delete().in("stack_id", ids).eq("user_id", me);
      if (error) {
        for (const [id, e] of before) setEngagement(id, e);
        toast("Something went wrong. Try again.");
        return false;
      }
      toast(kind === "saves" ? (ids.length === 1 ? "Removed from Saved" : `${ids.length} removed from Saved`) : ids.length === 1 ? "Repost removed" : `${ids.length} reposts removed`);
      return true;
    },
  });

  const viewButton = (layout: Layout, set: (l: Layout) => void, disabled: boolean) => (
    <RoundButton label={layout === "grid" ? "Show as list" : "Show as grid"} disabled={disabled} onClick={() => set(layout === "grid" ? "list" : "grid")}>
      <ViewIcon list={layout === "list"} />
    </RoundButton>
  );
  const selectButton = (s: Exclude<Selecting, null>, disabled: boolean) => (
    <RoundButton label="Select" disabled={disabled} onClick={() => startSelect(s)}>
      <SelectIcon />
    </RoundButton>
  );
  const cancel = <CancelButton onClick={() => leaveModes(() => setSelecting(null))} />;
  const endSelect = () => setSelecting(null);
  // A tab emptied inside Select mode (its last items deleted, unsaved or moved) keeps Select mounted until it closes
  // itself, stepping back over its own and the confirm's history entries; the empty screen shows after that.

  // What the open tab shows: its second row (none before your first Stack or list) and its content.
  let row: React.ReactNode = null;
  let body: React.ReactNode;
  if (tab === "stacks") {
    const stacks = lists[list];
    const none = lists.public.length + lists.hidden.length === 0;
    if (failed("mine")) body = <ReadFailed what="your stacks" />;
    else if (none) body = <FirstTime kind="stacks" onCreate={() => router.push("/new")} />;
    else {
      row = (
        <SecondRow
          left={<Segments label="Which Stacks" options={[{ key: "public", label: "Public" }, { key: "hidden", label: "Private", lock: true }]} selected={list} onSelect={(k) => pickSub(k === "hidden" ? "private" : null)} />}
          right={
            selecting === "stacks" ? (
              cancel
            ) : (
              <>
                {searchable && <SearchButton open={searchOpen} onClick={openSearch} />}
                {viewButton(stacksLayout, setStacksLayout, stacks.length === 0)}
                <RoundButton label="Create a Stack" gradient onClick={() => router.push("/new")}>
                  <PlusIcon />
                </RoundButton>
                {selectButton("stacks", stacks.length === 0)}
              </>
            )
          }
        />
      );
      body =
        stacks.length === 0 && selecting !== "stacks" ? (
          <EmptyTab icon="stacks" text={list === "public" ? "No Public Stacks Yet" : "No Private Stacks Yet"} />
        ) : (
          // Keyed by list: a new list starts with its own (empty) search.
          <MyStacks
            key={list}
            stacks={stacks}
            list={list}
            layout={stacksLayout}
            query={query}
            onQuery={setQuery}
            onDeleted={(id) => setRemoved((r) => new Set(r).add(id))}
            leaveRef={leaveRef}
            selecting={selecting === "stacks"}
            onSelectEnd={endSelect}
            plSearchClosed={!searchOpen}
            selectActions={[stackVisibility(list === "public" ? "private" : "public")]}
          />
        );
    }
  } else if (tab === "lists") {
    if (buckets.failed && !buckets.tiles) {
      body = (
        <div className={p.listsNote} role="alert">
          <div>Couldn&apos;t load your lists.</div>
          <button type="button" className={p.listsRetry} onClick={() => void loadLists()}>
            Try again
          </button>
        </div>
      );
    } else if (!buckets.tiles) body = <div className={p.listsNote} aria-busy="true" />;
    else if (realLists.length === 0) body = <FirstTime kind="lists" onCreate={() => setNewList(true)} />;
    else {
      const ids = shownLists.filter((x) => x.id).map((x) => x.id!);
      row = (
        <SecondRow
          left={<Segments label="Which lists" options={[{ key: "public", label: "Public" }, { key: "private", label: "Private", lock: true }]} selected={listsPrivate ? "private" : "public"} onSelect={(k) => pickSub(k === "private" ? "private" : null)} />}
          right={
            selecting === "lists" ? (
              cancel
            ) : (
              <>
                <RoundButton buttonRef={createButton} label="Create a list" solid onClick={() => setNewList(true)}>
                  <PlusIcon />
                </RoundButton>
                {selectButton("lists", ids.length === 0)}
              </>
            )
          }
        />
      );
      body =
        shownLists.length === 0 && selecting !== "lists" ? (
          <EmptyTab icon="lists" text={listsPrivate ? "No Private Lists Yet" : "No Public Lists Yet"} />
        ) : selecting === "lists" ? (
          <SelectMode kind="lists" all={ids} onEnded={endSelect} onDeleted={() => void loadLists()} leaveRef={leaveRef} actions={[listVisibility(listsPrivate ? "public" : "private")]}>
            {(selected, toggle) => <ListTiles tiles={shownLists} handle={viewer.handle} selected={selected} onToggle={toggle} />}
          </SelectMode>
        ) : (
          <ListTiles
            tiles={shownLists}
            handle={viewer.handle}
            browse={{ ownerId: viewer.id, heading: listsPrivate ? "Your private lists" : "Your public lists", keep: listsPrivate ? (x) => x.visibility !== "public" : (x) => x.visibility === "public" && !x.unsorted, origin: "/profile" }}
          />
        );
    }
  } else if (tab === "saved") {
    const rows = savedSub === "saved" ? savedRows : repostRows;
    row = (
      <SecondRow
        left={<Segments label="Saved or reposts" options={[{ key: "saved", label: "Saved" }, { key: "reposts", label: "Reposts" }]} selected={savedSub} onSelect={(k) => pickSub(k === "reposts" ? "reposts" : null)} />}
        right={
          selecting === "saved" || selecting === "reposts" ? (
            cancel
          ) : (
            <>
              {searchable && <SearchButton open={searchOpen} onClick={openSearch} />}
              {viewButton(savedLayout, setSavedLayout, rows.length === 0)}
              {selectButton(savedSub, rows.length === 0)}
            </>
          )
        }
      />
    );
    body = failed(savedSub) ? (
      <ReadFailed what={savedSub === "saved" ? "your saved stacks" : "your reposts"} />
    ) : rows.length === 0 && selecting !== savedSub ? (
      <EmptyTab icon={savedSub === "saved" ? "saved" : "reposts"} text={savedSub === "saved" ? "No Saves Yet" : "No Reposts Yet"} />
    ) : savedSub === "saved" ? (
      <Saved
        saved={data.saved}
        query={query}
        onQuery={setQuery}
        plSearchClosed={!searchOpen}
        layout={savedLayout}
        selecting={selecting === "saved"}
        onSelectEnd={endSelect}
        leaveRef={leaveRef}
        removeAction={unmark("saves", data.saved)}
      />
    ) : (
      <Reposts reposts={data.reposts} layout={savedLayout} selecting={selecting === "reposts"} onSelectEnd={endSelect} leaveRef={leaveRef} undoAction={unmark("reposts", data.reposts)} />
    );
  } else {
    row = (
      <SecondRow
        left={<Segments label="Drafts" options={[{ key: "drafts", label: "Drafts" }]} selected="drafts" onSelect={() => {}} />}
        right={
          selecting === "drafts" ? (
            cancel
          ) : (
            <>
              {viewButton(draftsLayout, setDraftsLayout, drafts.length === 0)}
              {selectButton("drafts", drafts.length === 0)}
            </>
          )
        }
      />
    );
    body = failed("drafts") ? (
      <ReadFailed what="your drafts" />
    ) : drafts.length === 0 && selecting !== "drafts" ? (
      <EmptyTab icon="drafts" text="No Drafts Yet" />
    ) : (
      <Drafts
        drafts={drafts}
        layout={draftsLayout}
        selecting={selecting === "drafts"}
        onSelectEnd={endSelect}
        onDeleted={(ids) => setRemoved((r) => new Set([...r, ...ids]))}
        leaveRef={leaveRef}
      />
    );
  }

  return (
    <main className={`${shell.screen} ${p.page} ${p.ownPage}`} data-wide>
      {/* On a desktop: the profile in a box on the left, the tabs in a box on the right (profile tabs pack). On a phone
          both boxes step aside and it's one column. */}
      <div className={p.profileBox}>
      {/* The share card shows the Public count only (your Invite Only and Private Stacks aren't counted). */}
      <ProfileBar right={<ProfileMenu profile={viewer} publicStacks={lists.public} follow={data.counts} />}>
        <button onClick={() => back()} className={`${t.pmEdit} ${p.plBack}`} aria-label="Back">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M14.5 5.5L8 12l6.5 6.5" />
          </svg>
          Back
        </button>
      </ProfileBar>
      {accountHidden && <HiddenNote what="account" />}
        <ProfileHero profile={viewer} stackCount={lists.public.length} followers={data.counts.followers} following={data.counts.following} />
        <div className={p.plOnly}>
          <PlainActions profile={viewer} onEdit={() => setEditing("profile")} onEditLinks={() => setEditing("links")} />
        </div>
      </div>
      <div className={`${p.scroll} ${p.tabsScroll} ${p.tabsBox}`}>
        <TabBar tabs={TABS} selected={tab} onSelect={pickTab} />
        <div className={p.tabPanel} id="profile-tab-panel" role="tabpanel" aria-labelledby={`profile-tab-${tab}`} {...swipe}>
          {row}
          {tab === "saved" && savedNote.shown && <OneTimeNote text="Only you see what you save. Your reposts are public." onClose={savedNote.close} />}
          {tab === "drafts" && draftsNote.shown && <OneTimeNote text="Only you see your drafts." onClose={draftsNote.close} />}
          {body}
        </div>
      </div>
      {newList && <NewListSheet handle={viewer.handle} tiles={allLists} returnTo={createButton} onClosed={() => setNewList(false)} onCreated={() => void loadLists()} />}
      {editing === "profile" && <EditProfileSheet onClose={() => setEditing(null)} />}
      {editing === "links" && <EditLinksSheet onClose={() => setEditing(null)} />}
    </main>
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
  const grid = (selected?: Set<string>, toggle?: (id: string) => void) =>
    drafts.length === 0 ? null : (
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
      {hold && <DraftHoldSheet title={hold.title || "Untitled Stack"} theme={themeOf(hold)} edited={editedAgo(hold)} onClose={() => setHold(null)} onEdit={() => open(hold)} onDelete={() => setConfirm(hold)} />}
      {confirm && <DeleteConfirm copy={deleteCopy({ kind: "drafts", count: 1 })} onClose={() => setConfirm(null)} onConfirm={() => remove(confirm)} />}
    </>
  );
}

/** Your reposts (under Saved): the maker's @handle. Select › Undo repost. */
function Reposts({
  reposts,
  layout,
  selecting,
  onSelectEnd,
  leaveRef,
  undoAction,
}: {
  reposts: Stack[];
  layout: Layout;
  selecting: boolean;
  onSelectEnd: () => void;
  leaveRef: React.RefObject<LeaveModes | null>;
  undoAction: SelectAction;
}) {
  const router = useRouter();
  const engagementOf = useEngagementLookup();
  // The sequence: the reposts still shown (one undone in this session has gone).
  const rows = reposts.filter((st) => engagementOf(st).reposted);
  const ids = rows.map((st) => st.id);
  const open = (st: Stack) => openInReader(router, st, { rows: rows.map(rowOf), heading: "Your Reposts", creator: true, origin: "/profile" });
  const grid = (selected?: Set<string>, toggle?: (id: string) => void) => (
    <div className={layout === "list" ? p.rowList : p.tileGrid}>
      {rows.map((st) => (
        <GridCard key={st.id} stack={st} repost row={layout === "list"} selected={selected ? selected.has(st.id) : undefined} onOpen={toggle ? () => toggle(st.id) : () => open(st)} />
      ))}
    </div>
  );
  if (selecting)
    return (
      <SelectMode kind="reposts" all={ids} onEnded={onSelectEnd} leaveRef={leaveRef} actions={[undoAction]} canDelete={false}>
        {(selected, toggle) => grid(selected, toggle)}
      </SelectMode>
    );
  return grid();
}

/** Your saved Stacks. A tile's bookmark unsaves it and it goes, with "Removed from Saved" (P12; #21b). Search shows from
 * 7 saved Stacks. Select › Remove. */
function Saved({
  saved,
  query: initial,
  onQuery,
  plSearchClosed = false,
  layout,
  selecting,
  onSelectEnd,
  leaveRef,
  removeAction,
}: {
  saved: Stack[];
  query: string;
  onQuery: (q: string) => void;
  plSearchClosed?: boolean;
  layout: Layout;
  selecting: boolean;
  onSelectEnd: () => void;
  leaveRef: React.RefObject<LeaveModes | null>;
  removeAction: SelectAction;
}) {
  // Typed here, mirrored to the address (?q=).
  const [query, setQuery] = useState(initial);
  const engagementOf = useEngagementLookup();
  const rows = saved.filter((st) => engagementOf(st).saved);
  const searching = rows.length >= SEARCH_FROM;
  const shown = searching ? rows.filter((st) => matchesQuery(st, query)) : rows;
  const router = useRouter();
  const grid = (selected?: Set<string>, toggle?: (id: string) => void) =>
    shown.length > 0 && (
      <div className={layout === "list" ? p.rowList : p.tileGrid}>
        {shown.map((st) => (
          <GridCard
            key={st.id}
            stack={st}
            saved
            row={layout === "list"}
            selected={selected ? selected.has(st.id) : undefined}
            onOpen={toggle ? () => toggle(st.id) : () => openInReader(router, st, { rows: shown.map(rowOf), heading: "Saved", creator: true, origin: "/profile" })}
          />
        ))}
      </div>
    );
  return (
    <>
      {searching && (
        <SearchBox
          value={query}
          onChange={(q) => {
            setQuery(q);
            onQuery(q);
          }}
          placeholder="Search saved stacks"
          plClosed={plSearchClosed && !query}
        />
      )}
      {selecting ? (
        <SelectMode kind="saved" all={rows.map((st) => st.id)} onEnded={onSelectEnd} leaveRef={leaveRef} actions={[removeAction]} canDelete={false}>
          {(selected, toggle) => grid(selected, toggle)}
        </SelectMode>
      ) : (
        grid()
      )}
      {shown.length === 0 && rows.length > 0 && <NoMatch query={query} />}
    </>
  );
}
