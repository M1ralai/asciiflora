// Palettes from colour theory. A palette is a ground, one hue and a harmony; everything else is calculated:
//  - hues live in OKLCH, where equal steps look equal. The harmony places the second, third and fourth hue around the wheel.
//  - shades bend towards blue and highlights towards yellow, as light does; colour is strongest in the middle of a ramp.
//  - lightness is never chosen. It is solved from a contrast ratio (WCAG 2) against the ground, so that a palette on night blue reads as well as one on paper.
//  - flowers come forward, foliage stays behind: leaves and stems get less contrast and less colour, and their green leans towards the main hue.
//  - the first two flower colours are kept apart for people who see red and green alike as well.
const rad = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
const parse = hex => [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
const print = rgb => '#' + rgb.map(v => Math.round(clamp(gam(clamp(v, 0, 1)), 0, 1) * 255).toString(16).padStart(2, '0')).join('');

function toRGB([L, C, H]) {                                                          // OKLCH -> linear sRGB, may lie outside of what a screen shows
  const a = C * Math.cos(H * rad), b = C * Math.sin(H * rad);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s];
}
function lab([r, g, b]) {
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
export const lch = hex => { const [L, a, b] = lab(parse(hex)); return [L, Math.hypot(a, b), (Math.atan2(b, a) / rad + 360) % 360]; };
/** The colour as strong as the screen can show it at this lightness: less chroma, same hue. */
const shows = c => c.every(v => v >= -.0005 && v <= 1.0005);
function fit(L, C, H) {
  let c = toRGB([L, C, H]);
  if (!shows(c)) { let lo = 0, hi = C; for (let i = 0; i < 11; i++) { const mid = (lo + hi) / 2; shows(toRGB([L, mid, H])) ? lo = mid : hi = mid; } c = toRGB([L, lo, H]); }
  return c.map(v => clamp(v, 0, 1));
}
const hexOf = (L, C, H) => print(fit(L, C, H));
const light = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b, ratio = (x, y) => (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
const luminance = hex => light(parse(hex));
/** WCAG 2 contrast ratio, 1 to 21 */
export const contrast = (a, b) => ratio(luminance(a), luminance(b));
/** How different two colours look (OKLab); see = 'all', or for red-green blindness 'protan' or 'deutan' (Machado et al. 2009) */
const SEEN = { protan: [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]], deutan: [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.01182, .04294, .968881]] };
export function distance(a, b, see = 'all') {
  const eye = hex => { const c = parse(hex); return lab(SEEN[see] ? SEEN[see].map(r => clamp(r[0] * c[0] + r[1] * c[1] + r[2] * c[2], 0, 1)) : c); }, p = eye(a), q = eye(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const apart = (a, b) => Math.min(...['all', 'protan', 'deutan'].map(s => distance(a, b, s)));

const isDark = ground => contrast(ground, '#ffffff') > contrast(ground, '#000000');
/** The most contrast this ground allows, in the direction the letters are set */
export const most = ground => contrast(ground, isDark(ground) ? '#ffffff' : '#000000');
/** The colour of this hue whose contrast to the ground is `want`. */
function solve(ground, C, H, want) {
  const up = isDark(ground), g = lch(ground)[0], under = luminance(ground);
  let lo = up ? g : 0, hi = up ? 1 : g;
  for (let i = 0; i < 13; i++) { const L = (lo + hi) / 2, far = ratio(light(fit(L, C, H)), under) >= want; far === up ? hi = L : lo = L; }
  return hexOf(up ? hi : lo, C, H);
}
/** The same colour, only as light or as dark as it has to be for this contrast. */
export const lifted = (hex, ground, want) => { const [, C, H] = lch(hex); return solve(ground, C, H, want); };
const turn = (h, to, by) => { const d = ((to - h + 540) % 360) - 180; return (h + clamp(d, -by, by) + 360) % 360; };

/* Where the stops of a ramp lie between no contrast (0) and the most the ground allows (1), on a logarithmic scale like the eye's.
   Thin letters cover only part of the ground and look fainter than a full surface. On a dark ground that asks for more light, on paper for more
   colour: an ink that is too dark only looks grey.
   Light letters on dark: shade, body, highlight. Ink on paper: the same three, but the shade is the part that stands out. */
const STOPS = {
  dark: { first: [.42, .74, .92], next: [.40, .70, .89], quiet: [.27, .60], stem: [.32, .66], mote: [.46, .84], any: [.30, .70, .90], text: .80 },
  light: { first: [.74, .60, .46], next: [.74, .59, .45], quiet: [.74, .50], stem: [.76, .54], mote: [.68, .50], any: [.78, .60, .46], text: .86 },
};
function ramp(ground, C, H, stops, shift = 0) {
  const dark = isDark(ground), top = most(ground), n = stops.length;
  if (n === 3 && C > .05) {                                                          // every hue is strongest at its own lightness: go there, as far as contrast lets us
    const strength = d => lch(solve(ground, C, H, top ** clamp(stops[1] + shift + d, .1, .97)))[1];
    let most_ = strength(0) + .004;
    for (const d of [-.04, .04, -.08, .08]) if (strength(d) > most_) { most_ = strength(d) + .004; stops = stops.map(f => f + d); break; }
  }
  return stops.map((f, i) => {
    const t = n === 1 ? .5 : i / (n - 1), hue = turn(turn(H, 265, 16 * (1 - t) * (1 - t)), 95, 14 * t * t), c = C * (dark ? [.8, 1, .62] : [1, 1, 1])[Math.round(t * 2)];
    return solve(ground, c, hue, top ** clamp(f + shift, .1, .97));
  });
}

/** Degrees around the wheel from the main colour to the second, third and fourth. */
export const HARMONIES = { mono: [0, 0, 0], analogous: [38, -34, 72], complementary: [180, 28, 208], split: [152, 208, 24], triadic: [120, 240, 60], square: [90, 180, 270] };

/** -> look for a piece: { name, ground, text, materials } plus accents, the four flower ramps */
export function build({ ground, hue, chroma = .14, harmony = 'complementary', flip = false }) {
  const dark = isDark(ground), K = STOPS[dark ? 'dark' : 'light'], turns = HARMONIES[harmony].map(d => (hue + (flip ? -d : d) + 360) % 360), mono = harmony === 'mono';
  const first = ramp(ground, chroma, hue, K.first);
  const pick = (h, c, taken, stops) => {                                             // move it a little around the wheel, then lighter or darker, until it differs from what is there
    let best, far = -1;
    for (const shift of dark ? [0, -.05, .05, -.10, .08, -.15, -.2, -.25] : [0, .05, -.05, .10, .15, -.08, .2, .25]) for (const nudge of mono ? [0] : [0, 14, -14, 26, -26]) {
      if (far >= .10) break;
      const r = ramp(ground, c, h + nudge, stops, shift), d = Math.min(...taken.map(t => apart(t[1], r[1])));
      if (d > far + .004) { best = r; far = d; }
    }
    return best;
  };
  const second = pick(turns[0], mono ? chroma * .45 : chroma, [first], K.next), third = pick(turns[1], mono ? chroma * .8 : chroma * .95, [first, second], K.next), fourth = pick(turns[2], mono ? chroma * .2 : chroma * .85, [first, second, third], K.next);
  const green = mono ? hue : turn(145, hue, 42), quiet = mono ? chroma * .5 : Math.min(.09, chroma * .65), warm = mono ? hue : turn(turns[0], 85, 60);
  return {
    name: dark ? 'nocturne' : 'herbarium', ground, text: ramp(ground, .02, hue, [K.text])[0],
    materials: {
      default: ramp(ground, chroma * .35, hue, K.any), petal: first, petal_alt: second, core: ramp(ground, mono ? chroma * .6 : Math.max(.08, chroma * .8), warm, K.any), stem: ramp(ground, quiet, green, K.stem), leaf: ramp(ground, quiet, green, K.quiet),
      wing: third, wing_alt: fourth, body: ramp(ground, chroma * .25, hue, K.quiet), mote: ramp(ground, mono ? chroma * .5 : Math.max(.07, chroma * .7), warm, K.mote),
    },
  };
}

/** A ground from lightness, chroma, hue */
const on = (L, C, H) => hexOf(L, C, H);
const P = (title, ground, hue, chroma, harmony, flip) => ({ title, hue, chroma: chroma < .08 ? chroma : +(chroma * 1.25).toFixed(3), harmony, flip: !!flip, ground: on(...ground) });
export const PALETTES = {
  Night: [
    P('Midnight rose', [.17, .035, 285], 8, .15, 'complementary'), P('Peach and ink', [.18, .04, 262], 48, .13, 'complementary'), P('Iris', [.16, .045, 300], 300, .15, 'analogous'), P('Marigold', [.17, .03, 262], 75, .15, 'split'),
    P('Lagoon', [.18, .035, 215], 195, .11, 'split'), P('Ember', [.16, .035, 25], 38, .17, 'analogous'), P('Jade', [.17, .03, 170], 165, .11, 'complementary'), P('Orchid', [.17, .04, 325], 335, .17, 'triadic'),
    P('Moonstone', [.17, .015, 255], 250, .04, 'mono'), P('Candlelight', [.16, .02, 60], 80, .10, 'mono'), P('Cherry cola', [.16, .04, 12], 20, .18, 'split', true), P('Aurora', [.16, .03, 230], 155, .14, 'triadic'),
  ],
  Paper: [
    P('Pressed rose', [.95, .012, 80], 12, .13, 'complementary'), P('Tulip market', [.955, .012, 75], 32, .17, 'complementary'), P('Blue china', [.96, .006, 240], 262, .14, 'mono'), P('Lilac letter', [.95, .012, 310], 300, .13, 'split'),
    P('Olive grove', [.95, .018, 100], 125, .10, 'complementary'), P('Apricot', [.95, .02, 70], 52, .14, 'split', true), P('Sea glass', [.955, .012, 180], 195, .10, 'complementary'), P('Berry jam', [.95, .012, 20], 355, .16, 'analogous'),
    P('Saffron', [.96, .016, 90], 70, .14, 'triadic'), P('Pencil', [.94, .004, 90], 260, .012, 'mono'), P('Violet ink', [.95, .012, 85], 285, .16, 'complementary'), P('Forest floor', [.94, .018, 95], 150, .09, 'split'),
  ],
  Colour: [
    P('Sun print', [.32, .075, 245], 230, .06, 'mono'), P('Bordeaux', [.27, .09, 15], 25, .13, 'analogous'), P('Bottle green', [.29, .055, 160], 20, .13, 'complementary'), P('Aubergine', [.27, .08, 320], 350, .14, 'triadic'),
    P('Petrol', [.31, .055, 215], 55, .14, 'complementary'), P('Royal', [.29, .13, 270], 85, .13, 'split'), P('Rust', [.31, .08, 40], 70, .13, 'split', true), P('Moss', [.31, .05, 125], 95, .12, 'analogous'),
    P('Blush', [.90, .045, 10], 10, .16, 'complementary'), P('Butter', [.94, .07, 95], 30, .17, 'triadic'), P('Mint', [.92, .05, 165], 350, .15, 'complementary'), P('Sky', [.90, .045, 235], 30, .17, 'complementary'),
    P('Lavender', [.89, .05, 300], 290, .16, 'split'), P('Peach fuzz', [.90, .06, 60], 25, .17, 'split'),
  ],
};
/** One nobody has seen before. The rules are the same, so it reads just as well. */
export function surprise(rnd = Math.random) {
  let p, tries = 0;
  do p = anything(rnd); while (tries++ < 8 && twins(build(p).materials));                // not every hue and ground allow two colours that everybody can tell apart
  return p;
}
const twins = m => apart(m.petal[1], m.petal_alt[1]) < .085;
function anything(rnd) {
  const hue = rnd() * 360, names = Object.keys(HARMONIES), kind = rnd(), other = (hue + (rnd() < .5 ? 0 : 180) + rnd() * 50 - 25 + 360) % 360;
  const ground = kind < .4 ? on(.16 + rnd() * .03, .015 + rnd() * .03, other) : kind < .7 ? on(.94 + rnd() * .02, .006 + rnd() * .012, other) : rnd() < .6 ? on(.27 + rnd() * .05, .05 + rnd() * .04, other) : on(.90 + rnd() * .03, .04 + rnd() * .025, other);
  return { ground, hue, chroma: .13 + rnd() * .08, harmony: names[Math.floor(rnd() * names.length)], flip: rnd() < .5 };
}
/** The same colours for another ground: hues stay, lightness is solved again. */
export function refit(materials, ground) {
  const K = STOPS[isDark(ground) ? 'dark' : 'light'], kind = { petal: K.first, stem: K.stem, leaf: K.quiet, body: K.quiet, mote: K.mote, default: K.any }, out = {};
  for (const [m, stops] of Object.entries(materials)) {
    const [, C, H] = lch(stops[Math.floor((stops.length - 1) / 2)]);
    out[m] = ramp(ground, Math.max(C, ...stops.map(s => lch(s)[1])), H, kind[m] || K.next);
  }
  return { name: isDark(ground) ? 'nocturne' : 'herbarium', ground, text: ramp(ground, .02, lch(ground)[2], [K.text])[0], materials: out };
}
/** What can be read and what cannot: the strongest stop of a ramp and the words, against the ground. */
export function legibility({ ground, text, materials }) {
  const best = m => Math.max(...(materials[m] || materials.default).map(c => contrast(c, ground)));
  return { words: contrast(text, ground), flowers: Math.min(best('petal'), best('petal_alt')), leaves: Math.min(best('leaf'), best('stem')) };
}

// ---------- making a piece follow its palette ----------
/** Colours given to single things make way for the palette. Flowers that differed go on to differ: they get its four colours in turn. */
export function conform(piece, { materials }) {
  const accents = [materials.petal, materials.petal_alt, materials.wing, materials.wing_alt], seen = new Map(), dull = [materials.body[0], materials.body.at(-1)];
  const accent = stops => { const k = JSON.stringify(stops); if (!seen.has(k)) seen.set(k, accents[seen.size % accents.length]); return [...seen.get(k)]; };
  const own = { flower: ['petal', 'petal_alt'], petals: ['petal', 'petal_alt'] };
  const visit = (x, type, event) => {
    if (!x || typeof x !== 'object') return;
    type = x.type || type;
    if (x.colors) {
      const keep = {};
      for (const [m, stops] of Object.entries(x.colors)) {
        if (event) keep[m] = Math.max(...stops.map(s => lch(s)[1])) < .05 ? [...dull] : accent(stops);          // wilting stays dull, a change of colour stays a change
        else if (own[type]?.includes(m)) keep[m] = accent(stops);
      }
      Object.keys(keep).length ? x.colors = keep : delete x.colors;
    }
    for (const y of x.each || []) visit(y, type);
    for (const e of x.then || []) { visit(e, type, true); if (e.into) visit(e.into, type); }
  };
  for (const a of piece.actor || []) visit(a);
  return piece;
}
