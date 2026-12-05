/** @type {import('next').NextConfig} */

// Where the Next.js server forwards /api/* requests.
// Docker: http://backend:5001 (set as a build arg). PM2 / local: http://localhost:5001.
// Rewrites are fixed at build time, so set BACKEND_URL before `next build`.
const BACKEND_URL = (process.env.BACKEND_URL || "http://localhost:5001").replace(/\/$/, "");

const nextConfig = {
  poweredByHeader: false,
  experimental: {
    serverActions: {},
    proxyTimeout: 120000,             // PDF generation + email can take a while
    proxyClientMaxBodySize: "25mb",   // media uploads are up to 20 MB
  },
  turbopack: {
    root: __dirname,
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/api/:path*` }];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }];
  },
};

module.exports = nextConfig;
