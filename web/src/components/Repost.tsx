"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/lib/router";
import { remixPath } from "@/lib/links";
import { useEngagement, type Engagement } from "@/lib/store";
import { createClient } from "@/lib/supabase/client";
import type { Stack } from "@/lib/types";
import { useStackActions } from "@/lib/useStackActions";
import { useAuth, useResume, useToast } from "./AppProviders";
import { InOverlayHost } from "./OverlayHost";
import sheet from "./Sheet.module.css";
import r from "./Repost.module.css";

export function RepostGlyph({ size = 16, color = "var(--muted-66)", width = 2, on }: { size?: number; color?: string; width?: number; on?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-bar-icon={on === undefined ? undefined : "repost"} data-on={on || undefined}>
      <path d="M17 2l4 4-4 4" />
      <path d="M3 11V9a3 3 0 0 1 3-3h15" />
      <path d="M7 22l-4-4 4-4" />
      <path d="M21 13v2a3 3 0 0 1-3 3H3" />
    </svg>
  );
}

/** The remix icon (10i): two crossed arrows ("shuffle"), stroke 2.4. */
export function RemixGlyph({ size = 17, color = "oklch(55% 0.22 350)" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-remix-icon>
      <path d="M16 3h5v5" />
      <path d="M4 20L21 3" />
      <path d="M21 16v5h-5" />
      <path d="M15 15l6 6" />
      <path d="M4 4l5 5" />
    </svg>
  );
}

/** The ↻ count in an action row; opens the repost sheet. Your own stacks show the count only. */
/** `glyph`: draws the icon instead of the default arrows (the action bar's drawn arrows, Dec 13), given its colour and
 *  whether it's reposted. */
export function RepostButton({
  stack,
  className,
  size = 16,
  count,
  named,
  glyph,
}: {
  stack: Stack;
  className: string;
  size?: number;
  count: (n: number) => React.ReactNode;
  /** The button's spoken name with the count shown beside it ("Repost, 3"). */
  named: (word: string, n: number) => string;
  glyph?: (color: string, on: boolean) => React.ReactNode;
}) {
  const e = useEngagement(stack);
  const { viewer, requireAuth } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const color = e.reposted ? "var(--accent)" : "var(--muted-66)";
  // Back from a Google sign-in started here: the repost sheet opens (never for your own stack).
  useResume(`repost:${stack.id}`, () => {
    if (viewer?.id !== stack.author.id) setOpen(true);
  });
  // Back from a Google sign-in started at Remix: on to the editor.
  const router = useRouter();
  useResume(`remix:${stack.id}`, () => {
    if (viewer?.id !== stack.author.id) router.push(remixPath(stack.id));
  });
  return (
    <>
      <button
        className={className}
        style={{ color }}
        aria-pressed={e.reposted}
        aria-label={named(e.reposted ? "Reposted" : "Repost", e.reposts)}
        onClick={() => {
          if (viewer?.id === stack.author.id) return toast("You can't repost your own stack.");
          requireAuth(() => setOpen(true), "Sign in to repost stacks to your profile.", `repost:${stack.id}`);
        }}
      >
        {glyph ? glyph(color, e.reposted) : <RepostGlyph size={size} color={color} />}
        {count(e.reposts)}
      </button>
      {open && (
        <InOverlayHost>
          <RepostSheet stack={stack} e={e} onClose={() => setOpen(false)} />
        </InOverlayHost>
      )}
    </>
  );
}

/**
 * Repost or Remix (10i, Dec 13): the Stack's title and "by {name}", then two cards. Repost reposts at once (its toast
 * has Undo); once reposted it reads "Reposted" in pink and tapping it removes the repost. Remix opens the editor on
 * your copy (/new?remix=<id>), or is faded when the author doesn't allow remixes.
 */
function RepostSheet({ stack, e, onClose }: { stack: Stack; e: Engagement; onClose: () => void }) {
  const a = useStackActions();
  const router = useRouter();
  const { requireAuth } = useAuth();
  const [busy, setBusy] = useState(false);
  // Whether the author allows remixes: the Stack page knows it; a card asks when the sheet opens (allowed until then).
  const [allowRemix, setAllowRemix] = useState(stack.author.allow_remix !== false);
  useEffect(() => {
    if (stack.author.allow_remix !== undefined) return;
    let live = true;
    createClient()
      .from("profiles")
      .select("allow_remix")
      .eq("id", stack.author.id)
      .maybeSingle()
      .then(({ data }) => {
        if (live && data && data.allow_remix === false) setAllowRemix(false);
      });
    return () => {
      live = false;
    };
  }, [stack.author.id, stack.author.allow_remix]);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const first = (stack.author.name || stack.author.handle).trim().split(/\s+/)[0];

  async function run(p: Promise<boolean>) {
    setBusy(true);
    const ok = await p;
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <div className={sheet.scrim} onClick={onClose}>
      <div className={`${sheet.sheet} ${r.sheet}`} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-label="Repost or remix">
        <div className={sheet.grabber} />
        <div className={r.head}>
          <div className={r.title}>{stack.title}</div>
          <div className={r.by}>by {stack.author.name || `@${stack.author.handle}`}</div>
        </div>
        {e.reposted ? (
          <button className={`${r.card} ${r.cardDone}`} disabled={busy} onClick={() => run(a.undoRepost(stack.id, e))}>
            <span className={`${r.tile} ${r.tileDone}`}>
              <RepostGlyph size={22} color="oklch(55% 0.22 350)" />
            </span>
            <span className={r.text}>
              <span className={r.cardTitle}>Reposted</span>
              <span className={r.help}>On your profile. Tap to remove it.</span>
            </span>
            <svg className={r.end} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="oklch(55% 0.22 350)" strokeWidth="3" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        ) : (
          <button className={r.card} disabled={busy} onClick={() => run(a.repost(stack.id, e))}>
            <span className={`${r.tile} ${r.tileRepost}`}>
              <RepostGlyph size={22} color="oklch(22% 0.04 300)" />
            </span>
            <span className={r.text}>
              <span className={r.cardTitle}>Repost</span>
              <span className={r.help}>Share it on your profile as it is. It stays {first}&apos;s.</span>
            </span>
            <Chevron />
          </button>
        )}
        <button
          className={r.card}
          data-off={allowRemix ? undefined : ""}
          aria-disabled={!allowRemix}
          onClick={() => {
            if (!allowRemix) return;
            requireAuth(
              () => {
                onClose();
                router.push(remixPath(stack.id));
              },
              "Sign in to remix stacks.",
              `remix:${stack.id}`,
            );
          }}
        >
          <span className={`${r.tile} ${r.tileRemix}`}>
            <RemixGlyph size={22} />
          </span>
          <span className={r.text}>
            <span className={r.cardTitle}>Remix</span>
            <span className={r.help}>{allowRemix ? `Make your own copy to change. It links back to ${first}'s.` : `${first} doesn't allow remixes.`}</span>
          </span>
          {allowRemix && <Chevron />}
        </button>
        <button className={r.cancel} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Chevron() {
  return (
    <svg className={r.end} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="oklch(41.5% 0.035 300)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}
