import { HttpError } from '../lib/http.js';

// Strategy: each class is one way of pricing a token. The token service asks for a price
// without knowing which rule applies, so a new kind of coupon is a new class, not a new if/else.

export class PerMealPricing {
  constructor(rate) {
    this.rate = rate;
  }
  price({ lunch, dinner }) {
    return (Number(lunch) + Number(dinner)) * this.rate;
  }
}

// A fest coupon has one price, whatever is served.
export class FlatPricing {
  constructor(amount) {
    this.amount = amount;
  }
  price() {
    return this.amount;
  }
}

// Factory: picks the pricing for a token kind using the current rates.
export function createPricing(kind, { settings, fest } = {}) {
  switch (kind) {
    case 'regular':
      return new PerMealPricing(settings.mealRate);
    case 'guest':
      return new PerMealPricing(settings.guestRate);
    case 'fest':
      return new FlatPricing(fest.price);
    default:
      throw new Error(`Unknown token kind: ${kind}`);
  }
}

const MEALS = { lunch: { lunch: true, dinner: false }, dinner: { lunch: false, dinner: true }, both: { lunch: true, dinner: true } };

export function parseMeal(meal) {
  if (!Object.hasOwn(MEALS, meal ?? '')) throw new HttpError(400, 'Choose lunch, dinner or both');
  return MEALS[meal];
}
