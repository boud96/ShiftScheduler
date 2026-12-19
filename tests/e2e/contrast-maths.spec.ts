import { test, expect } from '@playwright/test';
import { coloursIn, contrastRatio, luminance, over, parseColour } from './contrast';

// The maths of the contrast measure in contrast.ts, with no browser: what a colour is read as, and
// the ratios of WCAG. A colour that the measure cannot read has to stop it: taken for transparent
// or for black, it would let an unreadable text pass dark-mode.spec.ts unseen.

test('reads the colours that Chromium computes, with alpha and without', () => {
  expect(parseColour('rgb(255, 128, 0)')).toEqual([255, 128, 0, 1]);
  expect(parseColour('rgba(0, 0, 0, 0)')).toEqual([0, 0, 0, 0]);
  expect(parseColour('rgba(10, 20, 30, 0.5)')).toEqual([10, 20, 30, 0.5]);
});

test('refuses a colour that it cannot read, rather than taking it for another', () => {
  for (const value of [
    'oklch(0.85 0.02 250)',
    'lab(50 20 30)',
    'color(srgb 1 0 0)',
    '#ffffff',
    'transparent',
    'rgb(1 2 3)',
    '',
  ]) {
    expect(() => parseColour(value), value).toThrow();
  }
  expect(() => coloursIn('linear-gradient(oklch(0.9 0 0) 0px, rgb(0, 0, 0) 50%)')).toThrow();
});

test('finds every stop of a gradient, and no colour in none', () => {
  expect(coloursIn('none')).toEqual([]);
  expect(coloursIn('linear-gradient(rgb(255, 255, 255) 0px, rgba(0, 0, 0, 0.5) 50%)')).toEqual([
    [255, 255, 255, 1],
    [0, 0, 0, 0.5],
  ]);
});

test("gives WCAG's ratios: 21 for black on white, 1 for a colour on itself", () => {
  expect(luminance([255, 255, 255])).toBeCloseTo(1, 10);
  expect(luminance([0, 0, 0])).toBe(0);
  expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 10);
  expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 10);
  expect(contrastRatio([119, 119, 119], [119, 119, 119])).toBe(1);
  // #777 on white, a pair known to fall just short of 4.5:1
  expect(contrastRatio([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 2);
});

test('paints a colour over another by its alpha', () => {
  expect(over([0, 0, 0, 0.5], [255, 255, 255])).toEqual([127.5, 127.5, 127.5]);
  expect(over([10, 20, 30, 1], [255, 255, 255])).toEqual([10, 20, 30]);
  expect(over([10, 20, 30, 0], [1, 2, 3])).toEqual([1, 2, 3]);
});
