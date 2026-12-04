import type { NextConfig } from "next";

const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";

const config: NextConfig = {
  poweredByHeader: false,
  experimental: {
    cpus: 2,
    // Disk caching stalls hot reloads on the local Docker volume; opt in on faster disks.
    turbopackFileSystemCacheForDev: process.env.VHOUSE_DEV_DISK_CACHE === "1",
  },
  devIndicators: false,
  distDir: process.env.VHOUSE_DIST_DIR || process.env.SHIPIR_DIST_DIR || ".next",
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/:path*` }];
  },
};

export default config;
