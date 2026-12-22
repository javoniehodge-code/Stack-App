import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { trackingFetch } from "../freshness";
import { SUPABASE_KEY, SUPABASE_URL } from "./env";

let client: SupabaseClient | undefined;

export function createClient() {
  // Writes are noted so the pages the app keeps for a moment show your own changes (lib/freshness.ts).
  client ??= createBrowserClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: trackingFetch } });
  return client;
}
