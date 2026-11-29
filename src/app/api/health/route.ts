import { pingDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const isUp = await pingDb();

  return Response.json(
    isUp ? { status: "ok", db: "up" } : { status: "error", db: "down" },
    { status: isUp ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
