"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import shell from "@/components/AppShell.module.css";
import { useFeedback } from "@/components/Feedback";
import { useRouter } from "@/lib/router";
import { LOOK_EVENT, schemePref, setScheme, type SchemePref } from "@/lib/look";
import { createClient } from "@/lib/supabase/client";
import p from "../profile/Profile.module.css";
import { LinkRow, Segmented, SettingsIcon, SwitchRow } from "./parts";
import PageTop from "./PageTop";
import s from "./Pages.module.css";

/** The Settings pages (settings pack). */
export const PAGES = {
  account: { href: "/settings/account", title: "Account and sign-in" },
  notifications: { href: "/settings/notifications", title: "Notifications" },
  blocked: { href: "/settings/blocked", title: "Blocked accounts" },
  help: { href: "/settings/help", title: "Help center" },
  feedback: { href: "/settings/feedback", title: "Give feedback" },
  terms: { href: "/settings/terms", title: "Terms and privacy policy" },
} as const;
/** The pages that need no account. */
const PUBLIC: string[] = [PAGES.help.href, PAGES.terms.href];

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
      <Pane path={path}>{children}</Pane>
    </main>
  );
}

const DESKTOP = "(min-width: 900px)";

/**
 * The open setting's panel (settings desktop pack). On desktop only its content scrolls, under a title that stays put:
 * a thin line shows under the title once the content has scrolled, a fade at the bottom while there's more, and the
 * content takes keyboard focus (arrow keys, Page Down) while it can scroll. Each setting opens at its top, since each
 * page brings its own scroll area. On a phone the page scrolls as before and none of this applies.
 */
function Pane({ path, children }: { path: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ scrolled: false, more: false });

  useEffect(() => {
    const pane = ref.current;
    if (!pane) return;
    const wide = window.matchMedia(DESKTOP);
    let body: HTMLElement | null = null;
    const sizes = new ResizeObserver(() => measure());
    function measure() {
      const found = pane!.querySelector<HTMLElement>(`:scope > .${s.scroll}`);
      if (found !== body) {
        sizes.disconnect();
        body = found;
        if (body) {
          sizes.observe(body);
          for (const child of body.children) sizes.observe(child);
        }
      }
      const scrolls = !!body && wide.matches && body.scrollHeight > body.clientHeight + 1;
      if (body) {
        if (scrolls) {
          body.tabIndex = 0;
          body.setAttribute("role", "region");
          body.setAttribute("aria-label", pane!.querySelector("h2")?.innerText || "Setting");
        } else {
          body.removeAttribute("tabindex");
          body.removeAttribute("role");
          body.removeAttribute("aria-label");
        }
      }
      const scrolled = scrolls && body!.scrollTop > 0;
      const more = scrolls && body!.scrollTop + body!.clientHeight < body!.scrollHeight - 1;
      setState((v) => (v.scrolled === scrolled && v.more === more ? v : { scrolled, more }));
    }
    // A page's content changes after it loads (blocked accounts, a Help answer opening, Terms / Privacy).
    const changes = new MutationObserver(() => {
      body = null;
      measure();
    });
    changes.observe(pane, { childList: true, subtree: true });
    pane.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    wide.addEventListener("change", measure);
    measure();
    return () => {
      sizes.disconnect();
      changes.disconnect();
      pane.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
      wide.removeEventListener("change", measure);
    };
  }, [path]);

  return (
    <div ref={ref} className={s.pane} data-scrolled={state.scrolled || undefined} data-more={state.more || undefined}>
      {children}
    </div>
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
    return <LinkRow href={pg.href} icon={icon} label={pg.title} current={path.startsWith(pg.href)} />;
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
          <SwitchRow icon="remix" label="Allow others to remix your Stacks" on={remix} onToggle={toggleRemix} switchOnly />
          {row("blocked", "blocked")}
        </div>
        <div className={s.section} id="appearance">
          Appearance
        </div>
        <Segmented label="appearance" options={APPEARANCE} value={scheme} onChange={setScheme} />
        <div className={s.section}>Support</div>
        <div className={s.group}>
          {row("help", "help")}
          {/* Give feedback (feedback pack, Dec 29): the same form as the Feedback buttons, as its own Settings page
              (Javonie, Dec 29); everywhere else it's still a pop-up. Signed in only. */}
          {feedback.can && row("feedback", "feedback")}
          {row("terms", "doc")}
        </div>
        {reviewer && (
          <>
            <div className={s.section}>Admin</div>
            <div className={s.group}>
              {/* Team inbox pack (Dec 29): Reports and Feedback are one page now. */}
              <LinkRow href="/admin/reports" icon="inbox" label="Team inbox" />
            </div>
          </>
        )}
        <button type="button" className={s.logOut} onClick={logOut} disabled={busy}>
          <SettingsIcon name="logout" />
          Log out
        </button>
      </div>
    </>
  );
}
