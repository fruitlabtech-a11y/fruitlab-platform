import { describe, expect, it } from "vitest";
import { applyPercentDiscount, formatPaise, rupeesToPaise } from "@/lib/money";

describe("money", () => {
  it("converts rupees to whole paise", () => {
    expect(rupeesToPaise(3816)).toBe(381600);
    expect(rupeesToPaise("3625.5")).toBe(362550);
    expect(rupeesToPaise("0.07")).toBe(7);
  });

  it("rejects invalid rupee amounts", () => {
    expect(() => rupeesToPaise("abc")).toThrow();
    expect(() => rupeesToPaise("12.345")).toThrow();
    expect(() => rupeesToPaise("-5")).toThrow();
  });

  it("formats paise for display", () => {
    expect(formatPaise(381600)).toBe("₹3,816.00");
    expect(formatPaise(5)).toBe("₹0.05");
  });

  it("rejects non-integer paise", () => {
    expect(() => formatPaise(10.5)).toThrow();
  });

  it("applies a percentage discount without fractions of a paisa", () => {
    // Illustration only: 5% off ₹3,816 is ₹3,625.20 (the real offer price is set in the database).
    expect(applyPercentDiscount(381600, 5)).toBe(362520);
    expect(Number.isInteger(applyPercentDiscount(100001, 7.5))).toBe(true);
  });
});
