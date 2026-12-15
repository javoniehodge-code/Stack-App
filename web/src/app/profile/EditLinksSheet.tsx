"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { FOCUSABLE } from "@/components/AuthSheet";
import { fetchProfile } from "@/lib/queries";
import { cleanLinkAddress, guessLinkType, LINK_TYPES, linkAddressOk, linkType, profileLinkList, SOCIAL_FIELDS, toHandle } from "@/lib/socials";
import { createClient } from "@/lib/supabase/client";
import type { LinkType, Profile, ProfileLink, Socials } from "@/lib/types";
import { useBackClose } from "@/lib/useBackClose";
import { LinkTile } from "./ProfileTabs";
import e from "./EditLinks.module.css";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Edit links (Profile v2 P3b, the Dec 1 handoff): Cancel · Edit links · Save over the profile. One LINKS card that
 * looks like Connect (Instagram, TikTok, X, YouTube, Facebook, Email, then custom links in the order added), and an
 * ADD A LINK box for the custom link types not used yet. Nothing is saved until Save; Cancel, Back and the backdrop
 * discard. A custom link is removed by deleting its address.
 */
export default function EditLinksSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { viewer, setViewer } = useAuth();
  const close = useBackClose("editSheet", onClose);
  const [socials, setSocials] = useState<Socials>(() => ({ ...(viewer?.socials ?? {}) }));
  // Addresses show as stored (without https:// or a trailing /), so only a real edit counts as a change.
  const [links, setLinks] = useState<ProfileLink[]>(() => (viewer ? savedLinks(viewer) : []));
  // The add box: its address, the type chosen (null: the default), whether the type was picked by hand (then typing
  // no longer guesses it), and whether Add was tried with a bad address.
  const [addUrl, setAddUrl] = useState("");
  const [addType, setAddType] = useState<LinkType | null>(null);
  const [typePicked, setTypePicked] = useState(false);
  const [addTried, setAddTried] = useState(false);
  // Save was tried with a bad email or address: their rows show what's wrong.
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  // Whose links these are, while the sheet is on screen: a save that finishes after Log out, a change of account or
  // the sheet going away (unmount) is ignored, so it can't put the old profile back, close or toast (as in ProfileMenu).
  // Set in the effect's setup and cleared in its cleanup, keyed on the account: Strict Mode's setup → cleanup → setup
  // (development) ends with it set; Log out or another account runs the cleanup and sets the new id (or none), which
  // a save started by the old account doesn't match; unmount leaves it cleared.
  const owner = useRef<string | null>(null);
  const viewerId = viewer?.id ?? null;
  useEffect(() => {
    owner.current = viewerId;
    return () => {
      owner.current = null;
    };
  }, [viewerId]);

  // Focus (as in AuthSheet and ProfileMenu): it starts on Cancel, Tab and Shift+Tab stay inside the sheet, Escape
  // cancels, and when the sheet goes away focus returns to what opened it (Edit links).
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheetRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) requestAnimationFrame(() => opener.focus({ preventScroll: true }));
    };
  }, []);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        return close();
      }
      if (ev.key !== "Tab" || !sheetRef.current) return;
      const items = [...sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const inside = sheetRef.current.contains(document.activeElement);
      if (ev.shiftKey && (!inside || document.activeElement === first)) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && (!inside || document.activeElement === last)) {
        ev.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  if (!viewer) return null;

  const used = links.map((l) => l.type);
  const free = LINK_TYPES.filter((t) => !used.includes(t.key));
  const current = free.find((t) => t.key === addType) ?? free.find((t) => t.key === "website") ?? free[0];
  const addOk = linkAddressOk(addUrl);
  const email = (socials.email ?? "").trim();
  const emailBad = tried && !!email && !EMAIL.test(email);

  function add() {
    if (!current) return;
    if (!addOk) return setAddTried(true);
    setLinks((ls) => [...ls, { type: current.key, heading: current.label, url: addUrl.trim() }]);
    setAddUrl("");
    setAddType(null);
    setTypePicked(false);
    setAddTried(false);
  }

  async function save() {
    if (busy) return;
    if ((email && !EMAIL.test(email)) || links.some((l) => l.url.trim() && !linkAddressOk(l.url))) {
      setTried(true);
      return toast("Check the highlighted links");
    }
    const nextSocials: Socials = { ...viewer!.socials };
    for (const f of SOCIAL_FIELDS) {
      const v = toHandle(f.key, socials[f.key] ?? "");
      if (v) nextSocials[f.key] = v;
      else delete nextSocials[f.key];
    }
    const nextLinks: ProfileLink[] = links
      .filter((l) => l.url.trim())
      .map((l) => ({ type: l.type, heading: l.heading.trim() || linkType(l.type).label, url: cleanLinkAddress(l.url) }));
    const changes: Partial<Profile> = {};
    if (JSON.stringify(nextSocials) !== JSON.stringify(viewer!.socials ?? {})) changes.socials = nextSocials;
    // Only sent when changed, so socials still save before the profile_links migration.
    if (JSON.stringify(nextLinks) !== JSON.stringify(savedLinks(viewer!))) changes.links = nextLinks;
    const me = viewer!.id;
    if (Object.keys(changes).length) {
      setBusy(true);
      const sb = createClient();
      const { error } = await sb.from("profiles").update(changes).eq("id", me);
      const data = error ? null : await fetchProfile(sb, "id", me);
      // Logged out, another account, or the sheet gone since: not this sheet's answer any more.
      if (owner.current !== me) return;
      setBusy(false);
      if (error) {
        if (error.code === "23514") {
          setTried(true);
          return toast("Check the highlighted links");
        }
        return toast(error.code === "PGRST204" ? "Couldn't save right now. Try again later." : "Couldn't save. Try again.");
      }
      if (data) setViewer(data);
    }
    owner.current = null;
    close(() => router.refresh());
    toast("Links updated");
  }

  const setLink = (type: LinkType, patch: Partial<ProfileLink>) => setLinks((ls) => ls.map((l) => (l.type === type ? { ...l, ...patch } : l)));

  return (
    <div className={e.scrim} onClick={() => close()}>
      <div ref={sheetRef} className={e.sheet} role="dialog" aria-modal="true" aria-labelledby="edit-links-title" onClick={(ev) => ev.stopPropagation()}>
        <div className={e.head}>
          <button type="button" className={e.cancel} onClick={() => close()}>
            Cancel
          </button>
          <span id="edit-links-title" className={e.title}>
            Edit links
          </span>
          <button type="button" className={e.save} onClick={save} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
        <div className={e.body}>
          <div className={e.label}>Links</div>
          <div className={e.card}>
            {SOCIAL_FIELDS.map((f) => {
              const value = socials[f.key] ?? "";
              const isEmail = f.key === "email";
              return (
                <Row key={f.key} k={f.key} filled={!!value.trim()} error={isEmail && emailBad ? "Enter an email like you@example.com" : ""}>
                  <span className={e.name}>{f.label}</span>
                  <span className={e.valueLine}>
                    {!isEmail && (
                      <span className={e.at} aria-hidden>
                        @
                      </span>
                    )}
                    <input
                      className={e.value}
                      value={isEmail ? value : value.replace(/^@/, "")}
                      type={isEmail ? "email" : "text"}
                      inputMode={isEmail ? "email" : "text"}
                      placeholder={f.placeholder}
                      aria-label={isEmail ? "Contact email" : `${f.label} username`}
                      maxLength={200}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      onChange={(ev) => setSocials((s) => ({ ...s, [f.key]: ev.target.value }))}
                      onBlur={(ev) => setSocials((s) => ({ ...s, [f.key]: toHandle(f.key, ev.target.value) }))}
                    />
                  </span>
                </Row>
              );
            })}
            {links.map((l) => {
              const t = linkType(l.type);
              const bad = tried && !!l.url.trim() && !linkAddressOk(l.url);
              return (
                <Row key={l.type} k={l.type} filled={!!l.url.trim()} error={bad ? "Enter a web address, like yoursite.com" : ""}>
                  <input
                    className={e.nameInput}
                    value={l.heading}
                    placeholder={t.label}
                    aria-label={`${t.label} heading`}
                    maxLength={40}
                    onChange={(ev) => setLink(l.type, { heading: ev.target.value })}
                  />
                  <span className={e.valueLine}>
                    <input
                      className={e.value}
                      value={l.url}
                      placeholder="Delete to remove"
                      aria-label={`${t.label} address`}
                      inputMode="url"
                      maxLength={2048}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      onChange={(ev) => setLink(l.type, { url: ev.target.value })}
                    />
                  </span>
                </Row>
              );
            })}
          </div>
          <div className={e.hint}>This is how your Connect tab will look. Empty ones don&apos;t show. To remove a link, delete its address. Tap a link&apos;s heading to rename it.</div>

          {current ? (
            <>
              <div className={e.label} style={{ marginTop: 22 }}>
                Add a link
              </div>
              <div className={`${e.card} ${e.addCard}`} style={{ padding: 12 }}>
                <div className={e.addRow}>
                  <label className={e.typePill} style={{ background: current.bg }}>
                    <span className={e.typeIcon} aria-hidden>
                      {current.icon}
                    </span>
                    {current.label}
                    <svg className={e.chevron} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                    <select
                      className={e.select}
                      value={current.key}
                      aria-label="Link type"
                      onChange={(ev) => {
                        setAddType(ev.target.value as LinkType);
                        setTypePicked(true);
                      }}
                    >
                      {free.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <input
                    className={e.addInput}
                    data-bad={addTried || undefined}
                    value={addUrl}
                    placeholder="Paste the link"
                    aria-label="Link address"
                    inputMode="url"
                    maxLength={2048}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(ev) => {
                      const v = ev.target.value;
                      setAddUrl(v);
                      setAddTried(false);
                      const guess = guessLinkType(v);
                      if (!typePicked && guess && !used.includes(guess)) setAddType(guess);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter") {
                        ev.preventDefault();
                        add();
                      }
                    }}
                  />
                </div>
                {addTried && (
                  <div className={e.addError} role="alert">
                    Paste a web address, like yoursite.com
                  </div>
                )}
                <button type="button" className={e.addButton} data-ready={addOk || undefined} aria-disabled={!addOk} onClick={add}>
                  ＋ Add
                </button>
              </div>
              <div className={e.hint}>
                One of each: Newsletter, Bookings, Website, Shop, Podcast, Portfolio. {free.length === 1 ? "1 type left." : `${free.length} types left.`}
              </div>
            </>
          ) : (
            <div className={e.allUsed}>You&apos;ve added one of each link type.</div>
          )}
        </div>
      </div>
    </div>
  );
}

/** The profile's custom links as Save would store them, to compare edits against. */
const savedLinks = (p: Profile) => profileLinkList(p).map((l) => ({ type: l.type, heading: l.heading, url: cleanLinkAddress(l.url) }));

/** One row of the LINKS card: icon tile, name and value, an error under them, and a ↗ (faded when empty). */
function Row({ k, filled, error, children }: { k: string; filled: boolean; error: string; children: React.ReactNode }) {
  return (
    <div className={e.row} data-empty={!filled || undefined}>
      <LinkTile k={k} />
      <span className={e.rowBody}>
        {children}
        {error && (
          <span className={e.rowError} role="alert">
            {error}
          </span>
        )}
      </span>
      <span className={e.arrow} aria-hidden>
        ↗
      </span>
    </div>
  );
}
