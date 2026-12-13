import type { NextConfig } from "next";

// Keep this file free of host-specific settings so the app stays portable
// between Vercel, Railway and Render (see docs/01-development-charter.md, section 9).
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
