// What dark-mode.spec.ts measures: the contrast of the texts on the page. The page hands over the
// colours that the browser computed, as text, and they are read and measured here, in one place.
// This file is no spec: its name does not end in `.spec.ts`, so Playwright does not run it.
import type { Page } from '@playwright/test';

export type Rgb = [number, number, number];
export type Rgba = [number, number, number, number];

/** A colour as Chromium computes one in sRGB: `rgb(1, 2, 3)` or `rgba(1, 2, 3, 0.5)`. */
const RGB = /^rgba?\((\d+(?:\.\d+)?), (\d+(?:\.\d+)?), (\d+(?:\.\d+)?)(?:, (\d+(?:\.\d+)?))?\)$/;

/** The functions of CSS that give a colour: only `rgb` and `rgba` are read here. */
const COLOUR_FUNCTION = /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/g;

/**
 * Reads a colour that the browser computed. It throws for anything else, such as a colour in
 * `oklch()` that a palette may come to use: a colour that cannot be read must fail the measure,
 * not pass it unseen.
 */
export function parseColour(value: string): Rgba {
  const match = RGB.exec(value.trim());
  if (match === null) throw new Error(`Not a colour that the measure reads: "${value}"`);
  const [r, g, b, a = '1'] = match.slice(1);
  return [Number(r), Number(g), Number(b), Number(a)];
}

/**
 * Every colour in a computed value, such as the stops of a gradient: none in `none`. It throws
 * for a colour that `parseColour` cannot read.
 */
export function coloursIn(value: string): Rgba[] {
  for (const [, name] of value.matchAll(COLOUR_FUNCTION)) {
    if (name !== 'rgb' && name !== 'rgba') {
      throw new Error(`Not a colour that the measure reads, in "${value}"`);
    }
  }
  return [...value.matchAll(/rgba?\([^)]*\)/g)].map(([colour]) => parseColour(colour));
}

/** `top` painted over `under`, with the alpha of `top`. */
export function over(top: Rgba, under: Rgb): Rgb {
  return [
    top[0] * top[3] + under[0] * (1 - top[3]),
    top[1] * top[3] + under[1] * (1 - top[3]),
    top[2] * top[3] + under[2] * (1 - top[3]),
  ];
}

/** WCAG's relative luminance: 0 for black, 1 for white. */
export function luminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG's contrast ratio of two colours, from 1 (the same) to 21 (black and white). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** A text that reads below what WCAG AA asks of it. */
export interface LowContrast {
  /** The element, as `tag.class "its text"`. */
  where: string;
  ratio: number;
  needed: number;
}

/** One element of the chain from the page's root to a text, as the browser computed it. */
interface Layer {
  background: string;
  image: string;
  opacity: string;
}

/** A text on the page, as the page hands it over to be measured. */
interface Sample {
  /** The element, as `tag.class "its text"`. */
  where: string;
  text: string;
  /** The colour of the text: of the placeholder, in an empty box. */
  colour: string;
  /**
   * The elements from the page's root to the one that holds the text, the outermost first, as
   * indices of the layers that the page hands over beside the samples: each element once.
   */
  chain: number[];
  fontSize: number;
  fontWeight: number;
  /** Whether it is in one of the cells that are faded on purpose. */
  faded: boolean;
}

/**
 * A text that is drawn as an emoji, in colours of its own and not in the colour of the text: what
 * has an emoji presentation (📌, 📋), or asks for one. A symbol such as ▶ is drawn as text, in the
 * colour of the text, and is measured.
 */
const EMOJI = /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}️|[‍\s])+$/u;

/**
 * The colour of one pixel of the element at the end of `chain`: of its text when `text` is given,
 * of its background otherwise. From the outermost element in, each paints its background over what
 * is under it, then `stops[i]` over that when element i has stripes, and its opacity fades all
 * that it paints, its descendants and the text included.
 */
function pixel(chain: Layer[], text: Rgba | null, stops: (Rgba | null)[]): Rgb {
  const paint = (i: number, under: Rgb): Rgb => {
    let inner = over(parseColour(chain[i].background), under);
    const stop = stops[i];
    if (stop) inner = over(stop, inner);
    if (i + 1 < chain.length) inner = paint(i + 1, inner);
    else if (text) inner = over(text, inner);
    return over([...inner, Number(chain[i].opacity)], under);
  };
  return paint(0, [255, 255, 255]);
}

/**
 * The texts on the page that are shown and read below WCAG AA: 4.5:1, and 3:1 for large text, and
 * how many texts were measured. The previous month's days and the days a person is not in the team
 * are faded on purpose: 3:1 for them. Disabled controls and emoji are left out, as WCAG leaves them
 * out. So is what the browser draws by itself inside a box, such as the `--:--` of an empty time
 * box: no style tells its colour. A `filter` is not followed either, so the pointer should be away
 * from the cells it lightens.
 *
 * Each text is measured against what is really behind it: the backgrounds of all the elements
 * around it, one over the other, the stripes of a striped background each in turn, and every
 * opacity on the way, which fades the text and its background alike.
 */
