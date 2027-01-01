"use client";

import { useEffect, useRef, useState } from "react";
import { SearchIcon } from "@/components/icons";
import { LIST_CHARACTER, STACK_CHARACTER } from "./characters";
import t from "./ProfileTabBar.module.css";

/** From this width a profile is two boxes, the profile on the left and the tabs on the right (profile tabs pack). */
export const BOXES = "(min-width: 900px)";

/**
 * The profile's tabs and what sits under them (profile tabs pack, Dec 31): your own profile has Stacks, Lists, Saved
 * and Drafts; anyone else's has Stacks, Lists and Reposts. Each tab is an address (?tab=), so links and Back work.
 */

export type TabIconName = "stacks" | "lists" | "saved" | "drafts" | "reposts";

/** The tabs' line symbols (17px on a phone, 23px on desktop; the empty screens draw them larger). */
export function TabIcon({ name, size = 17 }: { name: TabIconName; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "stacks":
      return (
        <svg {...common}>
          <path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z" />
          <path d="M3.5 12l8.5 4.5 8.5-4.5" />
          <path d="M3.5 16l8.5 4.5 8.5-4.5" />
        </svg>
      );
    case "lists":
      return (
        <svg {...common}>
          <path d="M3.5 6l1.5 1.5L8 4.5" />
          <path d="M3.5 12l1.5 1.5L8 10.5" />
          <path d="M3.5 18l1.5 1.5L8 16.5" />
          <path d="M11.5 6.5h9M11.5 12.5h9M11.5 18.5h9" />
        </svg>
      );
    case "saved":
      return (
        <svg {...common}>
          <path d="M6.5 3.5h11v17L12 16.5l-5.5 4z" />
        </svg>
      );
    case "drafts":
      return (
        <svg {...common}>
          <path d="M11 4.5H6a2 2 0 00-2 2V18a2 2 0 002 2h11.5a2 2 0 002-2v-5" />
          <path d="M18 3.5a2.1 2.1 0 013 3L13 14.5l-4 1 1-4z" />
        </svg>
      );
    case "reposts":
      return (
        <svg {...common}>
          <path d="M17 3.5l3.5 3.5L17 10.5" />
          <path d="M3.5 11.5V10a3 3 0 013-3h14" />
          <path d="M7 20.5L3.5 17 7 13.5" />
          <path d="M20.5 12.5V14a3 3 0 01-3 3h-14" />
        </svg>
      );
  }
}

export type TabDef<K extends string> = { key: K; label: string; icon: TabIconName };

