"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import Avatar from "@/components/Avatar";
import sheet from "@/components/Sheet.module.css";
import { handleProblem, normalizeHandle } from "@/lib/handles";
import { fetchProfile } from "@/lib/queries";
import { createClient } from "@/lib/supabase/client";
import { useBackClose } from "@/lib/useBackClose";
import type { Profile } from "@/lib/types";
import { photoUnsettled, removePhotoFile, setPhoto, setPhotoUnsettled, uploadPhoto } from "@/lib/photo";
import { PhotoMenu } from "./PhotoPicker";
import e from "./EditProfile.module.css";

/** Edits the photo, name, username and bio (with Sign out). Links have their own sheet, EditLinksSheet. */
export default function EditProfileSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { viewer, setViewer } = useAuth();
  const [name, setName] = useState(viewer?.name ?? "");
  const [handle, setHandle] = useState(viewer?.handle ?? "");
  const [bio, setBio] = useState(viewer?.bio ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The photo draft (9c): undefined keeps the saved one, null removes it, a crop replaces it. Only Save changes anything.
  const [crop, setCrop] = useState<{ jpeg: Blob; url: string } | null | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const toast = useToast();
  useEffect(() => () => (crop ? URL.revokeObjectURL(crop.url) : undefined), [crop]);
  // Back closes the sheet and stays on the page under it (Profile › Connect, Settings).
  const close = useBackClose("editSheet", onClose);
  if (!viewer) return null;
  const shown = crop ? true : crop === null ? false : !!viewer.photo;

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
    const me = viewer!.id;
    // An earlier save whose answer never came: settle it first (asking again applies it or confirms it), then delete
    // what it replaced. This save then replaces it in turn.
    const earlier = crop !== undefined ? photoUnsettled(me) : null;
    if (earlier) {
      const r = await setPhoto(sb, earlier.request, earlier.path);
      if (r.kind === "unknown") return failed("Couldn’t save your photo. Check your connection and try again.");
      setPhotoUnsettled(null);
      if (r.kind === "refused") await removePhotoFile(sb, earlier.path);
      else if (r.replaced !== earlier.path) await removePhotoFile(sb, r.replaced);
    }
    let added: string | null = null;
    if (crop) {
      try {
        added = await uploadPhoto(sb, me, crop.jpeg);
      } catch {
        return failed("Couldn’t upload your photo. Try again.");
      }
    }
    // Name, username and bio first: if they're refused the new file isn't used anywhere, so it goes.
    const { error } = await sb.from("profiles").update(changes).eq("id", me);
    if (error) {
      await removePhotoFile(sb, added);
      return failed(error.code === "23505" ? "That handle is taken." : error.code === "23514" ? "That username isn’t available. Try another." : error.message);
    }
    if (crop !== undefined) {
      const request = crypto.randomUUID();
      const r = await setPhoto(sb, request, added);
      if (r.kind === "refused") {
        await removePhotoFile(sb, added);
        return failed("Couldn’t save your photo. Try again.");
      }
      if (r.kind === "unknown") {
        // It may have gone through: keep the upload, and settle this save before the next one.
        setPhotoUnsettled({ user: me, request, path: added });
        return failed("Couldn’t save your photo. Check your connection and try again.");
      }
      // Only the photo this save actually replaced.
      if (r.replaced !== added) await removePhotoFile(sb, r.replaced);
    }
    const data = await fetchProfile(sb, "id", me);
    setBusy(false);
    if (data) setViewer(data);
    close(() => router.refresh());
  }

  function failed(message: string) {
    setBusy(false);
    setError(message);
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
        <div className={e.photo}>
          <button type="button" className={e.avatarButton} onClick={() => setMenu(true)} aria-label={shown ? "Change profile photo" : "Add profile photo"}>
            {crop ? (
              <span className={e.avatar}>
                {/* eslint-disable-next-line @next/next/no-img-element -- the unsaved crop, from a local object URL */}
                <img src={crop.url} alt="" className={e.avatarImg} />
              </span>
            ) : (
              <Avatar className={e.avatar} name={name || handle} photo={crop === null ? null : viewer.photo} />
            )}
            <span className={e.camera} aria-hidden>
              📷
            </span>
          </button>
          <button type="button" className={e.photoAction} onClick={() => setMenu(true)} aria-hidden tabIndex={-1}>
            {shown ? "Change photo" : "Add photo"}
          </button>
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
        {menu && (
          <PhotoMenu
            hasPhoto={shown}
            onClose={() => setMenu(false)}
            onCrop={(jpeg) => {
              setCrop({ jpeg, url: URL.createObjectURL(jpeg) });
              setMenu(false);
              toast("Looks good · tap Save to update your profile");
            }}
            onRemove={() => {
              setCrop(null);
              setMenu(false);
              toast("Photo removed · tap Save to keep it");
            }}
          />
        )}
      </form>
    </div>
  );
}
