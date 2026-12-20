// Works out what a customer pays for a plan (pure functions, no database).
// This is the only place that applies offers. Business rules: docs/04-policy-decisions.md, P8.

import { applyPercentDiscount, type Paise } from "../money";

/** One offer, together with the discount it gives on the plan being bought. */
export interface PlanOffer {
  id: string;
  /** First and last Indian dates (YYYY-MM-DD), both included. No last date = keeps running. */
  validFrom: string;
  validTo: string | null;
  /** Optional monthly window, both days included. From 26 to 5 runs into the next month. */
  monthDayFrom: number | null;
  monthDayTo: number | null;
  newCustomersOnly: boolean;
  /** Offers add up only with other offers that also allow it. */
  combinable: boolean;
  /** Exactly one of these two is set. */
  discountPaise: Paise | null;
  discountPercent: number | null;
}

export interface PriceInput {
  listPaise: Paise;
  offers: readonly PlanOffer[];
  at: Date;
  isRenewal: boolean;
  isNewCustomer: boolean;
}

export interface PriceResult {
  listPaise: Paise;
  discountPaise: Paise;
  finalPaise: Paise;
  appliedOfferIds: string[];
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** The calendar date in India at a given moment, as YYYY-MM-DD. */
export function indianDate(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function isOfferOpen(offer: PlanOffer, at: Date): boolean {
  const today = indianDate(at);
  if (today < offer.validFrom) return false;
  if (offer.validTo !== null && today > offer.validTo) return false;

  const { monthDayFrom: from, monthDayTo: to } = offer;
  if (from === null || to === null) return true;
  const day = Number(today.slice(8));
  return from <= to ? day >= from && day <= to : day >= from || day <= to;
}

function discountOn(listPaise: Paise, offer: PlanOffer): Paise {
  if (offer.discountPaise !== null) return offer.discountPaise;
  if (offer.discountPercent !== null) {
    return listPaise - applyPercentDiscount(listPaise, offer.discountPercent);
  }
  throw new Error(`Offer ${offer.id} has no discount`);
}

/**
 * The customer gets whichever is better: the single largest offer, or all combinable offers
 * added together (each worked out on the full price). Renewals never get an offer.
 */
export function calculatePrice(input: PriceInput): PriceResult {
  const { listPaise, offers, at, isRenewal, isNewCustomer } = input;
  if (!Number.isInteger(listPaise) || listPaise <= 0) throw new Error("Invalid list price");

  const eligible = isRenewal
    ? []
    : offers
        .filter((o) => isOfferOpen(o, at) && (isNewCustomer || !o.newCustomersOnly))
        .map((o) => ({ id: o.id, combinable: o.combinable, discount: discountOn(listPaise, o) }));

  const total = (list: typeof eligible) => list.reduce((sum, o) => sum + o.discount, 0);
  const choices = [eligible.filter((o) => o.combinable), ...eligible.map((o) => [o])];
  const best = choices.reduce((a, b) => (total(b) > total(a) ? b : a));

  const discountPaise = total(best);
  if (discountPaise >= listPaise) {
    throw new Error("The discount is as large as the price; check the offer settings");
  }
  return {
    listPaise,
    discountPaise,
    finalPaise: listPaise - discountPaise,
    appliedOfferIds: best.map((o) => o.id),
  };
}
