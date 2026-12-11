import type { NextConfig } from "next";
import { PHASE_PRODUCTION_SERVER } from "next/constants";
import bundleAnalyzer from "@next/bundle-analyzer";
import { validateServerEnv } from "./lib/env";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
  openAnalyzer: false,
});

const isProd = process.env.NODE_ENV === "production";
const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  `form-action 'self' https://accounts.google.com${isProd ? "" : " http://127.0.0.1:4199"}`,
].join("; ");

const isNetlify = process.env.NETLIFY === "true";

const nextConfig: NextConfig = {
  ...(isNetlify ? {} : { output: "standalone" as const }),
  compress: true,
  reactStrictMode: true,
  serverExternalPackages: ["mongoose", "bcryptjs", "playwright", "@sparticuz/chromium"],
  outputFileTracingIncludes: {
    "/api/invoices/*/pdf": [
      "node_modules/playwright-core/browsers.json",
      "node_modules/playwright-core/**/*",
      "node_modules/playwright/**/*",
      "node_modules/@sparticuz/chromium/**/*",
    ],
    "/(legal|terms|privacy|dpa|subprocessors|cookies|security)": ["content/legal/**/*"],
    "/(terms|privacy|dpa)/[version]": ["content/legal/**/*"],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "@tanstack/react-table", "@tanstack/react-query"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: cspDirectives },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(isProd
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=31536000; includeSubDomains",
                },
              ]
            : []),
        ],
      },
    ];
  },
};

export default function config(phase: string) {
  if (phase === PHASE_PRODUCTION_SERVER) validateServerEnv();
  return withBundleAnalyzer(nextConfig);
}
