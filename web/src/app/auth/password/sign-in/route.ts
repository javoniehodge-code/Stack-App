import type { NextRequest } from "next/server";
import { authClient, readRequest, reply, resolveSignInEmail } from "@/lib/signInEmail";

/**
 * Signs in with an email and password for the account the typed address resolves to (Gmail dots and +tags are
 * ignored, as for codes), and returns that session's tokens for the browser's sign-in attempt to adopt. A wrong
 * password, an address with no account and an account that has no password yet all get the same answer.
 */
export async function POST(req: NextRequest) {
  const input = await readRequest(req, "password");
  if (!input || !input.password || input.password.length > 72) return reply({ error: "invalid_credentials" }, 400);
  const target = await resolveSignInEmail(input.email);
  if (!target) return reply({ error: "unavailable" }, 503);
  const { data, error } = await authClient().auth.signInWithPassword({ email: target, password: input.password });
  if (error || !data.session) {
    if (error?.status === 429) return reply({ error: "rate_limited" }, 429);
    const serverSide = error?.name === "AuthRetryableFetchError" || (error?.status ?? 0) >= 500;
    return serverSide ? reply({ error: "unavailable" }, 503) : reply({ error: "invalid_credentials" }, 400);
  }
  return reply({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
}
