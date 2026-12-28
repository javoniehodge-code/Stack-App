"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { createClient } from "@/lib/supabase/client";
import PageTop from "../PageTop";
import { Segmented, SwitchRow } from "../parts";
import s from "../Pages.module.css";

/** One person's notification settings (public.notification_settings). No row yet means these defaults (pack). */
const DEFAULTS = {
  push: false,
  activity_email: "weekly" as Email,
  news: false,
  comments: true,
  follows: true,
  remixes: true,
  likes: true,
  saves: false,
  reposts: false,
};
type Email = "off" | "daily" | "weekly";
type Prefs = typeof DEFAULTS;
type Key = keyof Prefs;
const COLUMNS = Object.keys(DEFAULTS).join(",");

const EMAILS: { value: Email; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
];
const TYPES: { key: Key; label: string }[] = [
  { key: "comments", label: "Comments" },
  { key: "follows", label: "New followers" },
  { key: "remixes", label: "Remixes" },
  { key: "likes", label: "Likes" },
  { key: "saves", label: "Saves" },
  { key: "reposts", label: "Reposts" },
];

/**
 * Notifications (settings pack 4). These only decide what also reaches your phone or email; everything still shows
 * in the Inbox. Each change saves at once, like the remix switch, and goes back with a toast if it couldn't.
 */
export default function NotificationsScreen() {
  const toast = useToast();
  const { viewer } = useAuth();
  const [prefs, setPrefs] = useState<{ id: string; value: Prefs } | null>(null);
  // Per setting: what the database holds as far as we know, what was tapped last, and whether a save is running.
  // Saves for one setting go one at a time, and each sends the latest tap, so the database ends on what the screen
  // shows even when replies come back out of order.
  const saved = useRef<Partial<Prefs>>({});
  const wanted = useRef<Partial<Prefs>>({});
  const running = useRef(new Set<Key>());
  const id = viewer?.id;
  const value = prefs && prefs.id === id ? prefs.value : null;

  useEffect(() => {
    if (!id) return;
    let live = true;
    createClient()
      .from("notification_settings")
      .select(COLUMNS)
      .eq("user_id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!live) return;
        if (error) return toast("Couldn't load your notification settings. Try again.");
        const loaded = { ...DEFAULTS, ...((data as Partial<Prefs> | null) ?? {}) };
        saved.current = { ...loaded };
        wanted.current = { ...loaded };
        setPrefs({ id, value: loaded });
      });
    return () => {
      live = false;
    };
  }, [id, toast]);

  async function change<K extends Key>(key: K, next: Prefs[K]) {
    if (!id || !value) return;
    const put = (v: Prefs[K]) => setPrefs((p) => (p && p.id === id ? { id, value: { ...p.value, [key]: v } } : p));
    put(next);
    wanted.current[key] = next;
    if (running.current.has(key)) return; // the save already running sends this tap when it's done
    running.current.add(key);
    try {
      while (wanted.current[key] !== saved.current[key]) {
        const v = wanted.current[key] as Prefs[K];
        const { error } = await createClient()
          .from("notification_settings")
          .upsert({ user_id: id, [key]: v }, { onConflict: "user_id" });
        if (error) {
          const back = saved.current[key] as Prefs[K];
          wanted.current[key] = back;
          put(back);
          toast("Couldn't save. Try again.");
          break;
        }
        saved.current[key] = v;
      }
    } finally {
      running.current.delete(key);
    }
  }

  return (
    <>
      <PageTop title="Notifications" />
      <div className={s.scroll}>
        <p className={s.intro}>Everything always shows in your Inbox. These only decide what also reaches your phone or email.</p>
        {value === null ? (
          <div className={s.group}>
            <div className={s.empty}>Loading…</div>
          </div>
        ) : (
          <>
            <div className={s.section}>Push</div>
            <div className={s.group}>
              <SwitchRow
                icon="phone"
                label="Push notifications"
                sub="On iPhone, add Tundra to your Home Screen first"
                on={value.push}
                onToggle={() => change("push", !value.push)}
              />
            </div>
            <div className={s.section} id="activity-emails">
              Activity emails
            </div>
            <Segmented label="activity-emails" options={EMAILS} value={value.activity_email} onChange={(v) => change("activity_email", v)} />
            <div className={s.section}>Notify me about</div>
            <div className={s.group}>
              {TYPES.map((t) => (
                <SwitchRow key={t.key} label={t.label} on={value[t.key] as boolean} onToggle={() => change(t.key, !value[t.key])} />
              ))}
            </div>
            <div className={`${s.group} ${s.groupGap}`}>
              <SwitchRow label="News from Tundra" sub="New features, now and then" on={value.news} onToggle={() => change("news", !value.news)} />
            </div>
            <p className={s.note}>Sign-in codes and account and safety emails are always sent.</p>
          </>
        )}
      </div>
    </>
  );
}
