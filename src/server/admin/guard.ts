import "server-only";

/**
 * Runs a repository operation. On failure rethrows with only the pg/socket
 * code: Drizzle's message lists the query parameters (tokens, personal data),
 * and Next logs uncaught errors. No `cause` on purpose.
 */
export async function guard<T>(op: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    // Drizzle puts the driver error in `cause`.
    const outer = error as {
      code?: unknown;
      cause?: { code?: unknown };
    } | null;
    const code = outer?.cause?.code ?? outer?.code;
    throw Object.assign(new Error(`admin: ${op} failed`), {
      code: typeof code === "string" ? code : undefined,
    });
  }
}
