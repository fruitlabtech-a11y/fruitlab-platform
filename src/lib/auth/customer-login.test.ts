import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { addCustomerLogin, getCustomerLogin, setCustomerPassword } from "./customer-login";

const customerId = "5b0c1d52-7a0e-4c7e-9a53-0d1f6f1f2a11";
const input = { customerId, email: " Asha@Example.test ", password: "test-only-words" };
const without = { data: { auth_user_id: null, status: "active" } };
const linked = { data: { auth_user_id: "u1", status: "active" } };

function setUp(results: Parameters<typeof fakeDb>[0], fault: { code: string } | null = null) {
  const { db, calls } = fakeDb(results);
  const logins: [string, ...unknown[]][] = [];
  const reply =
    (name: string) =>
    async (...args: unknown[]) => {
      logins.push([name, ...args]);
      if (fault) return { data: { user: null }, error: fault };
      return { data: { user: { id: "u1", email: "asha@example.test" } }, error: null };
    };
  const admin = Object.fromEntries(
    ["createUser", "deleteUser", "updateUserById", "getUserById"].map((name) => [name, reply(name)]),
  );
  return { db: Object.assign(db, { auth: { admin } }) as unknown as SupabaseClient, calls, logins };
}

describe("addCustomerLogin", () => {
  it("creates a login and links it to this customer only", async () => {
    const { db, calls, logins } = setUp({ customers: [without, { data: { id: customerId } }] });
    await addCustomerLogin(db, "owner-1", input);
    expect(logins).toEqual([
      ["createUser", { email: "asha@example.test", password: input.password, email_confirm: true }],
    ]);
    const update = calls.indexOf('customers.update({"auth_user_id":"u1"})');
    expect(calls.slice(update + 1, update + 3)).toEqual([
      `customers.eq("id","${customerId}")`,
      'customers.is("auth_user_id",null)',
    ]);
    expect(calls.some((c) => c.startsWith("audit_logs.insert") && c.includes("customer_login_added"))).toBe(true);
    expect(calls.join()).not.toContain(input.password);
    expect(calls.join()).not.toContain("asha@");
  });

  it.each([{ password: "short" }, { email: "nobody" }, { customerId: "x" }, { role: "owner" }])(
    "refuses %j",
    async (change) => {
      const { db, calls, logins } = setUp({});
      await expect(addCustomerLogin(db, "o", { ...input, ...change })).rejects.toThrow();
      expect([...calls, ...logins]).toEqual([]);
    },
  );

  it.each([
    ["who already has one", linked, /already has a login/],
    ["who is blocked", { data: { auth_user_id: null, status: "blocked" } }, /active customer/],
  ])("makes no login for a customer %s", async (_who, customers, message) => {
    const { db, logins } = setUp({ customers });
    await expect(addCustomerLogin(db, "o", input)).rejects.toThrow(message);
    expect(logins).toEqual([]);
  });

  it("explains an email that is in use, and removes a login that could not be linked", async () => {
    const used = setUp({ customers: without }, { code: "email_exists" });
    await expect(addCustomerLogin(used.db, "o", input)).rejects.toThrow(/already has a login with this email/);
    expect(used.calls.join()).not.toContain("update");

    const failed = setUp({ customers: [without, { data: null, error: { message: "no rows" } }] });
    await expect(addCustomerLogin(failed.db, "o", input)).rejects.toThrow(/no rows/);
    expect(failed.logins.at(-1)).toEqual(["deleteUser", "u1"]);
  });
});

describe("a customer's login afterwards", () => {
  it("sets a new password without recording it", async () => {
    const { db, calls, logins } = setUp({ customers: linked });
    await setCustomerPassword(db, "owner-1", { customerId, password: "another-test-word" });
    expect(logins).toEqual([["updateUserById", "u1", { password: "another-test-word" }]]);
    expect(calls.some((c) => c.includes("customer_password_set"))).toBe(true);
    expect(calls.join()).not.toContain("another-test-word");

    const none = setUp({ customers: without });
    await expect(setCustomerPassword(none.db, "o", { customerId, password: "another-test-word" })).rejects.toThrow(
      /no login yet/,
    );
    expect(none.logins).toEqual([]);
  });

  it("shows the email, or null without a login", async () => {
    await expect(getCustomerLogin(setUp({ customers: linked }).db, customerId)).resolves.toBe("asha@example.test");
    await expect(getCustomerLogin(setUp({ customers: without }).db, customerId)).resolves.toBeNull();
  });
});
