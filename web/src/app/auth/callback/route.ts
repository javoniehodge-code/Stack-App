import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { endSession, hasPassword, sealStep, setStepCookie } from "@/lib/googleStep";
import { returnUrl } from "@/lib/pendingSignIn";
import { createClient } from "@/lib/supabase/server";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";

// Where Supabase Auth sends the browser back after Continue with Google (or Connect Google). It finishes the sign-in (the code is
// exchanged for a session cookie), then returns to the page the visitor came from with ?signin=<result>, so the
// app can finish or reopen the sign-in there:
//   google     Google said yes, and the sign-in waits for the Tundra password (lib/googleStep.ts): no session yet
//   cancelled  the visitor backed out on Google's screen
//   existing   Google's address shares a Gmail inbox with an existing account (the database refuses a second
//              account for one inbox), so the visitor is pointed to email sign-in
//   failed     anything else
// With ?mode=link (Connect Google in Settings, already signed in) it reports ?google=<result> instead:
//   connected, cancelled, taken (that Google account already belongs to another Stack account), failed.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  // Only ever back to Tundra itself: the final, parsed address must be on this origin.
  const dest = returnUrl(searchParams.get("next"), origin);
  const link = searchParams.get("mode") === "link";
  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const description = `${searchParams.get("error_code") ?? ""} ${searchParams.get("error_description") ?? ""}`;
  let ok = false;
  let step: string | null = null;
  // Session cookies to write; only Connect Google writes any, and only for the account that was already signed in.
  let linkCookies: { name: string; value: string; options: CookieOptions }[] = [];
  if (code && link) {
    // Connect Google. ?mode=link is only a claim (anyone can start an OAuth sign-in with it), so it counts only
    // with a verified session already in the browser, and the code must come back for that same account. Otherwise
    // nothing is written and it's reported as failed: a signed-out visitor can't use it to skip the password step.
    const viewer = (await (await createClient()).auth.getUser()).data.user;
    if (viewer) {
      const pending: typeof linkCookies = [];
      const sb = createServerClient(SUPABASE_URL, SUPABASE_KEY, { cookies: { getAll: () => request.cookies.getAll(), setAll: (c) => void pending.push(...c) } });
      const { data, error: exchangeError } = await sb.auth.exchangeCodeForSession(code);
      if (!exchangeError && data.session?.user.id === viewer.id) {
        ok = true;
        linkCookies = pending;
      } else if (data.session) await endSession(data.session.access_token);
    }
  } else if (code) {
    // Sign in: the code is exchanged, but the session is never written to the browser's cookies (setAll does
    // nothing). It goes, sealed, into the password step instead.
    const sb = createServerClient(SUPABASE_URL, SUPABASE_KEY, { cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } });
    const { data, error: exchangeError } = await sb.auth.exchangeCodeForSession(code);
    const session = data.session;
    if (!exchangeError && session?.user.email) {
      const has = await hasPassword(session.access_token);
      step = has
        ? sealStep({ mode: "password", uid: session.user.id, email: session.user.email })
        : sealStep({ mode: "new", uid: session.user.id, email: session.user.email, access: session.access_token, refresh: session.refresh_token });
      // With a password to check, the Google session isn't needed: end it now.
      if (has || !step) await endSession(session.access_token);
      ok = !!step;
    }
  }
  const cancelled = !code && error === "access_denied";
  if (link) {
    dest.searchParams.set("google", ok ? "connected" : cancelled ? "cancelled" : /identity_already_exists|already linked/i.test(description) ? "taken" : "failed");
  } else {
    dest.searchParams.set("signin", ok ? "google" : cancelled ? "cancelled" : /database error saving new user/i.test(description) ? "existing" : "failed");
  }
  const res = NextResponse.redirect(dest);
  for (const c of linkCookies) res.cookies.set(c.name, c.value, c.options);
  if (step) setStepCookie(res, step, dest.protocol === "https:");
  // The one-time PKCE verifier is used up (or useless) now, unless the exchange's own cookies just cleared it.
  for (const c of request.cookies.getAll()) if (c.name.endsWith("-code-verifier") && !linkCookies.some((l) => l.name === c.name)) res.cookies.delete(c.name);
  return res;
}
