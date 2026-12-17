import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Food pictures: kept on the phone, so they do not load again every time.
  headers: async () => [{ source: "/food/:file", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=31536000" }] }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
