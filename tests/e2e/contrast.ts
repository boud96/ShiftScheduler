// What dark-mode.spec.ts measures: the contrast of the texts on the page, computed in the page
// from the styles that the browser applied. This file is no spec: its name does not end in
// `.spec.ts`, so Playwright does not run it.
import type { Page } from '@playwright/test';

/** A text that reads below what WCAG AA asks of it. */
export interface LowContrast {
  /** The element, as `tag.class "its text"`. */
  where: string;
  ratio: number;
  needed: number;
}

/**
 * The texts on the page that are shown and read below WCAG AA: 4.5:1, and 3:1 for large text. The
 * previous month's days and the days a person is not in the team are faded on purpose: 3:1 for
 * them. Disabled controls and emoji are left out, as WCAG leaves them out. So is what the browser
 * draws by itself inside a box, such as the `--:--` of an empty time box: no style tells its colour.
 * A `filter` is not followed either, so the pointer should be away from the cells it lightens.
 *
 * Each text is measured against what is really behind it: the backgrounds of all the elements
 * around it, one over the other, the stripes of a striped background each in turn, and every
 * opacity on the way, which fades the text and its background alike.
 */
export function lowContrast(page: Page): Promise<LowContrast[]> {
  return page.evaluate(() => {
    type Rgb = [number, number, number];
    type Rgba = [number, number, number, number];

    /** Every colour in a computed value: one in a colour, the stops in a gradient. */
    const colours = (value: string): Rgba[] =>
      [...value.matchAll(/rgba?\(([^)]*)\)/g)].map(([, inner]) => {
        const [r, g, b, a = 1] = inner.split(/[\s,/]+/).filter(Boolean).map(Number);
        return [r, g, b, a];
      });
    const over = (top: Rgba, under: Rgb): Rgb => [
      top[0] * top[3] + under[0] * (1 - top[3]),
      top[1] * top[3] + under[1] * (1 - top[3]),
      top[2] * top[3] + under[2] * (1 - top[3]),
    ];
    const channel = (value: number) => {
      const s = value / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const luminance = ([r, g, b]: Rgb) =>
      0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    const ratio = (a: Rgb, b: Rgb) => {
      const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (light + 0.05) / (dark + 0.05);
    };

    /**
     * The colour of one pixel of `chain`'s last element: of its text when `text` is given, of its
     * background otherwise. From the outermost element in, each paints its background over what is
     * under it, `stops[i]` over that when element i has stripes, and its opacity fades all that it
     * paints, its descendants and the text included.
     */
    const pixel = (chain: Element[], text: Rgba | null, stops: (Rgba | null)[]): Rgb => {
      const paint = (i: number, under: Rgb): Rgb => {
        const style = getComputedStyle(chain[i]);
        let inner = over(colours(style.backgroundColor)[0] ?? [0, 0, 0, 0], under);
        const stop = stops[i];
        if (stop) inner = over(stop, inner);
        if (i + 1 < chain.length) inner = paint(i + 1, inner);
        else if (text) inner = over(text, inner);
        return over([...inner, Number(style.opacity)], under);
      };
      return paint(0, [255, 255, 255]);
    };

    const emoji = /^[\p{Extended_Pictographic}️‍\s]+$/u;
    const found: { where: string; ratio: number; needed: number }[] = [];

    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (element instanceof HTMLOptionElement) continue; // drawn by the select, not the page
      const style = getComputedStyle(element);
      let text: string;
      let colour = colours(style.color)[0];
      if (element instanceof HTMLSelectElement) {
        text = element.selectedOptions[0]?.textContent ?? '';
      } else if (
        (element instanceof HTMLInputElement && !['checkbox', 'radio'].includes(element.type)) ||
        element instanceof HTMLTextAreaElement
      ) {
        text = element.value || element.placeholder;
        if (!element.value) colour = colours(getComputedStyle(element, '::placeholder').color)[0];
      } else {
        text = [...element.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent)
          .join('')
          .trim();
      }
      if (!text || emoji.test(text)) continue;
      if (!element.checkVisibility() || style.visibility !== 'visible') continue;
      if (element.closest(':disabled, [aria-disabled="true"]')) continue;

      const chain: Element[] = [];
      for (let e: Element | null = element; e; e = e.parentElement) chain.unshift(e);
      // A striped background is measured with each of its stripes, and the worst one counts.
      const striped = chain.findIndex((e) => colours(getComputedStyle(e).backgroundImage).length);
      const stopSets: (Rgba | null)[][] =
        striped < 0
          ? [chain.map(() => null)]
          : colours(getComputedStyle(chain[striped]).backgroundImage).map((stop) =>
              chain.map((_, i) => (i === striped ? stop : null)),
            );
      const worst = Math.min(
        ...stopSets.map((stops) => ratio(pixel(chain, colour, stops), pixel(chain, null, stops))),
      );

      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const faded = element.closest('.tail, .inactive') !== null;
      const needed = large || faded ? 3 : 4.5;
      if (worst < needed) {
        const name = [element.tagName.toLowerCase(), ...element.classList].join('.');
        found.push({ where: `${name} "${text.slice(0, 40)}"`, ratio: +worst.toFixed(2), needed });
      }
    }
    return found;
  });
}

/**
 * The contrast of two colours of the palette, `text` on `background`, as the page computes them
 * now. For the states that a spec cannot easily bring about: a file saved, a failed open.
 */
export function paletteContrast(page: Page, text: string, background: string): Promise<number> {
  return page.evaluate(
    ([text, background]) => {
      const probe = document.createElement('div');
      probe.style.color = `var(${text})`;
      probe.style.background = `var(${background})`;
      document.body.append(probe);
      const style = getComputedStyle(probe);
      const rgb = (value: string) =>
        (/rgba?\(([^)]*)\)/.exec(value)?.[1] ?? '').split(/[\s,/]+/).slice(0, 3).map(Number);
      const [fg, bg] = [rgb(style.color), rgb(style.backgroundColor)];
      probe.remove();
      const channel = (value: number) => {
        const s = value / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      const luminance = ([r, g, b]: number[]) =>
        0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      const [light, dark] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
      return (light + 0.05) / (dark + 0.05);
    },
    [text, background],
  );
}
