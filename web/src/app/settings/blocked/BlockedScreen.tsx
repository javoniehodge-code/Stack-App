"use client";

import { useRouter } from "@/lib/router";
import { useEffect, useState } from "react";
import { useAuth, useToast } from "@/components/AppProviders";
import { type BlockedAccount, fetchMyBlocks, unblockUser } from "@/lib/blocks";
import { createClient } from "@/lib/supabase/client";
import PageTop from "../PageTop";
import s from "../Pages.module.css";
import Avatar from "@/components/Avatar";

export default function BlockedScreen() {
  const router = useRouter();
  const toast = useToast();
  const { viewer } = useAuth();
  const [people, setPeople] = useState<BlockedAccount[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!viewer) return;
    fetchMyBlocks(createClient()).then(setPeople);
  }, [viewer]);

  async function unblock(person: BlockedAccount) {
    setBusy(person.id);
    const err = await unblockUser(createClient(), person.id);
    setBusy(null);
    if (err) return toast(err);
    setPeople((list) => (list ?? []).filter((x) => x.id !== person.id));
    toast(`@${person.handle} unblocked`);
    router.refresh();
  }

  return (
    <>
      <PageTop title="Blocked accounts" />
      <div className={s.scroll}>
        <div className={s.group}>
          {people === null && <div className={s.empty}>Loading…</div>}
          {people?.length === 0 && <div className={s.empty}>You haven&apos;t blocked anyone.</div>}
          {people?.map((person) => (
            <div key={person.id} className={s.row}>
              <Avatar className={s.avatar} name={person.name} photo={person.photo} />
              <span className={s.rowText}>
                <span className={s.rowLabel}>{person.name}</span>
                <span className={s.rowSub}>@{person.handle}</span>
              </span>
              <button type="button" className={s.pill} disabled={busy === person.id} onClick={() => unblock(person)}>
                Unblock
              </button>
            </div>
          ))}
        </div>
        <p className={s.note}>They can&apos;t see your Stacks or find your profile, and you won&apos;t see theirs.</p>
      </div>
    </>
  );
}
