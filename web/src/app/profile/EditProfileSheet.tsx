"use client";

import { useRouter } from "@/lib/router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import Avatar from "@/components/Avatar";
import sheet from "@/components/Sheet.module.css";
import { NAME_MAX, handleProblem, normalizeHandle } from "@/lib/handles";
import { fetchProfile } from "@/lib/queries";
import { createClient } from "@/lib/supabase/client";
import { useBackClose } from "@/lib/useBackClose";
import type { Profile } from "@/lib/types";
import { discardPhoto, keepUnsettled, setPhoto, settlePhotoSaves, uploadPhoto } from "@/lib/photo";
import { SettingsIcon } from "../settings/parts";
import { PhotoMenu } from "./PhotoPicker";
import e from "./EditProfile.module.css";

/**
 * Edits the photo, name, username, bio, profession and location, and whether your counts show (with Log out). Links have their own sheet,
 * EditLinksSheet. Profession and Location (profile details pack § 3) show once the profile_details migration is in
 * (the profile then has the columns, null when empty). Location is typed by hand for now; a city search comes later.
 */
export default function EditProfileSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { viewer, setViewer } = useAuth();
  const [name, setName] = useState(viewer?.name ?? "");
  const [handle, setHandle] = useState(viewer?.handle ?? "");
  const [bio, setBio] = useState(viewer?.bio ?? "");
  const [profession, setProfession] = useState(viewer?.profession ?? "");
  const [location, setLocation] = useState(viewer?.location_name ?? "");
  // "Show stack and follower counts" (moved here from the ⋯ menu, settings pack Dec 28): off hides all three counts
  // from everyone. Saved with the rest on Save.
  const [counts, setCounts] = useState(!!viewer?.show_follow_counts);
  const locationRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The photo draft (9c): undefined keeps the saved one, null removes it, a crop replaces it. Only Save changes anything.
  const [crop, setCrop] = useState<{ jpeg: Blob; url: string } | null | undefined>(undefined);
  const [menu, setMenu] = useState(false);
  const toast = useToast();
  // Pack 12: the bio row grows with its text, like the other underlined rows, instead of a fixed three lines.
  const bioRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = bioRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight + 1}px`; // + the 1px underline (border-box)
  }, [bio]);
  useEffect(() => () => (crop ? URL.revokeObjectURL(crop.url) : undefined), [crop]);
  // Back closes the sheet and stays on the page under it (Profile › Connect, Settings).
  const close = useBackClose("editSheet", onClose);
  if (!viewer) return null;
  const shown = crop ? true : crop === null ? false : !!viewer.photo;
  // Before the profile_details migration the profile has no such columns: the two fields stay hidden.
  const hasDetails = viewer.profession !== undefined || viewer.location_name !== undefined;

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
    if (counts !== !!viewer!.show_follow_counts) changes.show_follow_counts = counts;
    if (hasDetails) Object.assign(changes, { profession: profession.trim() || null, location_name: location.trim() || null });
    setBusy(true);
    setError(null);
    const sb = createClient();
    const me = viewer!.id;
    // Earlier saves whose outcome isn't known: settled first, so this one replaces the photo that's really live (and
    // removals Storage hasn't confirmed are tried again).
    if (crop !== undefined) await settlePhotoSaves(sb, me);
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
      await discardPhoto(sb, added);
      return failed(error.code === "23505" ? "That handle is taken." : error.code === "23514" ? "That username isn’t available. Try another." : error.message);
    }
    if (crop !== undefined) {
      const request = crypto.randomUUID();
      const r = await setPhoto(sb, request, added);
      if (r.kind === "refused") {
        await discardPhoto(sb, added);
        return failed("Couldn’t save your photo. Try again.");
      }
      if (r.kind === "unknown") {
        // It may have gone through: the upload stays until the database settles it (next save, reload or sign-in).
        keepUnsettled({ user: me, request, path: added });
        return failed("Couldn’t save your photo. Check your connection and try again.");
      }
      // Closed before it arrived (an earlier settle): it never went live, so its upload goes.
      if (!r.applied) {
        await discardPhoto(sb, added);
        return failed("Couldn’t save your photo. Try again.");
      }
      // Only the photo this save actually replaced.
      if (r.replaced !== added) await discardPhoto(sb, r.replaced);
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
    // This device and site only, like Settings › Log out (Javonie, Dec 29).
    await createClient().auth.signOut({ scope: "local" });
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
              <Avatar className={e.avatar} name={name || handle} photo={crop === null ? null : viewer.photo} full />
            )}
            <span className={e.camera} aria-hidden>
              <span className={e.plShow}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                  <circle cx="12" cy="13" r="3.5" />
                </svg>
              </span>
            </span>
          </button>
          <button type="button" className={e.photoAction} onClick={() => setMenu(true)} aria-hidden tabIndex={-1}>
            {shown ? "Change photo" : "Add photo"}
          </button>
        </div>
        <label className={e.label} htmlFor="ep-name">
          Name
        </label>
        <input id="ep-name" className={e.input} value={name} maxLength={NAME_MAX} placeholder="Your name" onChange={(ev) => setName(ev.target.value)} />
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
        <textarea ref={bioRef} id="ep-bio" className={`${e.input} ${e.bio}`} rows={3} value={bio} maxLength={160} onChange={(ev) => setBio(ev.target.value)} placeholder="A line about what you collect" />
        {hasDetails && (
          <>
            <div className={e.bioLabelRow}>
              <label className={e.label} htmlFor="ep-profession">
                Profession
              </label>
              <span className={e.bioCount} data-near={profession.length >= 36 || undefined}>
                {profession.length} / 40
              </span>
            </div>
            <div className={`${e.input} ${e.handleField} ${e.iconField}`}>
              <span className={e.fieldEmoji} aria-hidden>
                💼
              </span>
              <input id="ep-profession" value={profession} maxLength={40} autoCapitalize="sentences" placeholder="What you do, e.g. Chef" onChange={(ev) => setProfession(ev.target.value)} />
            </div>
            <label className={e.label} htmlFor="ep-location">
              Location
            </label>
            <div className={`${e.input} ${e.handleField} ${e.iconField}`}>
              <span className={e.fieldEmoji} aria-hidden>
                📍
              </span>
              <input ref={locationRef} id="ep-location" value={location} maxLength={60} autoCapitalize="words" autoComplete="address-level2" placeholder="Your city" onChange={(ev) => setLocation(ev.target.value)} />
              {location && (
                <button
                  type="button"
                  className={e.clear}
                  aria-label="Clear location"
                  onClick={() => {
                    setLocation("");
                    locationRef.current?.focus();
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                    <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              )}
            </div>
          </>
        )}
        <button type="button" role="switch" aria-checked={counts} className={e.switchRow} onClick={() => setCounts(!counts)}>
          <span className={e.switchText}>
            <span className={e.switchLabel}>Show stack and follower counts</span>
            <span className={e.switchSub}>Off hides them from everyone</span>
          </span>
          <span className={e.switch} data-on={counts} aria-hidden>
            <span className={e.knob} />
          </span>
        </button>
        {error && (
          <div className={e.error} role="alert">
            {error}
          </div>
        )}
        {/* The same pink Log out as Settings (Javonie, Dec 29). */}
        <button type="button" className={e.signOut} onClick={signOut}>
          <SettingsIcon name="logout" />
          Log out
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
