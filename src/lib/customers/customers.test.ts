import { describe, expect, it } from "vitest";
import { fakeDb } from "../testing/fake-db";
import { MobileInUseError, createCustomer, normaliseMobile } from "./customers";

const outletId = "a3a5cf0e-2f4b-4f9e-8c57-0f6f3f8f1a02";
const input = { fullName: " Demo Person ", mobile: "90000 00001", outletId };

describe("normaliseMobile", () => {
  it("gives one format for every way of typing the same number", () => {
    for (const text of ["9000000001", "90000 00001", "090000-00001", "919000000001", "+91 90000 00001"]) {
      expect(normaliseMobile(text)).toBe("+919000000001");
    }
  });

  it("refuses anything else", () => {
    for (const text of ["", "12345", "5000000001", "90000000012", "+1 9000000001", "90000x0001"]) {
      expect(normaliseMobile(text)).toBeNull();
    }
  });
});

describe("createCustomer", () => {
  it("saves the customer, and an audit entry without personal data", async () => {
    const { db, calls } = fakeDb({ customers: { data: { id: "c1" } } });
    await expect(createCustomer(db, "owner-1", input)).resolves.toBe("c1");
    expect(calls).toContain(
      `customers.insert(${JSON.stringify({ full_name: "Demo Person", mobile: "+919000000001", outlet_id: outletId, source: "admin" })})`,
    );
    const audit = calls.find((c) => c.startsWith("audit_logs.insert"));
    expect(audit).toContain('"actor_auth_user_id":"owner-1"');
    expect(audit).not.toMatch(/Demo|90000/);
  });

  it("says so when the number is already in use", async () => {
    const { db, calls } = fakeDb({ customers: { data: null, error: { message: "duplicate", code: "23505" } } });
    await expect(createCustomer(db, "owner-1", input)).rejects.toBeInstanceOf(MobileInUseError);
    expect(calls.some((c) => c.startsWith("audit_logs"))).toBe(false);
  });

  it("refuses bad details and extra fields before touching the database", async () => {
    for (const bad of [{ fullName: " " }, { mobile: "123" }, { outletId: "" }, { status: "active" }]) {
      const { db, calls } = fakeDb({});
      await expect(createCustomer(db, "owner-1", { ...input, ...bad })).rejects.toThrow();
      expect(calls).toEqual([]);
    }
  });
});
