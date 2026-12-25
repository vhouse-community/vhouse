import type { NextConfig } from "next";

const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";

const config: NextConfig = {
  poweredByHeader: false,
  skipProxyUrlNormalize: true,
  // Production checks source and its own generated routes, not stale browser-test caches.
  typescript: {
    tsconfigPath: process.env.NODE_ENV === "production" ? "tsconfig.build.json" : "tsconfig.json",
    // Set only by the release image: CI has already type-checked the same commit.
    ignoreBuildErrors: process.env.VHOUSE_SKIP_TYPECHECK === "1",
  },
  // Next.js blocks /_next dev requests from any host but the one the dev
  // server started with, which kills hydration (and HMR) over 127.0.0.1.
  allowedDevOrigins: ["127.0.0.1", "0.0.0.0"],
  experimental: {
    cpus: 2,
    optimizePackageImports: ["@phosphor-icons/react", "@phosphor-icons/react/dist/ssr", "radix-ui"],
    // Disk caching stalls hot reloads on the local Docker volume; opt in on faster disks.
    turbopackFileSystemCacheForDev: process.env.VHOUSE_DEV_DISK_CACHE === "1",
  },
  devIndicators: false,
  distDir: process.env.VHOUSE_DIST_DIR || ".next",
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      { source: "/pwa/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    ];
  },
  async redirects() {
    return [
      { source: "/en/makers", destination: "/en/builders", permanent: false },
      { source: "/en/makers/:handle", destination: "/en/builders/:handle", permanent: false },
      { source: "/ru/makers", destination: "/ru/builders", permanent: false },
      { source: "/ru/makers/:handle", destination: "/ru/builders/:handle", permanent: false },
      { source: "/fa/makers", destination: "/fa/builders", permanent: false },
      { source: "/fa/makers/:handle", destination: "/fa/builders/:handle", permanent: false },
      { source: "/makers", destination: "/builders", permanent: false },
      { source: "/makers/:handle", destination: "/builders/:handle", permanent: false },
    ];
  },
  async rewrites() {
    return [
      { source: "/.well-known/:path*", destination: `${apiOrigin}/.well-known/:path*` },
      { source: "/api/:path*", destination: `${apiOrigin}/:path*` },
    ];
  },
};

export default config;