export async function lowContrast(page: Page): Promise<{ low: LowContrast[]; measured: number }> {
  const shown = await page.evaluate(() => {
    const layers: Layer[] = [];
    const indices = new Map<Element, number>();
    /** The index of the element's layer in `layers`, which holds each element once. */
    const layerOf = (e: Element): number => {
      let index = indices.get(e);
      if (index === undefined) {
        const s = getComputedStyle(e);
        index = layers.length;
        const { backgroundColor: background, backgroundImage: image, opacity } = s;
        layers.push({ background, image, opacity });
        indices.set(e, index);
      }
      return index;
    };
    const found: Sample[] = [];
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (element instanceof HTMLOptionElement) continue; // drawn by the select, not the page
      const style = getComputedStyle(element);
      let text: string;
      let colour = style.color;
      if (element instanceof HTMLSelectElement) {
        text = element.selectedOptions[0]?.textContent ?? '';
      } else if (
        (element instanceof HTMLInputElement && !['checkbox', 'radio'].includes(element.type)) ||
        element instanceof HTMLTextAreaElement
      ) {
        text = element.value || element.placeholder;
        if (!element.value) colour = getComputedStyle(element, '::placeholder').color;
      } else {
        text = [...element.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent)
          .join('')
          .trim();
      }
      if (!text) continue;
      if (!element.checkVisibility() || style.visibility !== 'visible') continue;
      if (element.closest(':disabled, [aria-disabled="true"]')) continue;

      const chain: number[] = [];
      for (let e: Element | null = element; e; e = e.parentElement) chain.unshift(layerOf(e));
      const name = [element.tagName.toLowerCase(), ...element.classList].join('.');
      found.push({
        where: `${name} "${text.slice(0, 40)}"`,
        text,
        colour,
        chain,
        fontSize: parseFloat(style.fontSize),
        fontWeight: Number(style.fontWeight),
        faded: element.closest('.tail, .inactive') !== null,
      });
    }
    return { layers, samples: found };
  });

  const low: LowContrast[] = [];
  let measured = 0;
  for (const sample of shown.samples) {
    if (EMOJI.test(sample.text)) continue;
    measured++;
    const chain = sample.chain.map((index) => shown.layers[index]);
    let worst: number;
    try {
      const text = parseColour(sample.colour);
      // A striped background is measured with each of its stripes, and the worst one counts.
      const striped = chain.findIndex((layer) => coloursIn(layer.image).length > 0);
      const stopSets: (Rgba | null)[][] =
        striped < 0
          ? [chain.map(() => null)]
          : coloursIn(chain[striped].image).map((stop) =>
              chain.map((_, i) => (i === striped ? stop : null)),
            );
      worst = Math.min(
        ...stopSets.map((stops) =>
          contrastRatio(pixel(chain, text, stops), pixel(chain, null, stops)),
        ),
      );
    } catch (e) {
      throw new Error(`${sample.where}: ${(e as Error).message}`);
    }
    const large = sample.fontSize >= 24 || (sample.fontSize >= 18.66 && sample.fontWeight >= 700);
    const needed = large || sample.faded ? 3 : 4.5;
    if (!(worst >= needed)) low.push({ where: sample.where, ratio: +worst.toFixed(2), needed });
  }
  return { low, measured };
}

/**
 * The contrast of two colours of the palette, `text` on `background`, as the page computes them
 * now. For the states that a spec cannot easily bring about: a file saved, a failed open. It
 * throws for a name the palette does not have, and for a background that is not opaque: there is
 * nothing to measure then.
 */
export async function paletteContrast(
  page: Page,
  text: string,
  background: string,
): Promise<number> {
  const computed = await page.evaluate(
    ([text, background]) => {
      const root = getComputedStyle(document.documentElement);
      const missing = [text, background].filter(
        (name) => root.getPropertyValue(name).trim() === '',
      );
      const probe = document.createElement('div');
      probe.style.color = `var(${text})`;
      probe.style.background = `var(${background})`;
      document.body.append(probe);
      const style = getComputedStyle(probe);
      const colours = { text: style.color, background: style.backgroundColor };
      probe.remove();
      return { missing, ...colours };
    },
    [text, background],
  );
  if (computed.missing.length > 0) {
    throw new Error(`Not in the palette: ${computed.missing.join(', ')}`);
  }
  const [r, g, b, a] = parseColour(computed.background);
  if (a !== 1) throw new Error(`${background} is not opaque: "${computed.background}"`);
  return contrastRatio(over(parseColour(computed.text), [r, g, b]), [r, g, b]);
}
