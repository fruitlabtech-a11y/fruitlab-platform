import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { findCustomer, findOwner, findStaff } from "./owner";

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

describe("findStaff", () => {
  const outlets = { id: "outlet-a", name: "Kompally" };
  const find = (data: unknown, id: string | null = "u1") =>
    findStaff(signedIn(id), fakeDb({ staff_users: { data } }).db);

  it("returns outlet staff with their one outlet", async () => {
    await expect(find({ role: "outlet_staff", active: true, outlets })).resolves.toEqual({
      actor: "u1",
      outlet: outlets,
    });
  });

  it.each([
    ["a customer or stranger", null],
    ["the owner, who has their own screens", { role: "owner", active: true, outlets: null }],
    ["staff who were switched off", { role: "outlet_staff", active: false, outlets }],
    ["staff without an outlet", { role: "outlet_staff", active: true, outlets: null }],
  ])("refuses %s", async (_who, data) => {
    await expect(find(data)).resolves.toBeNull();
  });

  it("refuses someone who is not signed in", async () => {
    await expect(find({ role: "outlet_staff", active: true, outlets }, null)).resolves.toBeNull();
  });
});

describe("findCustomer", () => {
  const customer = { id: "c1", full_name: "Demo Asha", status: "active" };
  const find = (data: unknown, id: string | null = "u1") => {
    const { db, calls } = fakeDb({ customers: { data } });
    return { calls, result: findCustomer(Object.assign(db, signedIn(id))) };
  };

  it("returns the customer of this login, read with that login", async () => {
    const { result, calls } = find(customer);
    await expect(result).resolves.toEqual({ id: "c1", name: "Demo Asha" });
    expect(calls).toContain('customers.eq("auth_user_id","u1")');
  });

  it.each([
    ["someone who is not a customer", null],
    ["a blocked customer", { ...customer, status: "blocked" }],
    ["an inactive customer", { ...customer, status: "inactive" }],
  ])("refuses %s", async (_who, data) => {
    await expect(find(data).result).resolves.toBeNull();
  });

  it("refuses someone who is not signed in, without asking the database", async () => {
    const { result, calls } = find(customer, null);
    await expect(result).resolves.toBeNull();
    expect(calls).toEqual([]);
  });
});

// Pages, actions and downloads can each be reached directly, so each one must check for itself.
describe.each([
  ["src/app/admin", "await requireOwner()"],
  ["src/app/staff", "await requireStaff()"],
  ["src/app/my", "await requireCustomer()"],
])("every page and action in %s checks who it is", (folder, check) => {
  const root = join(process.cwd(), folder);
  const files = readdirSync(root, { recursive: true, encoding: "utf8" });

  it.each(files.filter((file) => file.endsWith("page.tsx")))("page %s", (file) => {
    expect(readFileSync(join(root, file), "utf8")).toContain(check);
  });

  it.each(files.filter((file) => /(actions|route)\.ts$/.test(file)))("actions in %s", (file) => {
    const actions = readFileSync(join(root, file), "utf8").split(/^export (?:async function|const) /m).slice(1);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(action).toContain(check);
  });
});
