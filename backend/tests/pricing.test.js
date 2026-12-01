import { describe, it, expect } from 'vitest';
import { PerMealPricing, FlatPricing, createPricing, parseMeal } from '../src/modules/pricing.js';

const settings = { mealRate: 40, guestRate: 50 };

describe('pricing strategies', () => {
  it('per-meal pricing charges the rate for each meal taken', () => {
    const p = new PerMealPricing(40);
    expect(p.price({ lunch: true, dinner: false })).toBe(40);
    expect(p.price({ lunch: true, dinner: true })).toBe(80);
  });

  it('flat pricing charges one fixed price', () => {
    expect(new FlatPricing(500).price({ lunch: false, dinner: true })).toBe(500);
  });
});

describe('createPricing (factory)', () => {
  it('uses the meal rate for a regular token', () => {
    expect(createPricing('regular', { settings }).price({ lunch: true, dinner: true })).toBe(80);
  });

  it('uses the guest rate for a guest coupon', () => {
    expect(createPricing('guest', { settings }).price({ lunch: true, dinner: true })).toBe(100);
  });

  it('uses the fest price for a fest coupon', () => {
    expect(createPricing('fest', { settings, fest: { price: 80 } }).price({ lunch: false, dinner: true })).toBe(80);
  });

  it('fails fast on an unknown kind', () => {
    expect(() => createPricing('buffet', { settings })).toThrow(/Unknown token kind/);
  });
});

describe('parseMeal', () => {
  it.each([
    ['lunch', { lunch: true, dinner: false }],
    ['dinner', { lunch: false, dinner: true }],
    ['both', { lunch: true, dinner: true }],
  ])('%s', (meal, expected) => {
    expect(parseMeal(meal)).toEqual(expected);
  });

  it('rejects anything else with 400', () => {
    expect(() => parseMeal('breakfast')).toThrow(expect.objectContaining({ status: 400 }));
  });
});
