// Test helper only: a stand-in for the Supabase client.

import type { SupabaseClient } from "@supabase/supabase-js";

type Result = { data: unknown; error?: { message: string; code?: string } | null };

/**
 * Returns fixed results per table or function name, and records every call made. A list of results is
 * used up in order; the last one repeats.
 */
export function fakeDb(results: Record<string, Result | Result[]>) {
  const calls: string[] = [];
  const record = (name: string, args: unknown[]) =>
    calls.push(`${name}(${args.map((a) => JSON.stringify(a)).join(",")})`);
  const resultFor = (name: string) => {
    const result = results[name];
    const next = Array.isArray(result) ? (result.length > 1 ? result.shift() : result[0]) : result;
    return { error: null, ...(next ?? { data: null }) };
  };

  const from = (table: string) => {
    const query: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(resultFor(table)).then(resolve, reject),
    };
    const methods = ["select", "insert", "update", "upsert", "delete", "eq", "gt", "lt", "is", "in", "or", "not", "gte", "lte", "order", "limit", "maybeSingle", "single"];
    for (const method of methods) {
      query[method] = (...args: unknown[]) => {
        record(`${table}.${method}`, args);
        return query;
      };
    }
    return query;
  };
  const rpc = (name: string, args: unknown) => {
    record(`rpc.${name}`, [args]);
    return Promise.resolve(resultFor(name));
  };
  return { db: { from, rpc } as unknown as SupabaseClient, calls };
}
