// Every admin page and Server Action. A new one must be added to
// auth-boundary.test.ts too before these pass again.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as logoutActions from "./actions";
import * as loginActions from "./dang-nhap/actions";
import * as changePasswordActions from "./doi-mat-khau/actions";
import * as accountActions from "./tai-khoan/actions";
import * as updateActions from "./yeu-cau/[id]/actions";

describe("admin entry point inventory", () => {
  const SRC = fileURLToPath(new URL("../..", import.meta.url));
  const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(ts|tsx)$/.test(file) && !/\.test\./.test(file))
    .sort();
  const adminRoutes = sources.filter((file) => file.startsWith("app/admin/"));

  it("has exactly these route files, and no route handler", () => {
    expect(adminRoutes).toEqual([
      "app/admin/[...rest]/page.tsx",
      "app/admin/actions.ts",
      "app/admin/dang-nhap/actions.ts",
      "app/admin/dang-nhap/page.tsx",
      "app/admin/doi-mat-khau/actions.ts",
      "app/admin/doi-mat-khau/page.tsx",
      "app/admin/error.tsx",
      "app/admin/layout.tsx",
      "app/admin/not-found.tsx",
      "app/admin/page.tsx",
      "app/admin/tai-khoan/[id]/page.tsx",
      "app/admin/tai-khoan/actions.ts",
      "app/admin/tai-khoan/moi/page.tsx",
      "app/admin/tai-khoan/page.tsx",
      "app/admin/yeu-cau/[id]/actions.ts",
      "app/admin/yeu-cau/[id]/page.tsx",
    ]);
  });

  // A directive in src/server/admin would publish e.g. startAdminSession or a
  // repository function as an endpoint without any session check.
  it("declares 'use server' only in the known action files", () => {
    const withDirective = sources.filter((file) =>
      /^\s*["']use server["']/m.test(readFileSync(`${SRC}/${file}`, "utf8")),
    );

    expect(withDirective).toEqual([
      "app/(site)/dat-lich/actions.ts",
      "app/admin/actions.ts",
      "app/admin/dang-nhap/actions.ts",
      "app/admin/doi-mat-khau/actions.ts",
      "app/admin/tai-khoan/actions.ts",
      "app/admin/yeu-cau/[id]/actions.ts",
    ]);
  });

  it("exports exactly these admin Server Actions", () => {
    expect(Object.keys(logoutActions).sort()).toEqual([
      "logoutAction",
      "logoutAllAction",
    ]);
    expect(Object.keys(loginActions)).toEqual(["loginAction"]);
    expect(Object.keys(changePasswordActions)).toEqual([
      "changePasswordAction",
    ]);
    expect(Object.keys(accountActions)).toEqual([
      "createAccountAction",
      "updateAccountAction",
      "resetPasswordAction",
      "setDisabledAction",
    ]);
    expect(Object.keys(updateActions)).toEqual([
      "updateRequestAction",
      "assignRequestAction",
      "progressAction",
    ]);
  });

  it("reads no data in the layout, error or not-found files", () => {
    for (const file of ["layout.tsx", "error.tsx", "not-found.tsx"]) {
      expect(readFileSync(`${SRC}/app/admin/${file}`, "utf8")).not.toMatch(
        /@\/server\//,
      );
    }
  });
});
