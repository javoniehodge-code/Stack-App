// The erase job (supabase/functions/erase-accounts/erase.ts) against a disposable test database, with Keep my account
// pressed at the worst moments (Javonie's review, Dec 28). Storage is a stand-in that records what it was asked; the
// database and Supabase Auth are real (API_URL is the local gateway, SERVICE_KEY a local service-role key).
//   E-1. An account past its 30 days: photos removed first, then the auth user; profile, Stacks and comments gone.
//   E-2. Keep my account after the job read its list but before it claimed the account: skipped, nothing removed.
//   E-3. Keep my account while the job is removing the photos: Keep is refused, and the erase finishes.
//   E-4. Photos can't be removed: the claim is given back, nothing is deleted, and Keep my account still works.
//   E-5. An account inside its 30 days isn't touched.
//   TEST_DB="host=/tmp port=55432 dbname=stack_test_x user=postgres" API_URL=http://localhost:54321 SERVICE_KEY=<local> \
//     node --experimental-strip-types web/supabase/tests/erase_accounts.test.mts
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { eraseDue } from "../functions/erase-accounts/erase.ts";

const refuse = (why: string) => {
  console.error(`refusing to run: ${why}`);
  process.exit(2);
};
const DB = process.env.TEST_DB || refuse("set TEST_DB");
const API = process.env.API_URL || refuse("set API_URL");
const KEY = process.env.SERVICE_KEY || refuse("set SERVICE_KEY");
if (!/host=\//.test(DB as string) || !/dbname=stack_test_[a-z0-9_]+/.test(DB as string)) refuse("TEST_DB isn't a local stack_test_* database");
if (!["localhost", "127.0.0.1"].includes(new URL(API as string).hostname)) refuse("API_URL isn't local");

// The last row a statement printed (BEGIN/COMMIT lines left out).
const q = (sql: string) =>
  execFileSync("psql", ["-X", "-At", "-v", "ON_ERROR_STOP=1", DB as string, "-c", sql], { encoding: "utf8" })
    .trim()
    .split("\n")
    .filter((l) => !/^(BEGIN|COMMIT|SET|UPDATE \d+|INSERT \d+ \d+)$/.test(l))
    .pop() ?? "";
const { createClient } = createRequire(import.meta.url)("@supabase/supabase-js");
const sb = createClient(API, KEY, { auth: { persistSession: false } });

const made: string[] = [];
async function account(daysAgo: number) {
  // Made through Auth, so deleting it through Auth is the real thing.
  const { data, error } = await sb.auth.admin.createUser({ email: `ea.${randomUUID()}@stack.test`, email_confirm: true });
  if (error) throw new Error(`createUser: ${error.message}`);
  const id: string = data.user.id;
  made.push(id);
  q(`insert into public.profiles (id, handle, name) values ('${id}', 'ea${id.replace(/-/g, "").slice(0, 12)}', 'Erase test') on conflict (id) do nothing`);
  q(`insert into public.stacks (author_id, title, sections, status, visibility, line_count) values ('${id}', 'Erase me', '[]', 'draft', 'private', 0)`);
  q(`begin; select set_config('stack.account_deletion', 'on', true); update public.profiles set deleting_at = now() - interval '${daysAgo} days' where id = '${id}'; commit`);
  return id;
}
const keep = (id: string) =>
  q(`begin; set local "request.jwt.claims" = '{"sub":"${id}","role":"authenticated"}'; set local "request.jwt.claim.sub" = '${id}'; set local role authenticated; select public.cancel_account_deletion(); commit`);
const left = (id: string) => q(`select (select count(*) from public.profiles where id = '${id}') || ',' || (select count(*) from public.stacks where author_id = '${id}') || ',' || (select count(*) from auth.users where id = '${id}')`);
const deleting = (id: string) => q(`select (deleting_at is not null)::text || ',' || (erasing_at is not null)::text from public.profiles where id = '${id}'`);

// A job run limited to the given accounts (other test data in the database is left alone), with hooks.
type Hooks = { afterList?: () => void; duringList?: (id: string) => void; failRemove?: boolean };
function run(only: string[], hooks: Hooks = {}) {
  const calls: string[] = [];
  const admin = {
    rpc: async (fn: string, args?: Record<string, unknown>) => {
      const r = await sb.rpc(fn, args);
      if (fn === "accounts_due_for_erase") {
        r.data = (r.data ?? []).filter((a: { id: string }) => only.includes(a.id));
        hooks.afterList?.();
      }
      return r;
    },
    storage: {
      from: (bucket: string) => ({
        list: async (folder: string) => {
          calls.push(`list ${bucket}/${folder}`);
          hooks.duringList?.(folder);
          return { data: [{ name: "a.jpg" }], error: null };
        },
        remove: async (paths: string[]) => {
          calls.push(`remove ${paths.join(",")}`);
          return { error: hooks.failRemove ? { message: "storage down" } : null };
        },
      }),
    },
    auth: sb.auth,
  };
  return eraseDue(admin as never).then((r) => ({ ...r, calls }));
}

const results: boolean[] = [];
const ok = (name: string, pass: boolean, detail: unknown) => {
  results.push(pass);
  console.log(`${pass ? "PASS" : "FAIL"}  ${name} — ${JSON.stringify(detail)}`);
};

try {
  {
    const a = await account(31);
    const r = await run([a]);
    ok("E-1. Past 30 days: photos first, then the auth user; profile, Stacks and the user gone", r.erased.join() === a && r.calls.join("|") === `list avatars/${a}|remove ${a}/a.jpg` && left(a) === "0,0,0", { r, left: left(a) });
  }
  {
    const a = await account(31);
    let kept = "";
    const r = await run([a], { afterList: () => (kept = keep(a)) });
    ok("E-2. Keep my account after the job read its list: skipped, nothing removed, account kept", kept === "t" && r.skipped.join() === a && r.calls.length === 0 && left(a) === "1,1,1" && deleting(a) === "false,false", { kept, r, state: deleting(a) });
  }
  {
    const a = await account(31);
    let kept = "";
    const r = await run([a], { duringList: () => (kept = keep(a)) });
    ok("E-3. Keep my account while the job is removing photos: refused, and the erase finishes", kept === "f" && r.erased.join() === a && left(a) === "0,0,0", { kept, r, left: left(a) });
  }
  {
    const a = await account(31);
    const r = await run([a], { failRemove: true });
    const claimed = deleting(a);
    const kept = keep(a);
    ok("E-4. Photos can't be removed: the claim is given back, nothing deleted, and Keep my account works", r.failed.join() === a && claimed === "true,false" && left(a) === "1,1,1" && kept === "t", { r, claimed, kept });
  }
  {
    const a = await account(10);
    const r = await run([a]);
    ok("E-5. Inside its 30 days: not touched", r.erased.length === 0 && r.skipped.length === 0 && left(a) === "1,1,1" && deleting(a) === "true,false", { r });
  }
} finally {
  for (const id of made) q(`delete from auth.users where id = '${id}'`);
}
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
