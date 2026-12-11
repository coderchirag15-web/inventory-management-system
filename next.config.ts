import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.29.220", "localhost"],
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;