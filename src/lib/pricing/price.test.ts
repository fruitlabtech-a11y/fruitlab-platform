import { describe, expect, it } from "vitest";
import { calculatePrice, indianDate, isOfferOpen, type PlanOffer } from "./price";

const DRINK_MONTHLY = 381600;
const FRUIT_BOWL_MONTHLY = 357600;

/** A moment in Indian time, for example ist("2027-01-05", "23:59"). */
const ist = (date: string, time = "12:00") => new Date(`${date}T${time}:00+05:30`);

const newMember: PlanOffer = {
  id: "new-member",
  validFrom: "2026-12-01",
  validTo: null,
  monthDayFrom: null,
  monthDayTo: null,
  newCustomersOnly: true,
  combinable: false,
  discountPaise: 19100,
  discountPercent: null,
};

const payday: PlanOffer = {
  id: "payday",
  validFrom: "2026-12-01",
  validTo: null,
  monthDayFrom: 26,
  monthDayTo: 5,
  newCustomersOnly: false,
  combinable: false,
  discountPaise: null,
  discountPercent: 10,
};

const base = {
  listPaise: DRINK_MONTHLY,
  offers: [newMember, payday],
  at: ist("2026-12-15"),
  isRenewal: false,
  isNewCustomer: true,
};

describe("payday window (26th to 5th, Indian dates)", () => {
  it.each([
    ["2026-12-25", "23:59", false],
    ["2026-12-26", "00:00", true],
    ["2026-12-31", "23:59", true],
    ["2027-01-01", "00:00", true],
    ["2027-01-05", "23:59", true],
    ["2027-01-06", "00:00", false],
    ["2027-02-28", "12:00", true],
    ["2027-03-01", "12:00", true],
  ])("%s %s open: %s", (date, time, open) => {
    expect(isOfferOpen(payday, ist(date, time))).toBe(open);
  });

  it("uses the Indian date, not the UTC date", () => {
    expect(indianDate(new Date("2026-12-25T18:29:59Z"))).toBe("2026-12-25");
    expect(indianDate(new Date("2026-12-25T18:30:00Z"))).toBe("2026-12-26");
  });

  it("also handles a window inside one month", () => {
    const midMonth = { ...payday, monthDayFrom: 10, monthDayTo: 15 };
    expect(isOfferOpen(midMonth, ist("2026-12-09"))).toBe(false);
    expect(isOfferOpen(midMonth, ist("2026-12-10"))).toBe(true);
    expect(isOfferOpen(midMonth, ist("2026-12-15"))).toBe(true);
    expect(isOfferOpen(midMonth, ist("2026-12-16"))).toBe(false);
  });
});

describe("offer start and end dates", () => {
  it("includes both the first and the last day", () => {
    const offer = { ...newMember, validFrom: "2026-12-10", validTo: "2026-12-12" };
    expect(isOfferOpen(offer, ist("2026-12-09", "23:59"))).toBe(false);
    expect(isOfferOpen(offer, ist("2026-12-10", "00:00"))).toBe(true);
    expect(isOfferOpen(offer, ist("2026-12-12", "23:59"))).toBe(true);
    expect(isOfferOpen(offer, ist("2026-12-13", "00:00"))).toBe(false);
  });
});

describe("calculatePrice", () => {
  it("gives new members the owner's exact prices", () => {
    expect(calculatePrice(base)).toEqual({
      listPaise: 381600,
      discountPaise: 19100,
      finalPaise: 362500,
      appliedOfferIds: ["new-member"],
    });
    const fruitBowlOffer = { ...newMember, discountPaise: 17900 };
    const bowl = calculatePrice({ ...base, listPaise: FRUIT_BOWL_MONTHLY, offers: [fruitBowlOffer] });
    expect(bowl.finalPaise).toBe(339700);
  });

  it("charges an existing customer the full price outside payday", () => {
    const price = calculatePrice({ ...base, isNewCustomer: false });
    expect(price).toEqual({
      listPaise: 381600,
      discountPaise: 0,
      finalPaise: 381600,
      appliedOfferIds: [],
    });
  });

  it("never gives an offer on a renewal (P8)", () => {
    const price = calculatePrice({ ...base, at: ist("2026-12-28"), isRenewal: true });
    expect(price.finalPaise).toBe(381600);
    expect(price.appliedOfferIds).toEqual([]);
  });

  it("applies only the better offer when combining is off", () => {
    const price = calculatePrice({ ...base, at: ist("2026-12-28") });
    expect(price.appliedOfferIds).toEqual(["payday"]);
    expect(price.finalPaise).toBe(381600 - 38160);
  });

  it("does not combine when only one of the two allows it", () => {
    const offers = [{ ...newMember, combinable: true }, payday];
    const price = calculatePrice({ ...base, offers, at: ist("2026-12-28") });
    expect(price.appliedOfferIds).toEqual(["payday"]);
  });

  it("adds both discounts, each on the full price, when both allow combining", () => {
    const offers = [
      { ...newMember, combinable: true },
      { ...payday, combinable: true },
    ];
    const price = calculatePrice({ ...base, offers, at: ist("2026-12-28") });
    expect(price.appliedOfferIds).toEqual(["new-member", "payday"]);
    expect(price.finalPaise).toBe(381600 - 19100 - 38160);
  });

  it("keeps a single offer when it beats the combined ones", () => {
    const offers = [
      { ...newMember, combinable: true, discountPaise: 1000 },
      { ...payday, combinable: true, discountPercent: 1 },
      { ...payday, id: "big", discountPercent: 50 },
    ];
    const price = calculatePrice({ ...base, offers, at: ist("2026-12-28") });
    expect(price.appliedOfferIds).toEqual(["big"]);
  });

  it("stays in whole paise for percentage discounts", () => {
    const price = calculatePrice({ ...base, listPaise: 95401, at: ist("2026-12-28"), isNewCustomer: false });
    expect(Number.isInteger(price.finalPaise)).toBe(true);
    expect(price.finalPaise + price.discountPaise).toBe(95401);
  });

  it("refuses to sell for nothing when discounts are set up wrongly", () => {
    const offers = [{ ...newMember, discountPaise: DRINK_MONTHLY }];
    expect(() => calculatePrice({ ...base, offers })).toThrow(/discount/i);
  });

  it("rejects a list price that is not whole paise", () => {
    expect(() => calculatePrice({ ...base, listPaise: 3816.5 })).toThrow();
    expect(() => calculatePrice({ ...base, listPaise: 0 })).toThrow();
  });
});
