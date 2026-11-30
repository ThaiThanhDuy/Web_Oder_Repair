import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];

// Admin pages stay out of search results. "strict-origin" never puts a path in
// a Referer header, so URLs with request ids cannot leak; it replaces the global
// policy here. Not "no-referrer": browsers then send `Origin: null` on native
// form posts, and Next rejects those Server Actions, which breaks the forms
// without JavaScript. Cache-Control is left to Next: admin pages are dynamic.
const adminHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Referrer-Policy", value: "strict-origin" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // Stops `next dev` from generating AGENTS.md when it detects an AI agent.
  agentRules: false,
  // `next dev` prints Server Function arguments by default; the booking form's
  // previous state echoes the customer's name and address.
  logging: { serverFunctions: false },
  async headers() {
    // Order matters: for the same header key, the later entry wins.
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin", headers: adminHeaders },
      { source: "/admin/:path*", headers: adminHeaders },
    ];
  },
};

export default nextConfig;
