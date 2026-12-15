"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import { Chevron } from "@/components/ProfileShare";
import { fetchMyBlocks } from "@/lib/blocks";
import { LOOK_EVENT, currentLook, lookWasChosen, setLook, type Look, type Scheme } from "@/lib/look";
import { createClient } from "@/lib/supabase/client";
import EditProfileSheet from "../profile/EditProfileSheet";
import p from "../profile/Profile.module.css";
import SettingsHeader from "./SettingsHeader";
import s from "./Settings.module.css";

const subscribeLook = (onChange: () => void) => {
  window.addEventListener(LOOK_EVENT, onChange);
  return () => window.removeEventListener(LOOK_EVENT, onChange);
};
/** "plain dark", "party light" and so on, or "" while this browser has never chosen a look. */
const lookSnapshot = () => {
  if (!lookWasChosen()) return "";
  const { look, scheme } = currentLook();
  return `${look} ${scheme}`;
};

export default function SettingsScreen() {
  const router = useRouter();
  const { viewer, requireAuth } = useAuth();
  const [editing, setEditing] = useState(false);
  const [blocked, setBlocked] = useState<number | null>(null);
  // The look switch (docs/plain-look-plan.md › Phase 1): hidden until this browser has opened a ?look= address once.
  const lookKey = useSyncExternalStore(subscribeLook, lookSnapshot, () => "");
  const look = lookKey ? { look: lookKey.split(" ")[0] as Look, scheme: lookKey.split(" ")[1] as Scheme } : null;
  const switchLook = (next: { look: Look; scheme: Scheme }) => setLook(next.look, next.scheme);

  useEffect(() => {
    if (!viewer) return;
    fetchMyBlocks(createClient()).then((list) => setBlocked(list.length));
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
        <button className={s.logOut} onClick={logOut}>
          Log out
        </button>
        {look && (
          <>
            <div className={s.section}>Look preview (only this browser)</div>
            <div className={s.group}>
              <button className={s.row} onClick={() => switchLook({ ...look, look: look.look === "plain" ? "party" : "plain" })}>
                <span className={s.rowLabel}>Look</span>
                <span className={s.rowValue}>{look.look === "plain" ? "Plain" : "Party"}</span>
              </button>
              {look.look === "plain" && (
                <button className={s.row} onClick={() => switchLook({ ...look, scheme: look.scheme === "dark" ? "light" : "dark" })}>
                  <span className={s.rowLabel}>Colours</span>
                  <span className={s.rowValue}>{look.scheme === "dark" ? "Black" : "White"}</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {editing && <EditProfileSheet onClose={() => setEditing(false)} />}
    </main>
  );
}
