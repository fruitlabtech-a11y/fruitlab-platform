import { describe, expect, it } from "vitest";
import { earliestDeliveryDay, expectedEndDate, isDeliveryDay } from "./calendar";

// December 2026: Friday 18, Saturday 19, Sunday 20, Monday 21 ... Friday 25, Sunday 27.
const ist = (date: string, time: string) => new Date(`${date}T${time}+05:30`);
const none = new Set<string>();
const christmas = new Set(["2026-12-25"]);

describe("isDeliveryDay", () => {
  it("is Monday to Saturday, except closed days", () => {
    expect(isDeliveryDay("2026-12-19", none)).toBe(true);
    expect(isDeliveryDay("2026-12-20", none)).toBe(false);
    expect(isDeliveryDay("2026-12-21", none)).toBe(true);
    expect(isDeliveryDay("2026-12-25", christmas)).toBe(false);
  });
});

describe("earliestDeliveryDay (8 PM the evening before)", () => {
  it.each([
    ["before 8 PM gives the next day", "2026-12-21", "19:59:59", none, "2026-12-22"],
    ["from 8 PM it is the day after", "2026-12-21", "20:00:00", none, "2026-12-23"],
    ["Saturday daytime gives Monday", "2026-12-19", "12:00:00", none, "2026-12-21"],
    ["Saturday night still makes Monday, which closes on Sunday at 8 PM", "2026-12-19", "21:00:00", none, "2026-12-21"],
    ["Sunday night gives Tuesday", "2026-12-20", "21:00:00", none, "2026-12-22"],
    ["a closed day is passed over", "2026-12-24", "10:00:00", christmas, "2026-12-26"],
    ["across the year end", "2026-12-31", "20:30:00", none, "2027-01-02"],
  ])("%s", (_name, date, time, closed, expected) => {
    expect(earliestDeliveryDay(ist(date, time), "20:00:00", closed)).toBe(expected);
  });

  it("follows the cutoff setting", () => {
    expect(earliestDeliveryDay(ist("2026-12-21", "18:30:00"), "18:00:00", none)).toBe("2026-12-23");
  });
});

describe("expectedEndDate", () => {
  it("counts one serving per delivery day, not per calendar day", () => {
    expect(expectedEndDate(6, "2026-12-21", none)).toBe("2026-12-26");
    expect(expectedEndDate(7, "2026-12-21", none)).toBe("2026-12-28");
    expect(expectedEndDate(24, "2026-12-21", none)).toBe("2027-01-16");
  });

  it("moves one delivery day for a closed day", () => {
    expect(expectedEndDate(6, "2026-12-21", christmas)).toBe("2026-12-28");
  });

  it("starts from the next delivery day when the first day is a Sunday", () => {
    expect(expectedEndDate(1, "2026-12-20", none)).toBe("2026-12-21");
  });

  it("moves by the paused delivery days, not calendar days", () => {
    const pause = (startDate: string, returnDate: string | null) => [{ startDate, returnDate }];
    // two delivery days missed
    expect(expectedEndDate(6, "2026-12-21", none, pause("2026-12-22", "2026-12-24"))).toBe("2026-12-29");
    // Saturday to Monday: only Saturday counts, because Sunday is not a delivery day
    expect(expectedEndDate(6, "2026-12-21", none, pause("2026-12-26", "2026-12-28"))).toBe("2026-12-28");
    // a closed day inside the pause is not counted twice
    expect(expectedEndDate(6, "2026-12-21", christmas, pause("2026-12-24", "2026-12-26"))).toBe("2026-12-29");
    // two pauses, one right after the other, from the first day
    expect(
      expectedEndDate(1, "2026-12-21", none, [...pause("2026-12-21", "2026-12-23"), ...pause("2026-12-23", "2026-12-25")]),
    ).toBe("2026-12-25");
    // a pause after the last serving changes nothing
    expect(expectedEndDate(6, "2026-12-21", none, pause("2026-12-28", null))).toBe("2026-12-26");
  });

  it("is unknown when a pause has no return date", () => {
    expect(expectedEndDate(6, "2026-12-21", none, [{ startDate: "2026-12-23", returnDate: null }])).toBeNull();
  });

  it("has no end date when nothing is left", () => {
    expect(expectedEndDate(0, "2026-12-21", none)).toBeNull();
  });
});
