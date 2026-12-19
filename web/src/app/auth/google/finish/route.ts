import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { clearStepCookie, endSession, hasPassword, readStep, sealStep, setStepCookie } from "@/lib/googleStep";
import { authClient, reply } from "@/lib/signInEmail";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

const MIN = 8;
const MAX = 72;

/**
 * Finishes a Google sign-in with the Tundra password (lib/googleStep.ts). `password` mode: signs in with the account's
 * address and the typed password; it must be the same account Google named. `new` mode: sets the chosen password on
 * the Google session, after checking again that the account still has none. Answers with the session's tokens, for
 * the browser's sign-in attempt to adopt, as the email sign-in does.
 */
export async function POST(req: NextRequest) {
  const step = readStep(req);
  if (!step) return reply({ error: "expired" }, 410);
  const body = (await req.json().catch(() => null)) as { password?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password : "";
  if (!password || password.length > MAX) return reply({ error: "invalid_credentials" }, 400);

  if (step.mode === "password") {
    const { data, error } = await authClient().auth.signInWithPassword({ email: step.email, password });
    if (error || !data.session) {
      if (error?.status === 429) return reply({ error: "rate_limited" }, 429);
      const serverSide = error?.name === "AuthRetryableFetchError" || (error?.status ?? 0) >= 500;
      return serverSide ? reply({ error: "unavailable" }, 503) : reply({ error: "invalid_credentials" }, 400);
    }
    if (data.session.user.id !== step.uid) {
      await endSession(data.session.access_token);
      return reply({ error: "invalid_credentials" }, 400);
    }
    const res = reply({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
    clearStepCookie(res);
    return res;
  }

  // new: choose a password for an account made with Google.
  if (password.length < MIN) return reply({ error: "too_short" }, 400);
  if (!step.access || !step.refresh) return reply({ error: "expired" }, 410);
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: s, error: sessionError } = await sb.auth.setSession({ access_token: step.access, refresh_token: step.refresh });
  if (sessionError || !s.session || s.session.user.id !== step.uid) {
    const res = reply({ error: "expired" }, 410);
    clearStepCookie(res);
    return res;
  }
  // Someone may have set a password meanwhile (say, on another device): then it has to be typed, not replaced.
  if (await hasPassword(s.session.access_token)) {
    await endSession(s.session.access_token);
    const res = reply({ error: "has_password" }, 409);
    const next = sealStep({ mode: "password", uid: step.uid, email: step.email });
    if (next) setStepCookie(res, next, req.nextUrl.protocol === "https:");
    else clearStepCookie(res);
    return res;
  }
  const { error } = await sb.auth.updateUser({ password });
  if (error) {
    if (error.code === "weak_password") return reply({ error: "weak_password" }, 400);
    return reply({ error: "unavailable" }, 503);
  }
  const { data: now } = await sb.auth.getSession();
  const session = now.session ?? s.session;
  const res = reply({ access_token: session.access_token, refresh_token: session.refresh_token });
  clearStepCookie(res);
  return res;
}
