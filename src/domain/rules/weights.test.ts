import { it, expect } from 'vitest';
import { OVERTIME_PER_HOUR, HARD, GAP, BELOW_FPD, WARNING } from './weights';

it('has the score scales and the cost of an hour of overtime', () => {
  expect([HARD, GAP, BELOW_FPD, WARNING, OVERTIME_PER_HOUR]).toEqual([1e9, 1e7, 1e5, 30, 10]);
});

it('the tiers keep their order', () => {
  // a broken hard must outweighs anything the generator might trade it for, and so does a gap
  expect(HARD / 2).toBeGreaterThan(GAP);
  // no warning buys an hour below FPD
  expect(BELOW_FPD).toBeGreaterThan(4 * Math.max(WARNING, OVERTIME_PER_HOUR));
});
