import type { NextConfig } from "next";
import { pages } from "./app/lib/pages";

// Legacy URL redirects, long-lived cache headers for static assets and the
// revalidation cron live in vercel.json. The apex -> www redirect is handled by
// the Vercel domain settings. Keep them out of here so each has one source.

const securityHeaders = [
  { key: "X-DNS-Prefetch-Control", value: "on" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// Markdown content negotiation: requests whose Accept header asks for
// text/markdown get the Markdown version of a page from app/md. Anything that
// would otherwise 404 falls back to the same route, which answers with a
// Markdown 404. Everything else keeps serving HTML. Never on the API host.
const wantsMarkdown = {
  has: [{ type: "header" as const, key: "accept", value: ".*text/markdown.*" }],
  // The API host only ever answers in JSON (see proxy.ts).
  missing: [{ type: "host" as const, value: "api\\.tavernacle\\.com" }],
};

const nextConfig: NextConfig = {
  async rewrites() {
    return {
      beforeFiles: pages.map(({ path }) => ({
        source: path,
        destination: path === "/" ? "/md" : `/md${path}`,
        ...wantsMarkdown,
      })),
      afterFiles: [],
      fallback: [{ source: "/:path*", destination: "/md/:path*", ...wantsMarkdown }],
    };
  },

  poweredByHeader: false,

  compiler: {
    // Strip console.log/info/debug from production bundles, but keep errors and
    // warnings so API route failures still show up in the Vercel logs.
    removeConsole:
      process.env.NODE_ENV === "production" ? { exclude: ["error", "warn"] } : false,
  },

  experimental: {
    optimizePackageImports: ["@vercel/analytics", "@vercel/speed-insights"],
  },

  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    // Every `quality` prop used with next/image must be listed here.
    qualities: [40, 60, 75],
    minimumCacheTTL: 60,
  },

  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
