import { z } from "zod";

// Validates settings once, on the server. Names match .env.example.
// Browser-safe values start with NEXT_PUBLIC_ and must never hold secrets.

const serverSchema = z
  .object({
    APP_ENV: z.enum(["local", "staging", "production"]).default("local"),
    // fake = no gateway (prototype); razorpay_test = Razorpay test keys; razorpay_live = real money
    PAYMENTS_MODE: z.enum(["fake", "razorpay_test", "razorpay_live"]).default("fake"),
    // log = write messages to the log/notifications table only; live = really send
    MESSAGING_MODE: z.enum(["log", "live"]).default("log"),
    SUPABASE_URL: z.string().url(),
    SUPABASE_ANON_KEY: z.string().min(1),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1), // SERVER ONLY
  })
  .superRefine((v, ctx) => {
    // Safety guards: prototype shortcuts must never run in production, and live money
    // must never run anywhere else.
    if (v.APP_ENV === "production") {
      if (v.PAYMENTS_MODE !== "razorpay_live") {
        ctx.addIssue({ code: "custom", path: ["PAYMENTS_MODE"], message: "Production must use razorpay_live" });
      }
      if (v.MESSAGING_MODE !== "live") {
        ctx.addIssue({ code: "custom", path: ["MESSAGING_MODE"], message: "Production must use live messaging" });
      }
    } else if (v.PAYMENTS_MODE === "razorpay_live") {
      ctx.addIssue({ code: "custom", path: ["PAYMENTS_MODE"], message: "Live payments are allowed only in production" });
    }
  });

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | undefined;

/** Call only from server code. Throws a clear error if a setting is missing. */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must never run in the browser");
  }
  if (!cached) {
    const parsed = serverSchema.safeParse(process.env);
    if (!parsed.success) {
      const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Missing or invalid environment settings: ${names}`);
    }
    cached = parsed.data;
  }
  return cached;
}
