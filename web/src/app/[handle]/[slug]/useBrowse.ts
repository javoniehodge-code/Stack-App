"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useBack, useToast } from "@/components/AppProviders";
import { profilePath, stackPath } from "@/lib/links";
import { PROFILE_STALE } from "@/lib/navFlags";
import { fetchStacksByIds, fetchVisitorStacks } from "@/lib/queries";
import { type BrowseRow, type ReaderSequence, rowOf, setLastRead, takeSequence } from "@/lib/reader";
import { createClient } from "@/lib/supabase/client";
import type { Stack } from "@/lib/types";

// The Stacks this close to the one shown, on either side, are read ahead so moving to them is instant.
const READ_AHEAD = 1;
// The feed reads its next page once the reader is this close to the end of what's loaded.
const MORE_AT = 3;

/**
 * Moving between open Stacks (Stack browsing pack, Dec 31), for the Stack page and the signed-out link page alike.
 * Opened from a list (the feed, a profile's tab, Explore, Saved, Reposts) it's that list in its order; opened from a
 * link, a notification or a reload, the creator's other public Stacks. The next Stack opens in place, at its top, and
 * takes over the address (replacing it, so Back still goes straight to where you came from). Only what the viewer may
 * see: public Stacks, and their own. Stacks are read with their comment count only, never their comments.
 * `off`: no list at all (the share sheet's Link preview).
 */
