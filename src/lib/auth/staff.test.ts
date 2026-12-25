import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { addStaff, listStaff, setStaffActive, setStaffPassword } from "./staff";

const staffId = "5b0c1d52-7a0e-4c7e-9a53-0d1f6f1f2a11";
const outletId = "c1a1f5c8-91c5-4d0e-8f0e-2b7b5a3d4e10";
const person = { fullName: " Demo Ravi ", email: " Ravi@Example.test ", password: "test-only-words", outletId };

function setUp(results: Parameters<typeof fakeDb>[0], loginFault: { code: string } | null = null) {
  const { db, calls } = fakeDb(results);
  const logins: [string, ...unknown[]][] = [];
  const reply =
    (name: string) =>
    async (...args: unknown[]) => {
      logins.push([name, ...args]);
      const user = { id: "u1", email: "ravi@example.test", app_metadata: { full_name: "Demo Ravi" } };
      return loginFault ? { data: { user: null }, error: loginFault } : { data: { user }, error: null };
    };
  const admin = Object.fromEntries(
    ["createUser", "deleteUser", "updateUserById", "getUserById"].map((name) => [name, reply(name)]),
  );
  return { db: Object.assign(db, { auth: { admin } }) as unknown as SupabaseClient, calls, logins };
}

describe("addStaff", () => {
  it("creates a login that is only ever outlet staff of one outlet", async () => {
    const { db, calls, logins } = setUp({ staff_users: { data: { id: staffId } } });
    await addStaff(db, "owner-1", person);
    expect(logins).toEqual([
      [
        "createUser",
        {
          email: "ravi@example.test",
          password: person.password,
          email_confirm: true,
          app_metadata: { full_name: "Demo Ravi" },
        },
      ],
    ]);
    expect(calls).toContain(
      `staff_users.insert(${JSON.stringify({ auth_user_id: "u1", role: "outlet_staff", outlet_id: outletId })})`,
    );
    expect(calls.some((c) => c.startsWith("audit_logs.insert") && c.includes("staff_added"))).toBe(true);
    expect(calls.join()).not.toContain(person.password);
  });

  it.each([
    { role: "owner" },
    { password: "short" },
    { email: "nobody" },
    { fullName: " " },
    { outletId: "" },
  ])("refuses %j", async (change) => {
    const { db, calls, logins } = setUp({});
    await expect(addStaff(db, "owner-1", { ...person, ...change })).rejects.toThrow();
    expect([...calls, ...logins]).toEqual([]);
  });

  it("explains an email that is in use, and saves nothing", async () => {
    const { db, calls } = setUp({}, { code: "email_exists" });
    await expect(addStaff(db, "owner-1", person)).rejects.toThrow(/already has a login/);
    expect(calls).toEqual([]);
  });

  it("removes the new login when the staff member cannot be saved", async () => {
    const { db, logins } = setUp({ staff_users: { data: null, error: { message: "down" } } });
    await expect(addStaff(db, "owner-1", person)).rejects.toThrow(/down/);
    expect(logins.at(-1)).toEqual(["deleteUser", "u1"]);
  });
});

describe("changing staff", () => {
  it("switches off outlet staff only, never an owner", async () => {
    const { db, calls } = setUp({ staff_users: { data: { id: staffId } } });
    await setStaffActive(db, "owner-1", { staffId, active: false });
    expect(calls).toContain('staff_users.update({"active":false})');
    expect(calls).toContain('staff_users.eq("role","outlet_staff")');
    expect(calls.some((c) => c.includes("staff_switched_off"))).toBe(true);
  });

  it("sets a password for outlet staff only, and never records it", async () => {
    const { db, calls, logins } = setUp({ staff_users: { data: { auth_user_id: "u1" } } });
    await setStaffPassword(db, "owner-1", { staffId, password: "another-test-word" });
    expect(logins).toEqual([["updateUserById", "u1", { password: "another-test-word" }]]);
    expect(calls).toContain('staff_users.eq("role","outlet_staff")');
    expect(calls.join()).not.toContain("another-test-word");

    const owner = setUp({ staff_users: { data: null, error: { message: "no rows" } } });
    await expect(setStaffPassword(owner.db, "o", { staffId, password: "another-test-word" })).rejects.toThrow();
    expect(owner.logins).toEqual([]);
  });
});

describe("listStaff", () => {
  it("adds the name and email from the login", async () => {
    const row = { id: staffId, auth_user_id: "u1", active: false, outlets: { name: "Kompally" } };
    await expect(listStaff(setUp({ staff_users: { data: [row] } }).db)).resolves.toEqual([
      { id: staffId, actor: "u1", name: "Demo Ravi", email: "ravi@example.test", outlet: "Kompally", active: false },
    ]);
  });
});
