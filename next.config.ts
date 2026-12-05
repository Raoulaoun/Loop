import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components is off: nearly every Loop screen is per-user and touches money,
  // so pages render on each request (see the root layout's `dynamic` export).
  cacheComponents: false,
  experimental: { serverActions: { bodySizeLimit: "6mb" } }, // photo uploads (max 5 MB)
  serverExternalPackages: ["sharp"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
