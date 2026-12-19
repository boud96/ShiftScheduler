import { it, expect } from 'vitest';
import {
  effectiveWeights,
  BASE_WEIGHTS,
  LEVEL_MULT,
  HARD,
  GAP,
  WEEKEND_SHORT,
  BELOW_FPD,
} from './weights';
import { defaultSettings } from '../defaults';

it('wish levels scale the base weights', () => {
  const w = effectiveWeights({ ...defaultSettings().wishLevels, W4c: 5, W4b: 0 });
  expect(w.W4c).toBe(BASE_WEIGHTS.W4c * 4);
  expect(w.W4b).toBe(0);
  expect(w.W1).toBe(BASE_WEIGHTS.W1);
});

it('has the score scales and one factor per wish level', () => {
  expect([HARD, GAP, WEEKEND_SHORT, BELOW_FPD]).toEqual([1e9, 1e7, 1e6, 1e5]);
  expect(LEVEL_MULT).toEqual([0, 0.25, 0.5, 1, 2, 4]);
});

it('the tiers keep their order', () => {
  // a broken hard must outweighs anything the generator might trade it for, and so does a gap
  expect(HARD / 2).toBeGreaterThan(GAP);
  // no wish, at its strongest level, buys a weekend shift
  expect(WEEKEND_SHORT).toBeGreaterThan(4 * Math.max(...Object.values(BASE_WEIGHTS)));
});

it('weighs the 3 wishes, and the default levels leave the base weights as they are', () => {
  const { wishLevels } = defaultSettings();
  expect(Object.keys(BASE_WEIGHTS).sort()).toEqual(['W1', 'W4b', 'W4c']);
  expect(Object.keys(BASE_WEIGHTS).sort()).toEqual(Object.keys(wishLevels).sort());
  expect(effectiveWeights(wishLevels)).toEqual(BASE_WEIGHTS);
});

it('turns each level into its factor: off, quarter, half, normal, double, four times', () => {
  const base = defaultSettings().wishLevels;
  const w4c = ([0, 1, 2, 3, 4, 5] as const).map(
    (level) => effectiveWeights({ ...base, W4c: level }).W4c,
  );
  expect(w4c).toEqual([0, 0.25, 0.5, 1, 2, 4].map((factor) => BASE_WEIGHTS.W4c * factor));
});
