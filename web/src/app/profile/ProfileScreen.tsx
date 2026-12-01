"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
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
import MyStacks, { type StackList, useStackLists } from "./MyStacks";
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
  const [editing, setEditing] = useState<null | "profile" | "links">(null);
  // Stacks ▾ / Drafts ▾: open while set. The Stacks list (Public, or Private & Invite Only) lasts while you're here.
  const [menu, setMenu] = useState<null | "mine" | "drafts">(null);
  const [list, setList] = useState<StackList>("public");
  // The tab lives in the address (?tab=), so a refresh, or Back from a Stack opened here, comes back to it. Switching
  // replaces the current history entry instead of adding one, so it never adds steps to Back.
  const param = useSearchParams().get("tab");
  const tab = TABS.some((t) => t.key === param) ? (param as ProfileTab) : "mine";
  const selectTab = (t: ProfileTab) => {
    // Tapping the selected Stacks or Drafts tab opens its menu (02 §1.3).
    if (t === tab && (t === "mine" || t === "drafts")) return setMenu(t);
    setMenu(null);
    const url = new URL(window.location.href);
    if (t === "mine") url.searchParams.delete("tab");
    else url.searchParams.set("tab", t);
    // Null state: Next then records the new address as its own and updates useSearchParams (as in Explore).
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  };

  const lists = useStackLists(data?.mine ?? []);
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
      {/* The share card shows the Public count only (data.mine has your Invite Only and Private Stacks too). */}
      <ProfileBar right={<ProfileMenu profile={viewer} publicCount={data.mine.filter((st) => (st.visibility ?? "public") === "public").length} />}>
        <span className={p.wordmark}>
          stack<span className={p.wordmarkDot}>.</span>
        </span>
      </ProfileBar>
      <div className={p.scroll}>
        <ProfileHero profile={viewer} stackCount={data.mine.length} followers={data.counts.followers} following={data.counts.following} />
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
                        onClick={() => {
                          setList(l);
                          close();
                        }}
                      />
                    ))}
                    <TabMenuDivider />
                    <LayoutRow layout={stacksLayout} set={setStacksLayout} close={close} />
                  </>
                )}
              </TabMenu>
            ) : menu === "drafts" && tab === "drafts" ? (
              <TabMenu label="Drafts" onClose={() => setMenu(null)}>
                {(close) => <LayoutRow layout={draftsLayout} set={setDraftsLayout} close={close} />}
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
              {tab === "saved" && <Saved saved={data.saved} />}
              {/* Keyed by list, so switching lists clears the search. */}
              {tab === "mine" && <MyStacks key={list} profile={viewer} stacks={lists[list]} list={list} layout={stacksLayout} />}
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
function LayoutRow({ layout, set, close }: { layout: Layout; set: (l: Layout) => void; close: () => void }) {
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
function Saved({ saved }: { saved: Stack[] }) {
  const [query, setQuery] = useState("");
  const engagementOf = useEngagementLookup();
  const rows = saved.filter((st) => engagementOf(st).saved);
  const searching = rows.length >= SEARCH_FROM;
  const shown = searching ? rows.filter((st) => matchesQuery(st, query)) : rows;
  return (
    <>
      {searching && <SearchBox value={query} onChange={setQuery} placeholder="Search saved stacks" />}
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
