import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { findOwner } from "./owner";

const signedIn = (id: string | null) =>
  ({ auth: { getUser: async () => ({ data: { user: id ? { id } : null } }) } }) as unknown as SupabaseClient;

describe("findOwner", () => {
  it("accepts an active owner, looked up by the login id", async () => {
    const { db, calls } = fakeDb({ staff_users: { data: { role: "owner", active: true } } });
    await expect(findOwner(signedIn("u1"), db)).resolves.toBe("u1");
    expect(calls).toContain('staff_users.eq("auth_user_id","u1")');
  });

  it("refuses someone who is not signed in, without asking the database", async () => {
    const { db, calls } = fakeDb({ staff_users: { data: { role: "owner", active: true } } });
    await expect(findOwner(signedIn(null), db)).resolves.toBeNull();
    expect(calls).toEqual([]);
  });

  it.each([
    ["a customer or stranger", null],
    ["outlet staff", { role: "outlet_staff", active: true }],
    ["an owner who was switched off", { role: "owner", active: false }],
  ])("refuses %s", async (_who, data) => {
    const { db } = fakeDb({ staff_users: { data } });
    await expect(findOwner(signedIn("u1"), db)).resolves.toBeNull();
  });

  it("fails closed when the database has an error", async () => {
    const { db } = fakeDb({ staff_users: { data: null, error: { message: "down" } } });
    await expect(findOwner(signedIn("u1"), db)).rejects.toThrow(/down/);
  });
});

// Pages and actions can each be reached directly, so each one must check for itself.
describe("every admin page and action checks for the owner", () => {
  const root = join(process.cwd(), "src/app/admin");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" });

  it.each(files.filter((file) => file.endsWith("page.tsx")))("page %s", (file) => {
    expect(readFileSync(join(root, file), "utf8")).toContain("await requireOwner()");
  });

  it.each(files.filter((file) => file.endsWith("actions.ts")))("actions in %s", (file) => {
    const actions = readFileSync(join(root, file), "utf8").split("export async function ").slice(1);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toContain("await requireOwner()");
  });
});
