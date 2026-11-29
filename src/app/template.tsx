import type { ReactNode } from "react";

// Re-mounts on navigation, so only page content gets the enter transition.
export default function Template({
  children,
}: Readonly<{ children: ReactNode }>) {
  return <div className="page-enter">{children}</div>;
}
