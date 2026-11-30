import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "Quản trị", template: "%s | Quản trị" },
  robots: { index: false, follow: false },
  // Replaces the root layout's, so no admin page claims the home canonical.
  alternates: {},
  // Must match the header in next.config.ts, which explains the choice.
  referrer: "strict-origin",
};

// No public chrome and no auth check here: every admin page and Server Action
// calls requireAdmin() itself.
export default function AdminLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return <div className="min-h-dvh bg-surface">{children}</div>;
}
