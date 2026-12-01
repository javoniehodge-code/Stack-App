"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AppProviders";
import sheet from "@/components/Sheet.module.css";
import { SocialIcon } from "@/components/SocialLinks";
import { handleProblem, normalizeHandle } from "@/lib/handles";
import { fetchProfile } from "@/lib/queries";
import { LINK_KINDS, linkLabel, profileLinkList, SOCIAL_FIELDS, webAddress } from "@/lib/socials";
import { createClient } from "@/lib/supabase/client";
import { useBackClose } from "@/lib/useBackClose";
import type { LinkKind, Profile, ProfileLink, Socials } from "@/lib/types";
import p from "./Profile.module.css";

/** "profile" edits name, username and bio (with Sign out); "links" edits socials and the custom link. */
export default function EditProfileSheet({ mode = "profile", onClose }: { mode?: "profile" | "links"; onClose: () => void }) {
  const router = useRouter();
  const { viewer, setViewer } = useAuth();
  const [name, setName] = useState(viewer?.name ?? "");
  const [handle, setHandle] = useState(viewer?.handle ?? "");
  const [bio, setBio] = useState(viewer?.bio ?? "");
  const [showCounts, setShowCounts] = useState(!!viewer?.show_follow_counts);
  const [socials, setSocials] = useState<Socials>(viewer?.socials ?? {});
  // Other links in the order added, typed without https:// (P3b). The older single custom link comes in as its kind.
  const [links, setLinks] = useState<ProfileLink[]>(() => (viewer ? profileLinkList(viewer).map((l) => ({ ...l, url: l.url.replace(/^https?:\/\//i, "") })) : []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Back closes the sheet and stays on the page under it (Profile › Connect, Settings).
  const close = useBackClose("editSheet", onClose);
  if (!viewer) return null;

  /** Adds a kind's field (once) and puts the cursor in it; a kind already added just gets the cursor. */
  function addLink(kind: LinkKind) {
    if (!links.some((l) => l.kind === kind)) setLinks((ls) => [...ls, { kind, url: "" }]);
    requestAnimationFrame(() => document.getElementById(`link-${kind}`)?.focus());
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const changes: Partial<Profile> = {};
    if (mode === "profile") {
      const h = normalizeHandle(handle);
      const problem = h === viewer!.handle ? null : handleProblem(h);
      if (problem) {
        setError(problem);
        return;
      }
      if (!name.trim()) {
        setError("Add your name.");
        return;
      }
      Object.assign(changes, { name: name.trim(), handle: h, bio: bio.trim() });
      // Only sent when changed, so the rest still saves before the edit_published_stacks migration.
      if (showCounts !== !!viewer!.show_follow_counts) changes.show_follow_counts = showCounts;
    } else {
      // Only send socials when they changed, so the rest still saves before the profile_featured migration.
      if (JSON.stringify(socials) !== JSON.stringify(viewer!.socials)) changes.socials = socials;
      const next: ProfileLink[] = [];
      for (const l of links) {
        if (!l.url.trim()) continue;
        const url = webAddress(l.url);
        if (!url) {
          setError(`Check the ${linkLabel(l.kind)} link: it should be a web address, like yoursite.com.`);
          return;
        }
        next.push({ kind: l.kind, url });
      }
      // Saving moves an older single custom link into the list, so it's cleared at the same time.
      if (JSON.stringify(next) !== JSON.stringify(viewer!.links ?? []) || viewer!.featured_link_url) {
        changes.links = next;
        changes.featured_link_label = null;
        changes.featured_link_url = null;
      }
      if (Object.keys(changes).length === 0) return close();
    }
    setBusy(true);
    setError(null);
    const sb = createClient();
    const { error } = await sb.from("profiles").update(changes).eq("id", viewer!.id);
    const data = error ? null : await fetchProfile(sb, "id", viewer!.id);
    setBusy(false);
    if (error) {
      setError(
        error.code === "23505"
          ? "That handle is taken."
          : error.code === "23514"
            ? mode === "links"
              ? "Those links couldn’t be saved. Check each is a web address."
              : "That username isn’t available. Try another."
            : error.code === "PGRST204"
              ? "Couldn’t save right now. Try again later."
              : error.message,
      );
      return;
    }
    if (data) setViewer(data);
    close(() => router.refresh());
  }

  async function signOut() {
    await createClient().auth.signOut();
    close(() => {
      router.push("/");
      router.refresh();
    });
  }

  return (
    <div className={sheet.scrim} onClick={() => close()}>
      <form className={sheet.sheet} onClick={(e) => e.stopPropagation()} onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="edit-title">
        <div className={sheet.grabber} />
        <div id="edit-title" className={sheet.title} style={{ marginBottom: 18 }}>
          {mode === "profile" ? "Edit profile" : "Edit links"}
        </div>
        {mode === "profile" ? (
          <>
            <label className={sheet.label} htmlFor="ep-name">
              Name
            </label>
            <input id="ep-name" className={sheet.input} value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
            <label className={sheet.label} htmlFor="ep-handle">
              Username
            </label>
            <div className={p.handleField}>
              <span aria-hidden>@</span>
              <input id="ep-handle" value={handle} maxLength={31} autoCapitalize="none" autoCorrect="off" onChange={(e) => setHandle(e.target.value.replace(/^@/, ""))} />
            </div>
            <div className={p.bioLabelRow}>
              <label className={sheet.label} htmlFor="ep-bio">
                Bio
              </label>
              <span className={p.bioCount} style={{ color: bio.length >= 150 ? "oklch(54% 0.16 45)" : undefined }}>
                {bio.length} / 160
              </span>
            </div>
            <textarea id="ep-bio" className={sheet.input} rows={3} value={bio} maxLength={160} onChange={(e) => setBio(e.target.value)} placeholder="A line about what you collect" />
            <button type="button" role="switch" aria-checked={showCounts} className={p.countsToggle} onClick={() => setShowCounts((v) => !v)}>
              <span className={p.countsText}>
                Show followers and following
                <span className={p.countsSub}>Your stack count stays visible either way.</span>
              </span>
              <span className={p.switchTrack} data-on={showCounts || undefined}>
                <span />
              </span>
            </button>
          </>
        ) : (
          <>
            <div className={sheet.label}>Social links</div>
            <div className={p.socialHint}>Only filled-in links show on your profile.</div>
            <div className={p.socialFields}>
              {SOCIAL_FIELDS.map((f) => (
                <label key={f.key} className={p.socialField}>
                  <span className={p.socialIcon}>
                    <SocialIcon name={f.key} />
                  </span>
                  <span className={p.socialBody}>
                    <span className={p.socialName}>{f.label}</span>
                    <input
                      value={socials[f.key] ?? ""}
                      maxLength={200}
                      onChange={(e) => setSocials((s) => ({ ...s, [f.key]: e.target.value }))}
                      placeholder={f.placeholder}
                      type={f.key === "email" ? "email" : "text"}
                      autoCapitalize="none"
                      autoCorrect="off"
                    />
                  </span>
                </label>
              ))}
            </div>
            <div className={sheet.label} style={{ marginTop: 6 }}>
              Links
            </div>
            <div className={p.socialHint} style={{ marginBottom: 10 }}>
              Tap one to add its link. They show on Connect in the order you add them.
            </div>
            <div className={p.typeChips}>
              {LINK_KINDS.map((k) => {
                const added = links.some((l) => l.kind === k.key);
                return (
                  <button key={k.key} type="button" className={`${p.typeChip} ${added ? p.typeChipOn : ""}`} aria-pressed={added} onClick={() => addLink(k.key)}>
                    {added ? "✓ " : "+ "}
                    {k.label}
                  </button>
                );
              })}
            </div>
            {links.length > 0 && (
              <div className={p.socialFields}>
                {links.map((l) => (
                  <div key={l.kind} className={p.socialField}>
                    <span className={p.socialIcon}>
                      <SocialIcon name={l.kind} />
                    </span>
                    <label className={p.socialBody}>
                      <span className={p.socialName}>{linkLabel(l.kind)}</span>
                      <input
                        id={`link-${l.kind}`}
                        value={l.url}
                        maxLength={2040}
                        inputMode="url"
                        autoCapitalize="none"
                        autoCorrect="off"
                        onChange={(e) => setLinks((ls) => ls.map((x) => (x.kind === l.kind ? { ...x, url: e.target.value } : x)))}
                        placeholder="yoursite.com"
                      />
                    </label>
                    <button type="button" className={p.linkRemove} aria-label={`Remove ${linkLabel(l.kind)} link`} onClick={() => setLinks((ls) => ls.filter((x) => x.kind !== l.kind))}>
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {error && <div className={sheet.error}>{error}</div>}
        <button type="submit" className={sheet.primary} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className={sheet.secondary} onClick={() => close()}>
          Cancel
        </button>
        {mode === "profile" && (
          <button type="button" className={p.signOut} onClick={signOut}>
            Sign out
          </button>
        )}
      </form>
    </div>
  );
}
