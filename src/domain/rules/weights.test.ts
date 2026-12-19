import { it, expect } from 'vitest';
import {
  effectiveWeights,
  BASE_WEIGHTS,
  LEVEL_MULT,
  HARD,
  GAP,
  BELOW_FPD,
  WARNING,
} from './weights';
import { defaultSettings } from '../defaults';

it('wish levels scale the base weights', () => {
  const w = effectiveWeights({ ...defaultSettings().wishLevels, W4b: 5, W1: 0 });
  expect(w.W4b).toBe(BASE_WEIGHTS.W4b * 4);
  expect(w.W1).toBe(0);
});

it('has the score scales and one factor per wish level', () => {
  expect([HARD, GAP, BELOW_FPD, WARNING]).toEqual([1e9, 1e7, 1e5, 30]);
  expect(LEVEL_MULT).toEqual([0, 0.25, 0.5, 1, 2, 4]);
});

it('the tiers keep their order', () => {
  // a broken hard must outweighs anything the generator might trade it for, and so does a gap
  expect(HARD / 2).toBeGreaterThan(GAP);
  // no warning, nor a wish at its strongest level, buys an hour below FPD
  expect(BELOW_FPD).toBeGreaterThan(4 * Math.max(WARNING, ...Object.values(BASE_WEIGHTS)));
});

it('weighs the 2 wishes, and the default levels leave the base weights as they are', () => {
  const { wishLevels } = defaultSettings();
  expect(Object.keys(BASE_WEIGHTS).sort()).toEqual(['W1', 'W4b']);
  expect(Object.keys(BASE_WEIGHTS).sort()).toEqual(Object.keys(wishLevels).sort());
  expect(effectiveWeights(wishLevels)).toEqual(BASE_WEIGHTS);
});

it('turns each level into its factor: off, quarter, half, normal, double, four times', () => {
  const base = defaultSettings().wishLevels;
  const w4b = ([0, 1, 2, 3, 4, 5] as const).map(
    (level) => effectiveWeights({ ...base, W4b: level }).W4b,
  );
  expect(w4b).toEqual([0, 0.25, 0.5, 1, 2, 4].map((factor) => BASE_WEIGHTS.W4b * factor));
});
