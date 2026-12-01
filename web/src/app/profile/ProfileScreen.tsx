"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { SearchIcon } from "@/components/icons";
import shell from "@/components/AppShell.module.css";
import cards from "@/components/Cards.module.css";
import { plural } from "@/lib/format";
import { useEngagement } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import { deleteDraft, type DraftSummary } from "@/lib/drafts";
import type { MyRepost, Stack } from "@/lib/types";
import { useStackActions } from "@/lib/useStackActions";
import EditLinksSheet from "./EditLinksSheet";
import EditProfileSheet from "./EditProfileSheet";
import MyStacks from "./MyStacks";
import ProfileMenu from "./ProfileMenu";
import { ProfileBar, ProfileFooter, ProfileHero } from "./ProfileHead";
import { BucketsSoon, ConnectTab, ProfileTabs } from "./ProfileTabs";
import p from "./Profile.module.css";
import { stackPath } from "@/lib/links";

export type ProfileTab = "mine" | "buckets" | "saved" | "reposts" | "drafts" | "connect";

/** Your profile's tabs (P2). Buckets is a "coming soon" tab for now (decision 9, amended Dec 1); Drafts has no count. */
const TABS: { key: ProfileTab; label: string }[] = [
  { key: "mine", label: "Stacks" },
  { key: "buckets", label: "Buckets" },
  { key: "saved", label: "Saved" },
  { key: "reposts", label: "Reposts" },
  { key: "drafts", label: "Drafts" },
  { key: "connect", label: "Connect" },
];
type Data = { mine: Stack[]; saved: Stack[]; reposts: MyRepost[]; drafts: DraftSummary[]; counts: { followers: number; following: number } };

export default function ProfileScreen({ data }: { data: Data | null }) {
  const { viewer, requireAuth } = useAuth();
  const [editing, setEditing] = useState<null | "profile" | "links">(null);
  // The tab lives in the address (?tab=), so a refresh, or Back from a Stack opened here, comes back to it. Switching
  // replaces the current history entry instead of adding one, so it never adds steps to Back.
  const param = useSearchParams().get("tab");
  const tab = TABS.some((t) => t.key === param) ? (param as ProfileTab) : "mine";
  const selectTab = (t: ProfileTab) => {
    const url = new URL(window.location.href);
    if (t === "mine") url.searchParams.delete("tab");
    else url.searchParams.set("tab", t);
    // Null state: Next then records the new address as its own and updates useSearchParams (as in Explore).
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  };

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
        <ProfileTabs tabs={TABS} selected={tab} onSelect={selectTab} />
        <div>
          {tab === "drafts" && <Drafts drafts={data.drafts} />}
          {tab === "saved" && <Saved saved={data.saved} />}
          {tab === "mine" && <MyStacks profile={viewer} stacks={data.mine} />}
          {tab === "reposts" && <Reposts reposts={data.reposts} />}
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

function Drafts({ drafts }: { drafts: DraftSummary[] }) {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = useState(drafts);
  const [prevDrafts, setPrevDrafts] = useState(drafts);
  if (drafts !== prevDrafts) {
    setPrevDrafts(drafts);
    setRows(drafts);
  }

  async function remove(id: string) {
    const prev = rows;
    setRows((r) => r.filter((d) => d.id !== id));
    const { error } = await deleteDraft(createClient(), id);
    if (error) {
      setRows(prev);
      toast("Couldn't delete the draft.");
    } else router.refresh();
  }

  if (rows.length === 0) return <div className={cards.empty}>No drafts yet.</div>;
  return rows.map((d) => (
    <div key={d.id} className={p.draftRow} role="link" tabIndex={0} onClick={() => router.push(`/drafts/${d.id}`)} onKeyDown={(e) => e.key === "Enter" && router.push(`/drafts/${d.id}`)}>
      <div style={{ minWidth: 0 }}>
        <div className={p.draftTitle}>{d.title || "Untitled draft"}</div>
        <div className={p.draftMeta}>{d.editOf ? "Unsaved edits to a published stack" : `Draft · ${d.lineCount} lines`}</div>
      </div>
      <button
        className={p.draftDelete}
        onClick={(e) => {
          e.stopPropagation();
          remove(d.id);
        }}
      >
        Delete
      </button>
    </div>
  ));
}

function Reposts({ reposts }: { reposts: MyRepost[] }) {
  if (reposts.length === 0) return <div className={cards.empty}>No reposts yet. Tap ↻ on any stack to share it here.</div>;
  return (
    <div className={p.reposts}>
      {reposts.map((r) => (
        <RepostRow key={r.stack.id} repost={r} />
      ))}
    </div>
  );
}

function RepostRow({ repost: { stack, note } }: { repost: MyRepost }) {
  const router = useRouter();
  const e = useEngagement(stack);
  const a = useStackActions();
  // Undone from the stack page in this session.
  if (!e.reposted) return null;
  const open = () => router.push(stackPath(stack));
  return (
    <div className={p.repostRow} role="link" tabIndex={0} onClick={open} onKeyDown={(ev) => ev.target === ev.currentTarget && ev.key === "Enter" && open()}>
      {note && <div className={p.repostNote}>{note}</div>}
      <div className={p.repostTitle}>{stack.title} →</div>
      <div className={p.repostMeta}>
        Originally curated by{" "}
        <Link href={a.authorHref(stack.author)} className={p.repostHandle} onClick={(ev) => ev.stopPropagation()}>
          @{stack.author.handle}
        </Link>{" "}
        · {plural(stack.line_count, "line")}
      </div>
    </div>
  );
}

function Saved({ saved }: { saved: Stack[] }) {
  const [filter, setFilter] = useState("");
  const f = filter.trim().toLowerCase();
  const rows = saved.filter((x) => !f || x.title.toLowerCase().includes(f) || ("@" + x.author.handle).includes(f) || x.author.name.toLowerCase().includes(f));
  return (
    <>
      {saved.length > 0 && (
        <div className={p.filterWrap}>
          <label className={p.filter}>
            <SearchIcon size={14} color="var(--muted-56)" width={2.2} />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter saved stacks" aria-label="Filter saved stacks" />
          </label>
        </div>
      )}
      {rows.map((st) => (
        <SavedRow key={st.id} stack={st} />
      ))}
      {rows.length === 0 && <div className={cards.empty}>{saved.length === 0 ? "Nothing saved yet." : "No saved stacks match."}</div>}
    </>
  );
}

function SavedRow({ stack }: { stack: Stack }) {
  const router = useRouter();
  const e = useEngagement(stack);
  const a = useStackActions();
  const open = () => router.push(stackPath(stack));
  return (
    <div className={p.savedRow} role="link" tabIndex={0} onClick={open} onKeyDown={(ev) => ev.key === "Enter" && open()} style={{ opacity: e.saved ? 1 : 0.5 }}>
      <div className={p.savedMain}>
        <div className={p.savedTitle}>{stack.title}</div>
        <div className={p.savedMeta}>
          @{stack.author.handle} · {stack.line_count} lines
        </div>
      </div>
      <button
        className={p.unsave}
        aria-label={e.saved ? "Unsave" : "Save again"}
        onClick={(ev) => {
          ev.stopPropagation();
          a.toggleSave(stack.id, e);
        }}
      >
        {e.saved ? "◆" : "◇"}
      </button>
    </div>
  );
}
