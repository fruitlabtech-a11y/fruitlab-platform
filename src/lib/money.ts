// Money is always stored and calculated as whole paise (integers).
// Never use floating-point numbers for money (see docs/01-development-charter.md, rule 5).

export type Paise = number;

/** Convert a rupee amount typed by a person (for example 3816 or "3816.50") to paise. */
export function rupeesToPaise(rupees: number | string): Paise {
  const text = String(rupees).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new Error(`Invalid rupee amount: ${text}`);
  }
  const [whole = "0", fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** Format paise for display, for example 381600 becomes "₹3,816.00". */
export function formatPaise(paise: Paise): string {
  if (!Number.isInteger(paise)) {
    throw new Error("Paise must be a whole number");
  }
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  return `${sign}₹${rupees.toLocaleString("en-IN")}.${rest}`;
}

/** Percentage discount on an integer amount, rounded down to a whole paisa. */
export function applyPercentDiscount(amount: Paise, percent: number): Paise {
  if (!Number.isInteger(amount) || amount < 0) throw new Error("Invalid amount");
  if (percent < 0 || percent > 100) throw new Error("Invalid percent");
  const discount = Math.floor((amount * percent) / 100);
  return amount - discount;
}
