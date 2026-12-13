import { afterEach, describe, expect, it, vi } from "vitest";

describe("getServerEnv", () => {
  afterEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it("throws a clear error naming the missing settings", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_ANON_KEY", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const { getServerEnv } = await import("@/lib/env");
    expect(() => getServerEnv()).toThrow(/SUPABASE_URL/);
  });

  it("accepts a complete set of settings", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_ANON_KEY", "anon-test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test");
    const { getServerEnv } = await import("@/lib/env");
    expect(getServerEnv().APP_ENV).toBe("local");
  });

  function stubBase() {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_ANON_KEY", "anon-test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test");
  }

  it("defaults to fake payments and log-only messaging for the prototype", async () => {
    stubBase();
    const { getServerEnv } = await import("@/lib/env");
    const env = getServerEnv();
    expect(env.PAYMENTS_MODE).toBe("fake");
    expect(env.MESSAGING_MODE).toBe("log");
  });

  it("refuses fake payments in production", async () => {
    stubBase();
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("PAYMENTS_MODE", "fake");
    vi.stubEnv("MESSAGING_MODE", "live");
    const { getServerEnv } = await import("@/lib/env");
    expect(() => getServerEnv()).toThrow(/PAYMENTS_MODE/);
  });

  it("refuses log-only messaging in production", async () => {
    stubBase();
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("PAYMENTS_MODE", "razorpay_live");
    vi.stubEnv("MESSAGING_MODE", "log");
    const { getServerEnv } = await import("@/lib/env");
    expect(() => getServerEnv()).toThrow(/MESSAGING_MODE/);
  });

  it("refuses live payments outside production", async () => {
    stubBase();
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("PAYMENTS_MODE", "razorpay_live");
    const { getServerEnv } = await import("@/lib/env");
    expect(() => getServerEnv()).toThrow(/PAYMENTS_MODE/);
  });

  it("accepts a correct production configuration", async () => {
    stubBase();
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("PAYMENTS_MODE", "razorpay_live");
    vi.stubEnv("MESSAGING_MODE", "live");
    const { getServerEnv } = await import("@/lib/env");
    expect(getServerEnv().APP_ENV).toBe("production");
  });
});
