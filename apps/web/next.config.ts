import type { NextConfig } from "next";

const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  distDir: process.env.VHOUSE_DIST_DIR || process.env.SHIPIR_DIST_DIR || ".next",
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/:path*` }];
  },
};

export default config;
