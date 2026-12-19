import "server-only";
import { createHash, createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { NextRequest, NextResponse } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

// Google sign-in asks for the Tundra password too (Javonie, Dec 19), so someone using a device that's signed in to
// Google can't get into the account with Google alone.
//
// The callback finishes Google's sign-in on the server but gives the browser no session. It keeps what the next step
// needs in a sealed (AES-GCM), httpOnly cookie that only the /auth/google routes receive, for 10 minutes:
//   password  the account has a password: the person must type it (the Google session is ended at once)
//   new       it has none yet (made with Google): the person chooses one, which needs the Google session, so its
//             tokens are kept in the sealed cookie until then
// The key is derived from SIGN_IN_RESOLVER_TOKEN, a server-only secret that's already set, so nothing new to set up.

export type GoogleStep = { mode: "password" | "new"; uid: string; email: string; exp: number; access?: string; refresh?: string };

export const STEP_COOKIE = "tundra-google-step";
const PATH = "/auth/google";
const MAX_AGE_S = 600;

function key(): Buffer | null {
  const secret = process.env.SIGN_IN_RESOLVER_TOKEN;
  if (!secret) return null;
  return Buffer.from(hkdfSync("sha256", secret, createHash("sha256").update("tundra").digest(), "tundra-google-step", 32));
}

export function sealStep(step: Omit<GoogleStep, "exp">): string | null {
  const k = key();
  if (!k) return null;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(JSON.stringify({ ...step, exp: Date.now() + MAX_AGE_S * 1000 }), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

/** The step in the request's cookie, or null if there's none, it was tampered with, or it has expired. */
export function readStep(req: NextRequest): GoogleStep | null {
  const raw = req.cookies.get(STEP_COOKIE)?.value;
  const k = key();
  if (!raw || !k) return null;
  try {
    const buf = Buffer.from(raw, "base64url");
    const d = createDecipheriv("aes-256-gcm", k, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    const step = JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8")) as GoogleStep;
    return step.exp > Date.now() && (step.mode === "password" || step.mode === "new") ? step : null;
  } catch {
    return null;
  }
}

export function setStepCookie(res: NextResponse, value: string, secure: boolean) {
  res.cookies.set(STEP_COOKIE, value, { httpOnly: true, secure, sameSite: "lax", path: PATH, maxAge: MAX_AGE_S });
}

export function clearStepCookie(res: NextResponse) {
  res.cookies.set(STEP_COOKIE, "", { httpOnly: true, sameSite: "lax", path: PATH, maxAge: 0 });
}

/** A Supabase client acting as the user with this access token (nothing kept between requests). */
export const userClient = (access: string) =>
  createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${access}` } },
  });

/**
 * Whether the account has a password. Anything but a clear "no" counts as yes (fails closed): before the
 * viewer_has_password migration is applied, every account is asked for a password.
 */
export async function hasPassword(access: string): Promise<boolean> {
  const { data, error } = await userClient(access).rpc("viewer_has_password");
  return error ? true : data !== false;
}

/** Ends a session on the auth server (best effort): its refresh token stops working. */
export async function endSession(access: string) {
  await fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${access}` } }).catch(() => {});
}
