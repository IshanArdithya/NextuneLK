import type { NextConfig } from "next";

// Where /api is forwarded when a request reaches the Next server instead of
// the reverse proxy in front of it (always the case in development). Rewrites
// are fixed at build time, so the Docker build passes the in-network address.
const apiOrigin = (process.env.API_INTERNAL_URL || "http://localhost:8001").replace(/\/$/, "");

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }];
  },
};

export default nextConfig;
