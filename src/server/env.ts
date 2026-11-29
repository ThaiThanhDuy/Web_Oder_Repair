import "server-only";
import { z } from "zod";

/**
 * The sample values committed in env.example and vitest.integration.config.mts.
 * They are public, so production must not sign booking-form tokens with them.
 */
const PUBLIC_SAMPLE_SECRETS: ReadonlySet<string> = new Set([
  "dev-only-form-token-secret-change-me-0000",
  "integration-test-form-token-secret-000000",
]);

export const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .min(1)
    .refine((v) => /^postgres(ql)?:\/\//.test(v), "must be a postgres:// URL"),
  FORM_TOKEN_SECRET: z.string().min(32),
  // An empty string means "unset"; without this it would only be 0 by coercion.
  TRUSTED_PROXY_HOPS: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(0).max(5).default(0),
  ),
});
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Throws Error("Invalid environment variables: DATABASE_URL, ...") — names only, never values. */
export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  const names = new Set(
    result.error?.issues.map((issue) => String(issue.path[0])),
  );
  // Checked outside the schema so it is reported along with any other issue.
  if (
    source.NODE_ENV === "production" &&
    PUBLIC_SAMPLE_SECRETS.has(source.FORM_TOKEN_SECRET ?? "")
  ) {
    names.add("FORM_TOKEN_SECRET");
  }
  if (!result.success || names.size > 0) {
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
