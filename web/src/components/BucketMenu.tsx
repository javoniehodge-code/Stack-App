"use client";

import { useRef, useState } from "react";
import { usePullToClose } from "@/lib/usePullToClose";
import { ShareIcon } from "@/components/icons";
import { VisIcon } from "@/components/Visibility";
import { BUCKET_VISIBILITY, type BucketVisibility } from "@/lib/buckets";
import sheet from "./Sheet.module.css";
import bs from "./BucketSheet.module.css";
import s from "./BucketMenu.module.css";
import { ThemeEmoji } from "@/components/ThemeEmoji";

/**
 * The open bucket's ⋯ menu for its owner (bucket tools § 8, picture 07), in both looks: titled with the bucket's tile
 * and name; Edit list, Show where picks came from (a switch, saved per bucket), Share and Delete list, which asks
 * first ("Delete {bucket}? Its N items will be removed. This can't be undone."). Unsorted has only the switch.
 * Public or Private (profile tabs pack, Dec 31) comes after Edit list, as "Who can see this stack?" does on a Stack.
 */
export default function BucketMenu({
  name,
  emoji,
  color,
  unsorted,
  count,
  sources,
  saving,
  close,
  onEdit,
  onSources,
  onShare,
  onDelete,
  visibility,
  onVisibility,
}: {
  visibility: BucketVisibility;
  onVisibility: (v: BucketVisibility) => void;
  name: string;
  emoji: string;
  color: string;
  unsorted: boolean;
  /** How many items the bucket has, for Delete's question. */
  count: number;
  sources: boolean;
  /** The switch's last change is still saving: it waits. */
  saving: boolean;
  close: (then?: () => void) => void;
  onEdit: () => void;
  onSources: (on: boolean) => void;
  onShare: () => void;
  /** Deletes the bucket; returns an error message to show, or null once it's gone. */
  onDelete: () => Promise<string | null>;
}) {
  const box = useRef<HTMLDivElement>(null);
  usePullToClose(box, true, () => close());
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const err = await onDelete();
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <div ref={box} tabIndex={-1} className={bs.sheet} style={{ outline: "none" }} onClick={(ev) => ev.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="bucket-menu-title" data-bucket-menu="">
        <div className={bs.grabber} />
        {asking ? (
          <div className={s.ask}>
            <h2 id="bucket-menu-title" className={s.askTitle}>
              Delete {name}?
            </h2>
            <p className={s.askText}>{count === 0 ? "It has no items." : count === 1 ? "Its 1 item will be removed." : `Its ${count} items will be removed.`} This can&rsquo;t be undone.</p>
            {error && (
              <div className={bs.error} role="alert">
                {error}
              </div>
            )}
            <button type="button" className={s.deleteBtn} disabled={busy} onClick={() => void remove()} autoFocus>
              {busy ? "Deleting…" : "Delete list"}
            </button>
            <button type="button" className={s.cancelBtn} disabled={busy} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <>
            <div className={s.head}>
              <span className={s.tile} style={{ background: color }} aria-hidden>
                <ThemeEmoji e={emoji} />
              </span>
              <h2 id="bucket-menu-title" className={s.title}>
                {name}
              </h2>
            </div>
            <div className={s.rows}>
              {!unsorted && (
                <button type="button" className={s.row} onClick={() => close(onEdit)}>
                  <span className={s.icon}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 013 3L8 18.5 4 20z" />
                    </svg>
                  </span>
                  <span className={s.text}>
                    <span className={s.label}>Edit list</span>
                    <span className={s.sub}>Name, emoji and colour</span>
                  </span>
                </button>
              )}
              {!unsorted && (
                <div className={s.vis} role="radiogroup" aria-labelledby="bucket-vis-title">
                  <div id="bucket-vis-title" className={s.visTitle}>
                    Who can see this list?
                  </div>
                  {(["public", "private"] as const).map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={visibility === k} className={s.row} onClick={() => onVisibility(k)}>
                      <span className={s.icon}>
                        <VisIcon value={k} size={20} color="currentColor" />
                      </span>
                      <span className={s.text}>
                        <span className={s.label}>{BUCKET_VISIBILITY[k].label}</span>
                        <span className={s.sub}>{BUCKET_VISIBILITY[k].hint}</span>
                      </span>
                      <span className={s.radio} aria-hidden />
                    </button>
                  ))}
                </div>
              )}
              <button type="button" role="switch" aria-checked={sources} aria-busy={saving || undefined} aria-disabled={saving || undefined} className={s.row} onClick={() => !saving && onSources(!sources)}>
                <span className={s.icon}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M10 14a4.5 4.5 0 006.4 0l3-3a4.5 4.5 0 00-6.4-6.4l-1 1" />
                    <path d="M14 10a4.5 4.5 0 00-6.4 0l-3 3a4.5 4.5 0 006.4 6.4l1-1" />
                  </svg>
                </span>
                <span className={s.text}>
                  <span className={s.label}>Show where picks came from</span>
                  <span className={s.sub}>The Stack name under each pick</span>
                </span>
                <span className={bs.switch} aria-checked={sources} aria-hidden>
                  <span className={bs.knob} />
                </span>
              </button>
              {!unsorted && (
                <button type="button" className={s.row} onClick={() => close(onShare)}>
                  <span className={s.icon}>
                    <ShareIcon size={20} />
                  </span>
                  <span className={s.text}>
                    <span className={s.label}>Share</span>
                  </span>
                </button>
              )}
              {!unsorted && (
                <button type="button" className={s.row} data-danger="" onClick={() => setAsking(true)}>
                  <span className={s.icon}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />
                    </svg>
                  </span>
                  <span className={s.text}>
                    <span className={s.label}>Delete list</span>
                  </span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
