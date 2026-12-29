"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { FEEDBACK_PATHS } from "@/components/icons";
import s from "./Pages.module.css";

/** Settings icons (settings pack): 18px line icons, drawn in the row's current colour. */
const paths: Record<string, ReactNode> = {
  person: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  remix: (
    <>
      <path d="M16 4h4v4" />
      <path d="M4 20L20 4" />
      <path d="M20 16v4h-4" />
      <path d="M14.5 14.5L20 20" />
      <path d="M4 4l5 5" />
    </>
  ),
  blocked: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 6l12 12" />
    </>
  ),
  feedback: FEEDBACK_PATHS,
  inbox: (
    <>
      <path d="M4 13.5l2.4-7.2A2 2 0 0 1 8.3 5h7.4a2 2 0 0 1 1.9 1.3l2.4 7.2V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18z" />
      <path d="M4 13.5h4.5l1.2 2h4.6l1.2-2H20" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6" />
      <circle cx="12" cy="17" r="0.4" fill="currentColor" />
    </>
  ),
  doc: (
    <>
      <path d="M7 3.5h7l4 4v13H7z" />
      <path d="M10 12h5M10 15.5h5" />
    </>
  ),
  mail: (
    <>
      <rect x="4" y="6" width="16" height="12" rx="2.5" />
      <path d="M4.5 7.5L12 13l7.5-5.5" />
    </>
  ),
  key: (
    <>
      <circle cx="8.5" cy="14.5" r="4" />
      <path d="M11.5 11.5L19 4M16 7l2.5 2.5" />
    </>
  ),
  trash: (
    <>
      <path d="M5 7h14" />
      <path d="M9.5 7V4.5h5V7" />
      <path d="M7 7l1 13h8l1-13" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4" />
      <path d="M6 4.5h11l-2 4 2 4H6" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4H6a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 6 20h4" />
      <path d="M14 8l4 4-4 4M18 12H9" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
      <circle cx="12" cy="12" r="6.5" />
    </>
  ),
};

export type IconName = keyof typeof paths;

export function SettingsIcon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {paths[name]}
    </svg>
  );
}

export function Chevron() {
  return (
    <svg className={s.chevron} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9.5 6l6 6-6 6" />
    </svg>
  );
}

/** The icon's soft square at a row's start. */
export function RowIcon({ name, danger }: { name: IconName; danger?: boolean }) {
  return (
    <span className={s.rowIcon} data-danger={danger || undefined}>
      <SettingsIcon name={name} />
    </span>
  );
}

/** A row that opens a page: icon, words (and a second line), an optional value, then ›. */
export function LinkRow({
  href,
  icon,
  label,
  sub,
  value,
  current,
  danger,
  onClick,
}: {
  href?: string;
  icon: IconName;
  label: string;
  sub?: string;
  value?: string;
  current?: boolean;
  danger?: boolean;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <RowIcon name={icon} danger={danger} />
      <span className={s.rowText}>
        <span className={s.rowLabel} data-danger={danger || undefined}>
          {label}
        </span>
        {sub && <span className={s.rowSub}>{sub}</span>}
      </span>
      {value && <span className={s.rowValue}>{value}</span>}
      <Chevron />
    </>
  );
  if (href)
    return (
      <Link href={href} className={s.row} data-current={current || undefined} aria-current={current ? "page" : undefined}>
        {inner}
      </Link>
    );
  return (
    <button type="button" className={s.row} onClick={onClick} disabled={!onClick}>
      {inner}
    </button>
  );
}

/**
 * A row with an on/off switch at its end; the whole row is the switch, unless `switchOnly`: then only the switch itself
 * turns it on or off, and the rest of the row is just words (Settings › Allow others to remix, Javonie Dec 29).
 */
export function SwitchRow({
  icon,
  label,
  sub,
  on,
  onToggle,
  disabled,
  switchOnly,
}: {
  icon?: IconName;
  label: string;
  sub?: string;
  on: boolean;
  onToggle: () => void;
  disabled?: boolean;
  switchOnly?: boolean;
}) {
  if (switchOnly)
    return (
      <div className={s.row} data-switch-only>
        {icon && <RowIcon name={icon} />}
        <span className={s.rowText}>
          <span className={s.rowLabel}>{label}</span>
          {sub && <span className={s.rowSub}>{sub}</span>}
        </span>
        <button type="button" role="switch" aria-checked={on} aria-label={label} className={`${s.switch} ${s.switchButton}`} data-on={on} onClick={onToggle} disabled={disabled}>
          <span className={s.knob} />
        </button>
      </div>
    );
  return (
    <button type="button" role="switch" aria-checked={on} className={s.row} onClick={onToggle} disabled={disabled}>
      {icon && <RowIcon name={icon} />}
      <span className={s.rowText}>
        <span className={s.rowLabel}>{label}</span>
        {sub && <span className={s.rowSub}>{sub}</span>}
      </span>
      <Switch on={on} />
    </button>
  );
}

export function Switch({ on }: { on: boolean }) {
  return (
    <span className={s.switch} data-on={on} aria-hidden>
      <span className={s.knob} />
    </span>
  );
}

/** A row of choices, one picked (Settings › Appearance: System · Light · Dark). */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className={s.segmented} role="radiogroup" aria-labelledby={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={s.segment} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
