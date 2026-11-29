import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("next.config", () => {
  // `next dev` would otherwise print the booking action's arguments, which
  // include the customer's name and address.
  it("keeps Server Function arguments out of the dev log", () => {
    expect(nextConfig.logging).toMatchObject({ serverFunctions: false });
  });
});
