// The erase step of Delete account (settings pack, Dec 28; database side in 20270117000000_account_deletion.sql).
// Kept free of imports so it runs the same in the Edge Function and in a local test.

type Admin = {
  rpc: (fn: "accounts_due_for_erase") => PromiseLike<{ data: { id: string; photo: string | null }[] | null; error: unknown }>;
  storage: {
    from: (bucket: string) => {
      list: (folder: string, opts?: { limit?: number }) => PromiseLike<{ data: { name: string }[] | null; error: unknown }>;
      remove: (paths: string[]) => PromiseLike<{ error: unknown }>;
    };
  };
  auth: { admin: { deleteUser: (id: string) => PromiseLike<{ error: unknown }> } };
};

/**
 * Erases every account whose 30 days are up: first its profile photos in Storage (the avatars bucket keeps each
 * person's files in a folder named by their id), then the auth user, which removes everything else through the
 * database's cascades. An account whose files can't be removed is left for the next run, so nothing is half erased.
 */
export async function eraseDue(admin: Admin): Promise<{ erased: string[]; failed: string[] }> {
  const { data, error } = await admin.rpc("accounts_due_for_erase");
  if (error) throw new Error(`accounts_due_for_erase: ${JSON.stringify(error)}`);
  const erased: string[] = [];
  const failed: string[] = [];
  for (const { id } of data ?? []) {
    const avatars = admin.storage.from("avatars");
    const listed = await avatars.list(id, { limit: 1000 });
    if (listed.error) {
      failed.push(id);
      continue;
    }
    const files = (listed.data ?? []).map((f) => `${id}/${f.name}`);
    if (files.length) {
      const removed = await avatars.remove(files);
      if (removed.error) {
        failed.push(id);
        continue;
      }
    }
    const gone = await admin.auth.admin.deleteUser(id);
    (gone.error ? failed : erased).push(id);
  }
  return { erased, failed };
}
