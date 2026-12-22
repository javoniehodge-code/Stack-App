import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A page you just left is kept for 30 seconds, so switching back to a tab is instant (Dec 22). Your own changes
  // still show right away: lib/freshness.ts drops the kept pages after any write.
  experimental: { staleTimes: { dynamic: 30 } },
  // Buckets were renamed Lists (Dec 19): links shared before then keep working.
  async redirects() {
    return [{ source: "/:handle/buckets/:slug", destination: "/:handle/lists/:slug", permanent: true }];
  },
};

export default nextConfig;
