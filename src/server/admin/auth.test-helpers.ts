import type { AdminSession } from "./auth";

/** A signed-in admin, for tests that mock requireAdmin(). */
export const TEST_SESSION: AdminSession = {
  tokenHash: "hash",
  accountId: "11111111-1111-4111-8111-111111111111",
  username: "chucuahang",
  displayName: "Chủ cửa hàng",
  role: "admin",
  mustChangePassword: false,
};
