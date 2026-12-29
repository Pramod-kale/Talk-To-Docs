import path from "node:path";
import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  // Uploads pass through the rewrite below. Next cuts them off at 10 MB unless
  // told otherwise, and the request then hangs. The API allows files of 25 MB.
  experimental: { proxyClientMaxBodySize: "26mb" },
  // The browser only ever talks to one address, so session cookies stay
  // same-site and the API needs no cross-origin rules.
  rewrites: async () => [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }],
  // Addresses from before the pages were renamed.
  redirects: async () => [
    { source: "/library", destination: "/data-store", permanent: false },
    { source: "/account", destination: "/settings/profile", permanent: false },
  ],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        // The document page shows the original PDF in a frame of its own.
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
};

export default config;
