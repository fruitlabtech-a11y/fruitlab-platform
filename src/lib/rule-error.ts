// A refusal by one of our own database rules, such as "Too late: …". Its message is written for people.

/** The message may be shown on a screen. */
export class RuleError extends Error {}

/** P0001 is the code of `raise exception` in our own database functions. Anything else is a fault. */
export function databaseError(what: string, error: { message: string; code?: string }): Error {
  return error.code === "P0001" ? new RuleError(error.message) : new Error(`${what}: ${error.message}`);
}
