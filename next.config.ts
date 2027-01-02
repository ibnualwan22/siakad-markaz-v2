import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactCompiler: true,
  typescript: {
    ignoreBuildErrors: true,
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },
  // Model bangunan denah cukup diunduh sekali per minggu oleh tiap HP.
  headers: async () => [{
    source: "/models/:path*",
    headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }],
  }],
  logging: {
    fetches: {
      fullUrl: true,
    },
  },
};

export default nextConfig;
