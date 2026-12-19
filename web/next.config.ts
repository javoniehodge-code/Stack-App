import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Buckets were renamed Lists (Dec 19): links shared before then keep working.
  async redirects() {
    return [{ source: "/:handle/buckets/:slug", destination: "/:handle/lists/:slug", permanent: true }];
  },
};

export default nextConfig;
