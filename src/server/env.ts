import "server-only";
import { z } from "zod";

export const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .min(1)
    .refine((v) => /^postgres(ql)?:\/\//.test(v), "must be a postgres:// URL"),
});
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Throws Error("Invalid environment variables: DATABASE_URL, ...") — names only, never values. */
export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    const names = new Set(
      result.error.issues.map((issue) => String(issue.path[0])),
    );
    // Do not attach the Zod error as `cause`: only names may leave this function.
    throw new Error(`Invalid environment variables: ${[...names].join(", ")}`);
  }
  return result.data;
}

let cachedEnv: ServerEnv | undefined;

/** Parses process.env once on first call and caches the result. */
export function getServerEnv(): ServerEnv {
  cachedEnv ??= parseServerEnv(process.env);
  return cachedEnv;
}
