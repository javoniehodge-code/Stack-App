"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import { Chevron } from "@/components/ProfileShare";
import { fetchMyBlocks } from "@/lib/blocks";
import { useEditorTips } from "@/lib/editorTips";
import { LOOK_EVENT, schemePref, setScheme, type SchemePref } from "@/lib/look";
import { createClient } from "@/lib/supabase/client";
import EditProfileSheet from "../profile/EditProfileSheet";
import p from "../profile/Profile.module.css";
import SettingsHeader from "./SettingsHeader";
import s from "./Settings.module.css";

const subscribeLook = (onChange: () => void) => {
  window.addEventListener(LOOK_EVENT, onChange);
  return () => window.removeEventListener(LOOK_EVENT, onChange);
};
const APPEARANCE: { pref: SchemePref; label: string }[] = [
  { pref: "system", label: "System" },
  { pref: "light", label: "Light" },
  { pref: "dark", label: "Dark" },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { viewer, requireAuth } = useAuth();
  const [editing, setEditing] = useState(false);
  const [blocked, setBlocked] = useState<number | null>(null);
  // Reviewers only (reports MVP): a link to the reports inbox. The inbox itself checks again on the server.
  const [reviewer, setReviewer] = useState(false);
  // Settings → Appearance (plain-look plan step 20): System (follows the phone, the default), Light or Dark.
  const pref = useSyncExternalStore(subscribeLook, schemePref, () => "system" as SchemePref);
  // Settings → Editor tips (editor tips pack, Dec 17): the same setting as the editor's Tips button and a hint's ✕.
  const [tips, setTips] = useEditorTips(viewer?.id ?? null);

  useEffect(() => {
    if (!viewer) return;
    fetchMyBlocks(createClient()).then((list) => setBlocked(list.length));
    createClient()
      .rpc("am_moderator")
      .then(({ data }) => setReviewer(data === true));
  }, [viewer]);

  if (!viewer) {
    return (
      <main className={`${shell.screen} ${p.gate}`}>
        <h1 className={p.gateTitle}>Sign in to change your settings</h1>
        <button className={p.gateButton} onClick={() => requireAuth(null, "Sign in to change your settings.")}>
          Sign in / Create account
        </button>
      </main>
    );
  }

  async function logOut() {
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <main className={shell.screen}>
      <SettingsHeader title="Settings and privacy" />
      <div className={s.scroll}>
        <div className={s.section}>Editor</div>
        <div className={s.group}>
          <button type="button" role="switch" aria-checked={tips} className={s.row} onClick={() => setTips(!tips)}>
            <span className={s.rowText}>
              <span className={s.rowLabel}>Editor tips</span>
              <span className={s.rowSub}>Little hints under the item you&apos;re editing</span>
            </span>
            <span className={s.switch} data-on={tips} aria-hidden>
              <span className={s.knob} />
            </span>
          </button>
        </div>
        <div className={s.section}>Account</div>
        <div className={s.group}>
          <button className={s.row} onClick={() => setEditing(true)}>
            <span className={s.rowLabel}>Edit profile</span>
            <Chevron />
          </button>
          <Link href="/settings/account" className={s.row}>
            <span className={s.rowLabel}>Account and sign-in</span>
            <Chevron />
          </Link>
        </div>
        <div className={s.section}>Privacy</div>
        <div className={s.group}>
          <Link href="/settings/blocked" className={s.row}>
            <span className={s.rowLabel}>Blocked accounts</span>
            {!!blocked && <span className={s.rowValue}>{blocked}</span>}
            <Chevron />
          </Link>
        </div>
        {reviewer && (
          <>
            <div className={s.section}>Moderation</div>
            <div className={s.group}>
              <Link href="/admin/reports" className={s.row}>
                <span className={s.rowLabel}>Reports inbox</span>
                <Chevron />
              </Link>
            </div>
          </>
        )}
        <div className={s.section} id="appearance">
          Appearance
        </div>
        <div className={s.group} role="radiogroup" aria-labelledby="appearance">
          {APPEARANCE.map((o) => (
            <button key={o.pref} className={s.row} role="radio" aria-checked={pref === o.pref} onClick={() => setScheme(o.pref)}>
              <span className={s.rowLabel}>{o.label}</span>
              {pref === o.pref && (
                <svg className={s.check} width="18" height="18" viewBox="0 0 24 24" aria-hidden>
                  <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </button>
          ))}
        </div>
        <button className={s.logOut} onClick={logOut}>
          Log out
        </button>
      </div>
      {editing && <EditProfileSheet onClose={() => setEditing(false)} />}
    </main>
  );
}
