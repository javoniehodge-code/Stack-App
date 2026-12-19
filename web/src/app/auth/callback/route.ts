import { createServerClient } from "@supabase/ssr";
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
  if (code && link) {
    // Connect Google: already signed in, so the session cookie is simply updated.
    const sb = await createClient();
    ok = !(await sb.auth.exchangeCodeForSession(code)).error;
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
  if (step) setStepCookie(res, step, dest.protocol === "https:");
  // The one-time PKCE verifier is used up (or useless) unless Connect Google just used it through the cookie store.
  if (!ok || !link) for (const c of request.cookies.getAll()) if (c.name.endsWith("-code-verifier")) res.cookies.delete(c.name);
  return res;
}
