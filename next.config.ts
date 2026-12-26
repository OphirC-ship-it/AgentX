import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/http-security";

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright", "playwright-core", "cheerio", "@sparticuz/chromium", "firebase-admin"],
  outputFileTracingIncludes: {
    "/api/e2e": ["./node_modules/@sparticuz/chromium/**/*"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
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
