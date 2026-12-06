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
import { initials } from "@/lib/format";
import e from "./EditProfile.module.css";

/** Edits name, username and bio (with Sign out). Links have their own sheet, EditLinksSheet. */
export default function EditProfileSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { viewer, setViewer } = useAuth();
  const [name, setName] = useState(viewer?.name ?? "");
  const [handle, setHandle] = useState(viewer?.handle ?? "");
  const [bio, setBio] = useState(viewer?.bio ?? "");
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
      <form className={`${sheet.sheet} ${e.sheet}`} onClick={(ev) => ev.stopPropagation()} onSubmit={save} role="dialog" aria-modal="true" aria-labelledby="edit-title">
        <div className={e.grabber} />
        <div className={e.top}>
          <button type="button" className={e.cancel} onClick={() => close()}>
            Cancel
          </button>
          <h2 id="edit-title" className={e.title}>
            Edit profile
          </h2>
          <button type="submit" className={e.save} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
        <div className={e.avatar} aria-hidden>
          {initials(name || handle)}
        </div>
        <label className={e.label} htmlFor="ep-name">
          Name
        </label>
        <input id="ep-name" className={e.input} value={name} maxLength={50} placeholder="Your name" onChange={(ev) => setName(ev.target.value)} />
        <label className={e.label} htmlFor="ep-handle">
          Username
        </label>
        <div className={`${e.input} ${e.handleField}`}>
          <span aria-hidden>@</span>
          <input id="ep-handle" value={handle} maxLength={31} autoCapitalize="none" autoCorrect="off" placeholder="username" onChange={(ev) => setHandle(ev.target.value.replace(/^@/, ""))} />
        </div>
        <div className={e.bioLabelRow}>
          <label className={e.label} htmlFor="ep-bio">
            Bio
          </label>
          <span className={e.bioCount} data-near={bio.length >= 150 || undefined}>
            {bio.length} / 160
          </span>
        </div>
        <textarea id="ep-bio" className={`${e.input} ${e.bio}`} rows={3} value={bio} maxLength={160} onChange={(ev) => setBio(ev.target.value)} placeholder="A line about what you collect" />
        {error && (
          <div className={e.error} role="alert">
            {error}
          </div>
        )}
        <button type="button" className={e.signOut} onClick={signOut}>
          Sign out
        </button>
      </form>
    </div>
  );
}
