"use client";

// The editor's Tips (Javonie, Dec 28), in place of the one-line hints. One list, shown two ways: a bordered box beside
// the editor on a desktop window wide enough for it (open until closed), or a menu under the toolbar's Tips button
// (phones, and windows too narrow for the box) that tapping outside closes. The wording is the editor's own tips.

import { CalendarIcon } from "@/components/PickDates";
import t from "./EditorTips.module.css";

const icon = (paths: React.ReactNode) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {paths}
  </svg>
);

type Tip = {
  name: string;
  text: string;
  icon: React.ReactNode;
  phoneOnly?: boolean;
};

const TIPS: Tip[] = [
  {
    name: "Enter",
    text: "Item name → note → next item",
    icon: icon(<path d="M19 5v6a3 3 0 0 1-3 3H6M10 10l-4 4 4 4" />),
  },
  {
    name: "Sec",
    text: "Add a section",
    icon: icon(
      <>
        <path d="M9 6h11M9 12h11M9 18h11" />
        <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" strokeWidth="3" />
      </>,
    ),
  },
  {
    name: "List",
    text: "Select numbers or bullets",
    icon: icon(
      <>
        <path d="M10 6h10M10 12h10M10 18h10" />
        <path
          d="M4 5l1.5-1v5M3.8 13.5a1.6 1.6 0 1 1 2.6 1.2L4 17h3"
          strokeWidth="1.6"
        />
      </>,
    ),
  },
  {
    name: "Order",
    text: "Move items",
    icon: icon(
      <>
        <path d="M8 4v16M4 8l4-4 4 4" />
        <path d="M16 20V4M12 16l4 4 4-4" />
      </>,
    ),
  },
  {
    name: "Link",
    text: "Rename a link",
    icon: icon(
      <>
        <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
        <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
      </>,
    ),
  },
  {
    name: "Date",
    text: "Add a date and time",
    icon: <CalendarIcon size={16} />,
  },
  {
    name: "Tags",
    text: "Add fun phrases",
    icon: icon(
      <>
        <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" />
        <circle cx="7.5" cy="7.5" r="1.5" />
      </>,
    ),
  },
  {
    name: "Duplicate",
    // Javonie, Dec 28: Duplicate is how to put an item between two others.
    text: "Duplicate an item to add one right below it",
    icon: icon(
      <>
        <rect x="8" y="8" width="12" height="12" rx="2.5" />
        <path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" />
      </>,
    ),
  },
  // Javonie, Dec 28 (card): Bold gets a tip too.
  {
    name: "Bold",
    text: "Make item headings bold or regular",
    icon: (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M7 4.5h6a3.75 3.75 0 0 1 0 7.5H7z" />
        <path d="M7 12h7a3.75 3.75 0 0 1 0 7.5H7z" />
      </svg>
    ),
  },
  {
    name: "Redo",
    text: "Tap Undo ⌄ to find it",
    icon: icon(
      <>
        <path d="M15 14l5-5-5-5" />
        <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
      </>,
    ),
  },
  // The closed toolbar's pill: only on a phone (from 900 wide the toolbar always shows).
  {
    name: "Menu",
    text: "Open the menu",
    phoneOnly: true,
    icon: icon(
      <>
        <rect x="3" y="7" width="18" height="10" rx="3" />
        <path d="M7 12h2M11 12h2M15 12h2" />
      </>,
    ),
  },
];

export default function EditorTips({
  id,
  as,
  phone,
  onClose,
  style,
  caret,
  panelRef,
  className,
}: {
  id: string;
  /** The box beside the editor, or the Tips button's menu. */
  as: "box" | "menu";
  /** Under 900 wide: the phone editor (its closed-toolbar pill has a tip). */
  phone: boolean;
  onClose: () => void;
  style?: React.CSSProperties;
  /** The menu's pointer, from its left edge: under the Tips button. */
  caret?: number;
  panelRef?: React.Ref<HTMLDivElement>;
  /** Where it sits (CreateScreen's .tipsBox / .tipsMenu). */
  className?: string;
}) {
  return (
    <div
      ref={panelRef}
      id={id}
      className={`${t.tips} ${className ?? ""}`}
      data-as={as}
      role={as === "menu" ? "dialog" : "region"}
      aria-label="Tips"
      style={style}
      // Keeps the caret where it is (like the toolbar).
      onMouseDown={(e) => e.preventDefault()}
    >
      {as === "menu" && caret != null && (
        <span className={t.caret} style={{ left: caret }} aria-hidden />
      )}
      <div className={t.head}>
        {as === "box" && (
          <svg
            className={t.bulb}
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M9 18h6M10 21.5h4" />
            <path d="M12 2.5a6.5 6.5 0 0 0-3.9 11.7c.6.5.9 1.1.9 1.8V16h6v-.1c0-.7.3-1.3.9-1.8A6.5 6.5 0 0 0 12 2.5z" />
          </svg>
        )}
        <h2 className={t.title}>Tips</h2>
        <button
          type="button"
          className={t.close}
          aria-label="Close tips"
          title="Close tips"
          onClick={onClose}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      {/* The tips scroll inside when the window is short (the phone keyboard, landscape). */}
      <div className={t.body}>
        <ul className={t.list}>
          {TIPS.filter((x) => phone || !x.phoneOnly).map((x) => (
            <li key={x.name} className={t.row}>
              <span className={t.icon}>{x.icon}</span>
              <span className={t.words}>
                <span className={t.name}>{x.name}</span>
                <span className={t.text}>{x.text}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className={t.foot}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          Drafts save on their own
        </div>
      </div>
    </div>
  );
}
