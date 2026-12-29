"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import { useFeedback } from "@/components/Feedback";
import { useRouter } from "@/lib/router";
import { LOOK_EVENT, schemePref, setScheme, type SchemePref } from "@/lib/look";
import { createClient } from "@/lib/supabase/client";
import p from "../profile/Profile.module.css";
import { LinkRow, Pending, Segmented, SettingsIcon, SwitchRow } from "./parts";
import PageTop from "./PageTop";
import s from "./Pages.module.css";

/**
 * The Settings pages (settings pack). Each one's "not built yet" clock comes off when it works. Notifications opens and
 * saves your choices, but keeps its clock until push and email really send (Javonie, Dec 28).
 */
export const PAGES = {
  account: { href: "/settings/account", title: "Account and sign-in" },
  notifications: { href: "/settings/notifications", title: "Notifications", pending: true },
  blocked: { href: "/settings/blocked", title: "Blocked accounts" },
  help: { href: "/settings/help", title: "Help center" },
  terms: { href: "/settings/terms", title: "Terms and privacy policy" },
} as const;
/** The pages that need no account. */
const PUBLIC: string[] = [PAGES.help.href, PAGES.terms.href];
const anyPending = Object.values(PAGES).some((pg) => "pending" in pg && pg.pending);

const subscribeLook = (onChange: () => void) => {
  window.addEventListener(LOOK_EVENT, onChange);
  return () => window.removeEventListener(LOOK_EVENT, onChange);
};
const APPEARANCE: { value: SchemePref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/**
 * Settings (settings pack 01 and 03). Desktop: the list on the left and the chosen page on the right, Account and
 * sign-in first. Phone: /settings is the list, and each setting is its own page with Back.
 */
export default function SettingsFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { viewer, requireAuth } = useAuth();
  const root = path === "/settings";

  // Help center and Terms open signed out too (Javonie, Dec 28): someone who can't sign in can still get help.
  if (!viewer && PUBLIC.includes(path)) {
    return (
      <main className={`${shell.screen} ${s.frame}`} data-wide data-alone>
        <div className={s.pane}>{children}</div>
      </main>
    );
  }
  if (!viewer) {
    return (
      <main className={`${shell.screen} ${p.gate}`} data-wide data-gate>
        <h1 className={p.gateTitle}>Sign in to change your settings</h1>
        <button className={p.gateButton} onClick={() => requireAuth(null, "Sign in to change your settings.")}>
          Sign in / Create account
        </button>
      </main>
    );
  }

  return (
    <main className={`${shell.screen} ${s.frame}`} data-wide data-root={root || undefined}>
      <div className={s.menu}>
        <SettingsMenu path={root ? PAGES.account.href : path} />
      </div>
      <div className={s.pane}>{children}</div>
    </main>
  );
}

function SettingsMenu({ path }: { path: string }) {
  const router = useRouter();
  const toast = useToast();
  const { viewer, setViewer } = useAuth();
  const [reviewer, setReviewer] = useState(false);
  const feedback = useFeedback();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const remix = viewer?.allow_remix !== false;
  // Appearance (Javonie Dec 28: kept): System follows the device, the default; Light or Dark stay put.
  const scheme = useSyncExternalStore(subscribeLook, schemePref, () => "system" as SchemePref);

  // Admins only: the reports inbox (it checks again on the server and in the database).
  useEffect(() => {
    let live = true;
    createClient()
      .rpc("am_moderator")
      .then(({ data }) => live && setReviewer(data === true));
    return () => {
      live = false;
    };
  }, [viewer?.id]);

  async function toggleRemix() {
    if (!viewer || saving) return;
    setSaving(true);
    const id = viewer.id;
    const next = !remix;
    const setIfSame = (value: boolean) => setViewer((v) => (v && v.id === id ? { ...v, allow_remix: value } : v));
    setIfSame(next);
    const { error } = await createClient().from("profiles").update({ allow_remix: next }).eq("id", id);
    setSaving(false);
    if (error) {
      setIfSame(!next);
      toast("Couldn't save. Try again.");
    }
  }

  async function logOut() {
    if (busy) return;
    setBusy(true);
    const sb = createClient();
    // This device and site only (Javonie, Dec 29): previews share accounts with the live site, and a Log out
    // everywhere signed out the open www.tundra-app.com tabs too.
    const { error } = await sb.auth.signOut({ scope: "local" });
    // A failed sign-out request still ends the session on this device, so only a session that's still here failed.
    const still = error ? (await sb.auth.getSession()).data.session : null;
    setBusy(false);
    if (still) return toast("Couldn't log out. Try again.");
    toast("Logged out");
    router.push("/");
    router.refresh();
  }

  const row = (key: keyof typeof PAGES, icon: Parameters<typeof LinkRow>[0]["icon"]) => {
    const pg = PAGES[key];
    const pending = "pending" in pg && pg.pending;
    return <LinkRow href={pg.href} icon={icon} label={pg.title} pending={pending} current={path.startsWith(pg.href)} />;
  };

  return (
    <>
      <PageTop title="Settings" menu />
      <div className={s.scroll}>
        <div className={s.section}>Account</div>
        <div className={s.group}>
          {row("account", "person")}
          {row("notifications", "bell")}
        </div>
        <div className={s.section}>Privacy</div>
        <div className={s.group}>
          <SwitchRow icon="remix" label="Allow others to remix your Stacks" on={remix} onToggle={toggleRemix} />
          {row("blocked", "blocked")}
        </div>
        <div className={s.section} id="appearance">
          Appearance
        </div>
        <Segmented label="appearance" options={APPEARANCE} value={scheme} onChange={setScheme} />
        <div className={s.section}>Support</div>
        <div className={s.group}>
          {row("help", "help")}
          {/* Give feedback (feedback pack, Dec 29): the same form as the Feedback buttons; signed in only. */}
          {feedback.can && <LinkRow icon="feedback" label="Give feedback" onClick={feedback.open} />}
          {row("terms", "doc")}
        </div>
        {reviewer && (
          <>
            <div className={s.section}>Admin</div>
            <div className={s.group}>
              <LinkRow href="/admin/reports" icon="flag" label="Reports inbox" />
              <LinkRow href="/admin/feedback" icon="feedback" label="Feedback inbox" />
            </div>
          </>
        )}
        <button type="button" className={s.logOut} onClick={logOut} disabled={busy}>
          <SettingsIcon name="logout" />
          Log out
        </button>
        {feedback.sheet}
        {anyPending && (
          <div className={s.key}>
            <Pending />
            Not built yet
          </div>
        )}
      </div>
    </>
  );
}
