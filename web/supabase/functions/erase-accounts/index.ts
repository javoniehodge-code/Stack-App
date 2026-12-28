// erase-accounts: run once a day by pg_cron (20270117000001_account_erase_schedule.sql). It answers only a request
// whose x-erase-secret header holds the Vault secret 'erase_accounts_secret' (checked by erase_secret_ok), then erases
// the accounts whose 30 days are up (erase.ts).
import { createClient } from "npm:@supabase/supabase-js@2";
import { eraseDue } from "./erase.ts";

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const { data: ok, error } = await admin.rpc("erase_secret_ok", { p_secret: req.headers.get("x-erase-secret") ?? "" });
    if (error) throw error;
    if (ok !== true) return new Response("forbidden", { status: 403 });
    const result = await eraseDue(admin);
    console.log(JSON.stringify({ erased: result.erased.length, kept: result.skipped.length, failed: result.failed }));
    return Response.json({ erased: result.erased.length, failed: result.failed.length });
  } catch (e) {
    console.error(String(e));
    return new Response("error", { status: 500 });
  }
});
