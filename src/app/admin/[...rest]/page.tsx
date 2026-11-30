import { notFound } from "next/navigation";
import { requireAdmin } from "@/server/admin/auth";

// Catches every /admin/* URL that no other route matches, so it ends on
// admin/not-found.tsx and not on the root 404 with its public chrome. Static and
// [id] routes take precedence over this one.
export const dynamic = "force-dynamic";

export default async function AdminUnknownPage(): Promise<never> {
  // First, so a stranger is sent to login as on every other admin page.
  await requireAdmin();
  notFound();
}
