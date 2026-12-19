// The themes live in the palettes at the top of the style sheet: the light one on `:root`, and the
// dark one twice, for a system set to dark and for `Tmavý` on the switch. Every other rule takes
// its colours from them, so that switching a palette switches every colour on the page. A colour
// written into a rule would stay the same in both themes: light text on a light cell, say.
//
// jsdom does not load a style sheet, so these read it. tests/e2e/dark-mode.spec.ts shows the
// themes in a browser.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The style sheet without its comments, which may well name a colour. */
const css = readFileSync(join(import.meta.dirname, 'styles.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** The light palette: the first `:root` block. Later ones hold the page's font and its colours. */
const LIGHT = /:root\s*\{([^}]*)\}/;
// The dark palette is for the screen only. A browser prints without the backgrounds by default, so
// paper gets the light palette, as it did before there was a dark one.

/** The dark palette while the system asks for dark, unless the switch says `Světlý`. */
const SYSTEM_DARK =
  /@media\s+screen\s+and\s+\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme='light'\]\)\s*\{([^}]*)\}\s*\}/;
/** The dark palette for `Tmavý` on the switch, whatever the system asks for. */
const CHOSEN_DARK = /@media\s+screen\s*\{\s*:root\[data-theme='dark'\]\s*\{([^}]*)\}\s*\}/;

/** The declarations of a block, by property: `--bg: #fff;` is `{ '--bg': '#fff' }`. */
function declarations(pattern: RegExp): Record<string, string> {
  const body = pattern.exec(css)?.[1] ?? '';
  return Object.fromEntries(
    body
      .split(';')
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration !== '')
      .map((declaration) => {
        const colon = declaration.indexOf(':');
        return [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()];
      }),
  );
}

/** The variables that a palette defines, in order. */
const variables = (palette: Record<string, string>) =>
  Object.keys(palette)
    .filter((property) => property.startsWith('--'))
    .sort();

/** Everything but the palettes: the rules that use them. */
const rules = [LIGHT, SYSTEM_DARK, CHOSEN_DARK].reduce((text, pattern) => text.replace(pattern, ''), css);

/** Every `property: value` of the rules. */
const ruleDeclarations = [...rules.matchAll(/([\w-]+)\s*:\s*([^;{}]+)[;}]/g)].map(
  ([, property, value]) => `${property}: ${value.trim()}`,
);

// The colours that CSS knows by name. `transparent` and `currentColor` are not among them: they
// take no colour of their own.
const NAMED_COLOURS = new Set(
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet
  brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue
  darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange
  darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise
  darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen
  fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred
  indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
  lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen
  lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta
  maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue
  mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin
  navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
  paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple
  red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue
  slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet
  wheat white whitesmoke yellow yellowgreen

  accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas canvastext field
  fieldtext graytext highlight highlighttext linktext mark marktext selecteditem selecteditemtext
  visitedtext activeborder activecaption appworkspace buttonhighlight buttonshadow
  captiontext inactiveborder inactivecaption inactivecaptiontext infobackground infotext menu
  menutext scrollbar threeddarkshadow threedface threedhighlight threedlightshadow threedshadow
  window windowframe windowtext`.split(/\s+/),
);
// The second group are the colours of the system (`Canvas`, `GrayText`, …). They follow the
// browser's own light or dark, not the palette, so they could clash with the palette's surfaces.
// The old `Background` is left out: the word also names a property in `transition: background`.

/** Whether a value names a colour itself, rather than through a variable. */
function namesColour(value: string): boolean {
  if (/#[0-9a-f]{3,8}\b/i.test(value)) return true;
  if (/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(/i.test(value)) {
    return true;
  }
  return value
    .toLowerCase()
    .split(/[^a-z-]+/)
    .some((word) => NAMED_COLOURS.has(word));
}

describe('the palettes of the style sheet', () => {
  it('hold every colour: no other rule names one', () => {
    const coloured = ruleDeclarations.filter((declaration) =>
      namesColour(declaration.slice(declaration.indexOf(':') + 1)),
    );
    expect(coloured).toEqual([]);
  });

  it('are the only place that defines a variable', () => {
    // A variable defined in another rule would cover the palette's for all inside that rule.
    const defined = ruleDeclarations.filter((declaration) => declaration.startsWith('--'));
    expect(defined).toEqual([]);
  });

  it('define every variable that a rule uses', () => {
    const light = declarations(LIGHT);
    const used = [...new Set([...rules.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name))];
    expect(used.filter((name) => !(name in light))).toEqual([]);
  });

  it('give the dark of the system and the chosen Tmavý the same colours', () => {
    const systemDark = declarations(SYSTEM_DARK);
    expect(Object.keys(systemDark)).not.toHaveLength(0);
    expect(systemDark).toEqual(declarations(CHOSEN_DARK));
  });

  it('give every variable of the light palette a dark value, and define no other', () => {
    expect(variables(declarations(SYSTEM_DARK))).toEqual(variables(declarations(LIGHT)));
  });
});

// The contrast of the colours that the grid is made of, in each palette: WCAG's 4.5:1 for text, and
// 3:1 for large text (18 pt, or 14 pt in bold: 24 px, or about 18.7 px). Every text on the grid is
// small, 8 px in the corner markers and about 12 px in the cells, so 4.5:1 is what applies. The
// browser walk of tests/e2e/dark-mode.spec.ts measures the dark theme as the browser draws it;
// this reads the palettes, so that the light theme is held to the same bar.

/** The red, green and blue of `#rrggbb` or `#rgb`. */
function rgb(hex: string): [number, number, number] {
  const digits = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex)?.[1];
  if (digits === undefined) throw new Error(`Not a colour of three or six digits: "${hex}"`);
  const full = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
  return [0, 2, 4].map((k) => parseInt(full.slice(k, k + 2), 16)) as [number, number, number];
}

/** WCAG's relative luminance of a colour. */
function luminanceOf(hex: string): number {
  const [r, g, b] = rgb(hex).map((value) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG's contrast ratio of two colours. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The pairs of text and background of the grid: [text variable, background variable, ratio needed]. */
const GRID_PAIRS: [string, string, number][] = [
  ...['r1', 'r2', 'o20', 'o', 'n', 'r12', 'absence', 'nem', 'op'].map(
    (code): [string, string, number] => ['--text', `--code-${code}`, 4.5],
  ),
  ['--code-n12-text', '--code-n12', 4.5],
  ['--code-x', '--surface', 4.5],
  ['--code-x', '--weekend', 4.5],
  // The L, P and HO markers on --accent-strong, and the red ! on --must.
  ['--on-accent', '--accent-strong', 4.5],
  ['--on-accent', '--must', 4.5],
  // The note's window, and the button that folds a part of the screen.
  ['--text', '--raised', 4.5],
  ['--muted', '--surface', 4.5],
  ['--muted', '--bg', 4.5],
];

describe.each([
  ['light', LIGHT],
  ['dark', CHOSEN_DARK],
])('the contrast of the grid in the %s palette', (_, pattern) => {
  const palette = declarations(pattern);
  it.each(GRID_PAIRS)('of %s on %s is at least %s:1', (text, background, needed) => {
    expect(palette[text], text).toBeDefined();
    expect(palette[background], background).toBeDefined();
    expect(contrast(palette[text], palette[background])).toBeGreaterThanOrEqual(needed);
  });
});