export function useBrowse(opened: Stack, viewerId: string | null, off = false) {
  const back = useBack();
  const toast = useToast();
  const [seq, setSeq] = useState<ReaderSequence | null>(null);
  const [rows, setRows] = useState<BrowseRow[]>([]);
  const [cur, setCur] = useState(opened.id);
  const [loaded, setLoaded] = useState<ReadonlyMap<string, Stack>>(() => new Map([[opened.id, opened]]));
  // A Stack asked for that isn't read yet: shown as soon as it is.
  const [want, setWant] = useState<{ id: string; dir: 1 | -1 } | null>(null);
  // The same, for a read that ends later: it may have started before Next was pressed.
  const wantNow = useRef(want);
  useEffect(() => {
    wantNow.current = want;
  }, [want]);
  // The Stack first shown (the page's own scroll applies); every other one starts at its top.
  const first = useRef(opened.id);
  const reading = useRef(new Set<string>());
  const more = useRef<"idle" | "loading" | "done">("idle");

  // Only what the viewer may see in someone else's list: public ones, and their own. The opened one is always there.
  const allowed = (r: { id: string; visibility?: string; author: { id: string } }) => r.id === opened.id || (r.visibility ?? "public") === "public" || r.author.id === viewerId;

  // The one asked for, once it's read (or the next one along, if it left the list).
  if (want) {
    if (loaded.has(want.id) && rows.some((r) => r.id === want.id)) {
      setCur(want.id);
      setWant(null);
    } else if (!rows.some((r) => r.id === want.id)) {
      const j = Math.max(0, rows.findIndex((r) => r.id === cur));
      const step = rows[j + want.dir];
      setWant(step ? { id: step.id, dir: want.dir } : null);
    }
  }

  const current = loaded.get(cur) ?? opened;
  const i = Math.max(0, rows.findIndex((r) => r.id === cur));
  const prevRow = seq && i > 0 ? rows[i - 1] : undefined;
  const nextRow = seq && i < rows.length - 1 ? rows[i + 1] : undefined;

  // The list it was opened with (once; a reload or any other way in has none: the creator's public Stacks instead).
  const taken = useRef<ReaderSequence | null | undefined>(undefined);
  useEffect(() => {
    if (off) return;
    if (taken.current === undefined) taken.current = takeSequence(opened.id);
    const s = taken.current;
    let live = true;
    const start = (q: ReaderSequence) => {
      if (!live) return;
      setRows(q.rows.filter(allowed));
      setSeq(q);
    };
    if (s) {
      const f = requestAnimationFrame(() => start(s));
      return () => cancelAnimationFrame(f);
    }
    const author = opened.author;
    fetchVisitorStacks(createClient(), viewerId, author.id).then(
      (got) => {
        const list = got.filter((st) => st.visibility === "public" || st.id === opened.id).map(rowOf);
        if (!list.some((r) => r.id === opened.id)) list.unshift(rowOf(opened));
        start({ rows: list, heading: `More from ${author.name}`, creator: false, origin: profilePath(author.handle) });
      },
      // Couldn't read them: the Stack on its own, as before.
      () => {},
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per Stack opened
  }, [opened.id]);

  // Read the Stacks near this one (and one asked for). One that no longer comes back (deleted, made private, or no
  // longer visible to you) leaves the list.
  useEffect(() => {
    if (!seq) return;
    const near = rows.slice(Math.max(0, i - READ_AHEAD), i + READ_AHEAD + 1).map((r) => r.id);
    if (want) near.push(want.id);
    const ids = [...new Set(near)].filter((id) => !loaded.has(id) && !reading.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => reading.current.add(id));
    fetchStacksByIds(createClient(), viewerId, ids).then(
      (got) => {
        ids.forEach((id) => reading.current.delete(id));
        const ok = got.filter(allowed);
        setLoaded((m) => {
          const map = new Map(m);
          for (const st of ok) map.set(st.id, st);
          return map;
        });
        const gone = new Set(ids.filter((id) => !ok.some((st) => st.id === id)));
        if (gone.size) setRows((list) => list.filter((r) => !gone.has(r.id)));
      },
      () => {
        ids.forEach((id) => reading.current.delete(id));
        // The one asked for now (not when this read began): Next may have been pressed while it was on its way.
        const w = wantNow.current;
        if (w && ids.includes(w.id)) {
          wantNow.current = null;
          setWant(null);
          toast("Couldn't load that Stack. Try again.");
        }
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- allowed/toast are stable enough; re-run on these
  }, [seq, rows, i, loaded, want, viewerId]);

  // The feed: its next page, as the reader nears the end of what's loaded.
  useEffect(() => {
    if (!seq?.more || more.current !== "idle" || rows.length - 1 - i > MORE_AT) return;
    more.current = "loading";
    seq.more().then(
      (got) => {
        more.current = got.length ? "idle" : "done";
        setRows((list) => {
          const seen = new Set(list.map((r) => r.id));
          return [...list, ...got.filter((r) => !seen.has(r.id) && allowed(r))];
        });
      },
      () => (more.current = "idle"),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, rows.length, i]);

  // Another Stack shown: at its top, at once. Any glide still going is stopped first (on a phone it would carry on
  // over the new Stack).
  useLayoutEffect(() => {
    if (cur === first.current) return;
    first.current = "";
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    window.scrollTo(0, 0);
    const f = requestAnimationFrame(() => {
      html.style.overflow = before;
      window.scrollTo(0, 0);
    });
    return () => {
      cancelAnimationFrame(f);
      html.style.overflow = before;
    };
  }, [cur]);

  const show = (row: BrowseRow | undefined, dir: 1 | -1 = 1) => {
    if (!row || row.id === cur) return;
    if (loaded.has(row.id)) {
      setWant(null);
      setCur(row.id);
    } else setWant({ id: row.id, dir });
  };
  const go = useRef({ prev: () => {}, next: () => {} });
  useEffect(() => {
    go.current = { prev: () => show(prevRow, -1), next: () => show(nextRow, 1) };
  });

  // ← → on a keyboard, when nothing else wants them (a text box, a sheet or menu).
  useEffect(() => {
    if (!seq) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.documentElement.style.overflow === "hidden" || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (e.key === "ArrowRight") go.current.next();
      else if (e.key === "ArrowLeft") go.current.prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [seq]);

  // The Stack shown owns the address (replacing it: no extra Back steps), so Share, copy link and a reload mean it;
  // Back to the list brings its card into view.
  useEffect(() => {
    if (!seq) return;
    const path = stackPath(current);
    // Next's own history state is kept, so its router still treats this as the page it opened.
    if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path);
    setLastRead(seq.origin, current.id);
  }, [seq, current]);

  // Deleted from its ⋯: it leaves the list and the next one is shown in its place (the one before, if it was the
  // last). A profile reloads its lists when you go back.
  const onDeleted = (id: string) => {
    try {
      sessionStorage.setItem(PROFILE_STALE, "1");
    } catch {}
    const k = rows.findIndex((r) => r.id === id);
    const rest = rows.filter((r) => r.id !== id);
    const to = rest[Math.min(Math.max(0, k), rest.length - 1)];
    if (!to || !loaded.has(to.id)) return back(seq?.origin ?? "/profile");
    setRows(rest);
    setCur(to.id);
  };

  return { seq, rows, cur, current, i, prevRow, nextRow, show, onDeleted, nav: !!seq && rows.length > 1 };
}
