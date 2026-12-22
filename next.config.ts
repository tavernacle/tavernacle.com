import type { NextConfig } from "next";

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

const nextConfig: NextConfig = {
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
