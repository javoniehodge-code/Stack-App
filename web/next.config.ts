import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// The Terms and Privacy pages never go live with a gap in them: while a fact in src/lib/legal.ts is still null, a
// production build stops here (Vercel sets VERCEL_ENV for each build). Previews show the gap, marked.
if (process.env.VERCEL_ENV === "production" && /^\s+\w+: null as string \| null,/m.test(readFileSync(join(process.cwd(), "src/lib/legal.ts"), "utf8"))) {
  throw new Error("Terms and Privacy still have a gap: fill it in src/lib/legal.ts before going live.");
}

const nextConfig: NextConfig = {
  // A page you just left is kept for 30 seconds, so switching back to a tab is instant (Dec 22). The tabs the bar
  // loads in the background (prefetch, "static" here) are kept as long, then read again, so they're never older than
  // that. Your own changes still show right away: lib/freshness.ts drops the kept pages after any write.
  experimental: { staleTimes: { dynamic: 30, static: 30 } },
  // Buckets were renamed Lists (Dec 19): links shared before then keep working.
  async redirects() {
    return [{ source: "/:handle/buckets/:slug", destination: "/:handle/lists/:slug", permanent: true }];
  },
};

export default nextConfig;
