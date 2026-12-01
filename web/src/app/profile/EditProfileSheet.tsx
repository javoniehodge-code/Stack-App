"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AppProviders";
import sheet from "@/components/Sheet.module.css";
import { handleProblem, normalizeHandle } from "@/lib/handles";
import { fetchProfile } from "@/lib/queries";
import { createClient } from "@/lib/supabase/client";
import { useBackClose } from "@/lib/useBackClose";
import type { Profile } from "@/lib/types";
import p from "./Profile.module.css";

/** Edits name, username and bio (with Sign out). Links have their own sheet, EditLinksSheet. */
export default function EditProfileSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { viewer, setViewer } = useAuth();
  const [name, setName] = useState(viewer?.name ?? "");
  const [handle, setHandle] = useState(viewer?.handle ?? "");
  const [bio, setBio] = useState(viewer?.bio ?? "");
  const [showCounts, setShowCounts] = useState(!!viewer?.show_follow_counts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Back closes the sheet and stays on the page under it (Profile › Connect, Settings).
  const close = useBackClose("editSheet", onClose);
  if (!viewer) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const changes: Partial<Profile> = {};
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
    setBusy(true);
    setError(null);
    const sb = createClient();
    const { error } = await sb.from("profiles").update(changes).eq("id", viewer!.id);
    const data = error ? null : await fetchProfile(sb, "id", viewer!.id);
    setBusy(false);
    if (error) {
      setError(error.code === "23505" ? "That handle is taken." : error.code === "23514" ? "That username isn’t available. Try another." : error.message);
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
          Edit profile
        </div>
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
        {error && <div className={sheet.error}>{error}</div>}
        <button type="submit" className={sheet.primary} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className={sheet.secondary} onClick={() => close()}>
          Cancel
        </button>
        <button type="button" className={p.signOut} onClick={signOut}>
          Sign out
        </button>
      </form>
    </div>
  );
}