/** The tabs: equal widths, a symbol and a word; the open one in ink with a 3px line under it. */
export function TabBar<K extends string>({ tabs, selected, onSelect }: { tabs: TabDef<K>[]; selected: K; onSelect: (k: K) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // Arrow keys move along the tabs (the open one is the only one in the Tab order).
  const keys = (e: React.KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : step ? (i + step + tabs.length) % tabs.length : -1;
    if (to < 0) return;
    e.preventDefault();
    onSelect(tabs[to].key);
    refs.current[to]?.focus();
  };
  return (
    <div className={t.tabs} role="tablist" aria-label="Profile" data-profile-tabs>
      {tabs.map((tab, i) => {
        const on = tab.key === selected;
        return (
          <button
            key={tab.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`profile-tab-${tab.key}`}
            aria-selected={on}
            aria-controls="profile-tab-panel"
            tabIndex={on ? 0 : -1}
            className={t.tab}
            data-tab={tab.key}
            onClick={() => onSelect(tab.key)}
            onKeyDown={(e) => keys(e, i)}
          >
            <span className={t.tabIcon}>
              <TabIcon name={tab.icon} />
            </span>
            <span className={t.tabWord}>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Swiping left or right on a phone changes tabs (both kinds of profile). Only a clearly sideways swipe counts, and
 * never one starting at the screen's edges (the phone's own swipe to go back), so scrolling is never taken over.
 */
export function useTabSwipe<K extends string>(keys: K[], selected: K, onSelect: (k: K) => void) {
  const start = useRef<{ x: number; y: number; at: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => {
      const touch = e.touches[0];
      if (e.touches.length !== 1 || !touch) return void (start.current = null);
      const w = window.innerWidth;
      // Wide screens have no swiping; the edges belong to the phone.
      if (w >= 900 || touch.clientX < 28 || touch.clientX > w - 28) return void (start.current = null);
      // Not from inside something that scrolls sideways of its own.
      if ((e.target as HTMLElement).closest("[data-no-swipe], input, textarea")) return void (start.current = null);
      start.current = { x: touch.clientX, y: touch.clientY, at: Date.now() };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current;
      start.current = null;
      const touch = e.changedTouches[0];
      if (!s || !touch) return;
      const dx = touch.clientX - s.x;
      const dy = touch.clientY - s.y;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.8 || Date.now() - s.at > 700) return;
      const i = keys.indexOf(selected);
      const to = keys[i + (dx < 0 ? 1 : -1)];
      if (to) onSelect(to);
    },
    onTouchCancel: () => {
      start.current = null;
    },
  };
}

/** The second row's left side: Public / Private (or Saved / Reposts, or Drafts alone, always on). */
export function Segments<K extends string>({ options, selected, onSelect, label }: { options: { key: K; label: string; lock?: boolean }[]; selected: K; onSelect: (k: K) => void; label: string }) {
  return (
    <div className={t.segments} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" className={t.segment} aria-pressed={o.key === selected} onClick={() => onSelect(o.key)}>
          {o.lock && <LockIcon size={13} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A round button on the second row's right side: the search, View, Create or Select. */
export function RoundButton({ label, onClick, disabled, pressed, buttonRef, solid, gradient, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; buttonRef?: React.Ref<HTMLButtonElement>; solid?: boolean; gradient?: boolean; children: React.ReactNode }) {
  return (
    <button ref={buttonRef} type="button" className={t.round} data-solid={solid || undefined} data-gradient={gradient || undefined} aria-label={label} onClick={onClick} disabled={disabled} aria-pressed={pressed}>
      {children}
    </button>
  );
}

export function SecondRow({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className={t.row}>
      {left}
      <div className={t.rowRight}>{right}</div>
    </div>
  );
}

export const CancelButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className={t.cancel} onClick={onClick}>
    Cancel
  </button>
);

export const SearchButton = ({ open, onClick }: { open: boolean; onClick: () => void }) => (
  <RoundButton label="Search" onClick={onClick} pressed={open}>
    <SearchIcon size={17} color="currentColor" width={2} />
  </RoundButton>
);

/** View: the grid symbol in grid view, the list symbol in list view; tapping switches. */
export function ViewIcon({ list }: { list: boolean }) {
  return list ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 6h1M4 12h1M4 18h1M9 6h11M9 12h11M9 18h11" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.8" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" />
    </svg>
  );
}

export const SelectIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8.5 12.2l2.4 2.4 4.6-4.8" />
  </svg>
);

export const PlusIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export function LockIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5" />
    </svg>
  );
}

/** "No Stacks Yet": a circle with the tab's symbol and the words, centred in the space below the tabs. */
export function EmptyTab({ icon, text }: { icon: TabIconName; text: string }) {
  return (
    <div className={t.empty} role="status">
      <span className={t.emptyCircle} aria-hidden>
        <TabIcon name={icon} size={40} />
      </span>
      <div className={t.emptyText}>{text}</div>
    </div>
  );
}

/** Before your first Stack or list: the drawing, a heading, a line and the gradient Create button. */
export function FirstTime({ kind, onCreate }: { kind: "stacks" | "lists"; onCreate: () => void }) {
  const copy =
    kind === "stacks"
      ? { svg: STACK_CHARACTER, heading: "I\u2019m feeling a little empty", line: "Feed me your favorite things.", button: "Create a Stack" }
      : { svg: LIST_CHARACTER, heading: "Got plans for me?", line: "Trips, gifts, shows to watch.", button: "Create a list" };
  return (
    <div className={t.first}>
      {/* Inline, so the arms and legs (currentColor) follow the text colour; hidden from screen readers. */}
      <span className={t.firstArt} aria-hidden dangerouslySetInnerHTML={{ __html: copy.svg }} />
      <h2 className={t.firstHeading}>{copy.heading}</h2>
      <p className={t.firstLine}>{copy.line}</p>
      <button type="button" className={t.firstButton} onClick={onCreate}>
        <PlusIcon />
        {copy.button}
      </button>
    </div>
  );
}

/**
 * The one line on Saved and Drafts the first time they're opened: a lock, the words and ×. Gone for good once closed or
 * once they leave the tab (kept on this device).
 */
export function useOneTimeNote(key: string, active: boolean) {
  const storage = `tundra:note:${key}`;
  const [shown, setShown] = useState<boolean | null>(null);
  useEffect(() => {
    if (!active) return;
    if (!firstSeen.has(storage)) {
      let seen = false;
      try {
        seen = localStorage.getItem(storage) === "1";
        localStorage.setItem(storage, "1");
      } catch {}
      firstSeen.set(storage, seen);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once the tab opens
    setShown(!firstSeen.get(storage));
    const opened = Date.now();
    return () => {
      // Leaving the tab ends it for good (not the development double run, which ends at once).
      if (Date.now() - opened > 100) firstSeen.set(storage, true);
    };
  }, [active, storage]);
  return {
    shown: active && shown === true,
    close: () => {
      firstSeen.set(storage, true);
      setShown(false);
    },
  };
}
/** What each note's first look found, for this page load (it's marked seen on the device at once). */
const firstSeen = new Map<string, boolean>();

export function OneTimeNote({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className={t.note} role="note">
      <LockIcon size={15} />
      <span className={t.noteText}>{text}</span>
      <button type="button" className={t.noteClose} aria-label="Close" onClick={onClose}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
        </svg>
      </button>
    </div>
  );
}
