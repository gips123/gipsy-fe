import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      // Catch-all: /api/brain, /api/listen, dll. → BACKEND_URL
      // /api/brain/stream di-handle oleh app route (proxy stream, hindari buffer SSE).
      {
        source: "/api/:path*",
        destination: `${process.env.BACKEND_URL}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
