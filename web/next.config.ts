import type { NextConfig } from "next";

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
