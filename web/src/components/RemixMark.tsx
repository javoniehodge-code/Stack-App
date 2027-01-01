"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { stackTheme } from "@/lib/format";
import { stackPath } from "@/lib/links";
import { createClient } from "@/lib/supabase/client";
import { RemixGlyph } from "./Repost";
import m from "./RemixMark.module.css";
import { ThemeEmoji } from "@/components/ThemeEmoji";

type Original = { id: string; slug?: string | null; title: string; emoji: string; color: string; name: string; handle: string };

/**
 * The remix button on a remixed Stack's band (and the plain look's creator row) (docs/party-mode-build-plan.md › 10i, Dec 13): a yellow
 * "Remix" pill with the remix icon (Javonie, Dec 21; was a 24px round button with the icon alone). Tapping it drops a "Remixed from {title}" card under the band, right-aligned, with Open (the
 * original's page); an original the viewer can't open (private, blocked) reads "The original is no longer available."
 * The original is read when the card first opens. Taps never reach the card underneath (the feed card opens its Stack).
 * The card sits in a portal over the page, as the feed card clips what spills out of it.
 * `iconOnPhone`: under 900px it's a round button with the icon alone (Javonie Dec 30: when the "Earns commission" tag
 * shares the row, so the creator's name keeps room and the tag stays whole).
 */
export function RemixMark({ originalId, iconOnPhone = false }: { originalId: string; iconOnPhone?: boolean }) {
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState<Original | null | undefined>(undefined);
  const [place, setPlace] = useState<{ top: number; right: number; width: number; arrow: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || original !== undefined) return;
    let live = true;
    createClient()
      .from("stacks")
      .select("id, slug, title, theme_emoji, theme_color, author:profiles!author_id(name, handle)")
      .eq("id", originalId)
      .eq("status", "published")
      .maybeSingle()
      .then(({ data }) => {
        if (!live) return;
        const a = (Array.isArray(data?.author) ? data?.author[0] : data?.author) as { name?: string; handle: string } | undefined;
        if (!data || !a) return setOriginal(null);
        const t = stackTheme(data);
        setOriginal({ id: data.id, slug: data.slug, title: data.title, emoji: t.emoji, color: t.color, name: a.name || a.handle, handle: a.handle });
      });
    return () => {
      live = false;
    };
  }, [open, original, originalId]);

  // Where the card goes: under the band (or, in the plain look's Stack page, the creator row: data-remix-anchor), its
  // right edge 8px in from the anchor's, the arrow under the button.
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const b = btn.current;
      const band = b?.closest("[data-card-band], [data-remix-anchor]");
      if (!b || !band) return;
      const br = b.getBoundingClientRect();
      const bandR = band.getBoundingClientRect();
      const right = Math.max(8, window.innerWidth - bandR.right + 8);
      const width = Math.min(340, bandR.width - 16);
      setPlace({ top: bandR.bottom + 6, right, width, arrow: window.innerWidth - right - (br.left + br.width / 2) });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open]);

  // Closes on a tap anywhere else (the button toggles it itself) or Escape. Escape is caught before anything else sees
  // it (capture), wherever focus is: the button and the card keep their keys from the feed card underneath, which
  // would otherwise hide Escape from a listener on the document.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (btn.current?.contains(t) || card.current?.contains(t)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // This Escape is the card's: nothing behind it (a sheet, the page) also acts on it.
      e.stopPropagation();
      e.preventDefault();
      setOpen(false);
      btn.current?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={m.button}
        data-on={open || undefined}
        data-icon-phone={iconOnPhone || undefined}
        aria-label="Remixed. See the original"
        aria-expanded={open}
        data-remix-mark
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        onKeyDown={stop}
      >
        <RemixGlyph size={10} color="currentColor" />
        <span>Remix</span>
      </button>
      {open &&
        place &&
        createPortal(
          <div
            ref={card}
            className={m.card}
            role="dialog"
            aria-label="Remixed from"
            data-remix-card
            style={{ top: place.top, right: place.right, width: place.width }}
            onClick={stop}
            onKeyDown={stop}
          >
            <span className={m.arrow} style={{ right: place.arrow - 7 }} aria-hidden />
            {original === undefined ? (
              <div className={m.loading}>Remixed from…</div>
            ) : original === null ? (
              <div className={m.gone}>The original is no longer available.</div>
            ) : (
              <>
                <span className={m.tile} style={{ background: original.color }} aria-hidden>
                  <ThemeEmoji e={original.emoji} />
                </span>
                <span className={m.text}>
                  <span className={m.from}>
                    Remixed from <b>{original.title}</b>
                  </span>
                  <span className={m.who}>
                    by {original.name} · @{original.handle}
                  </span>
                </span>
                <Link href={stackPath({ id: original.id, slug: original.slug, author: { handle: original.handle } })} className={m.open} onClick={() => setOpen(false)}>
                  Open
                </Link>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
