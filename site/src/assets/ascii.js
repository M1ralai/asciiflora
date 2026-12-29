// Any picture -> a picture set in type, in the colours of a palette. It shares the typesetting with the flowers, but knows nothing about them.
import { SETS, Typesetter, blur, rgb } from './engine/core.js';
import facts from './engine/facts.js';

Object.assign(SETS, facts.sets);

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, gray = (d, i) => (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255;

/** What a few pictures of a film have in common: its darkest and lightest tone, its main hue, and whether the background is bright. */
export function measure(frames, w, h) {
  const tones = new Uint32Array(256), hues = new Float64Array(36), rim = Math.round(w * .08); let edge = 0, n = 0;
  for (const d of frames) for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) {
    const i = 4 * (y * w + x), v = gray(d, i); tones[Math.min(255, v * 256 | 0)]++;
    const [H, C] = hue(d[i], d[i + 1], d[i + 2]); hues[Math.floor(H / 10) % 36] += C;
    if (x < rim || x >= w - rim || y < rim) { edge += v; n++; }
  }
  const all = tones.reduce((a, b) => a + b, 0), at = q => { let s = 0; for (let i = 0; i < 256; i++) { s += tones[i]; if (s >= all * q) return i / 255; } return 1; };
  let lo = at(.02), hi = at(.98); if (hi - lo < .25) { const m = (hi + lo) / 2; lo = Math.max(0, m - .125); hi = Math.min(1, m + .125); }
  let best = 0, sum = -1; for (let i = 0; i < 36; i++) { const s = hues[(i + 35) % 36] + hues[i] + hues[(i + 1) % 36]; if (s > sum) { sum = s; best = i; } }
  return { lo, hi, middle: clamp((at(.5) - lo) / (hi - lo), .05, .95), hue: best * 10 + 5, bright: edge / n > .55 };
}
function hue(r, g, b) { const hi = Math.max(r, g, b), c = hi - Math.min(r, g, b); if (!c) return [0, 0]; const h = hi === r ? (g - b) / c : hi === g ? 2 + (b - r) / c : 4 + (r - g) / c; return [(h * 60 + 360) % 360, c / 255]; }

/** set: a character set or 'text:your words '. cell: [w, h] of a character, even. look: { ground, dark, main: [colours], other: [colours] }
    detail: how much small differences are brought out. empty: how much of the background stays free. own: 0 palette .. 1 colours of the film. swap: dense where it would be empty */
export class Ascii {
  constructor(o, measured) {
    this.o = o = { cell: [8, 12], set: 'engraving', detail: .8, empty: .14, bright: 0, own: 0, swap: false, font: 'mono-bold', wash: .3, ...o }; this.m = measured;
    this.type = new Typesetter(o.W, o.H, o.cell, { default: o.set }, { structure: .9, edge: 'type', folds: false, mix: .42, variation: .04, font: o.font }, 3);
    [this.w, this.h] = this.type.sub; this.main = o.look.main.map(rgb); this.other = (o.look.other || o.look.main).map(rgb); this.paper = rgb(o.look.ground);
    // the middle tone of the film goes to the middle of the scale, but only part of the way: a night scene should stay one
    this.gamma = clamp(Math.log(.5) / Math.log(this.m.middle), .55, 1.8) ** .6 * 2 ** -o.bright;
  }
  /** How light every spot is, between the darkest and the brightest tone of the film. */
  tone(d) { const { o, m } = this, v = new Float32Array(this.w * this.h); for (let i = 0; i < v.length; i++) v[i] = clamp((gray(d, 4 * i) * (1 - .5 * o.own) + Math.max(d[4 * i], d[4 * i + 1], d[4 * i + 2]) / 510 * o.own - m.lo) / (m.hi - m.lo), 0, 1) ** this.gamma; return v; }
  /** rgba of w x h pixels -> RGBA of W x H. last: the picture before it; a little of its light stays, so that characters do not flicker. Nothing is
      remembered, so many threads can share one film. */
  frame(d, last = null) {
    const { w, h, o, m, main, other, paper } = this, n = w * h, v = this.tone(d), density = new Float32Array(n), colour = new Float32Array(3 * n), cover = new Float32Array(n), dense = o.look.dark !== o.swap;
    if (last) { const b = this.tone(last); for (let i = 0; i < n; i++) v[i] += (b[i] - v[i]) * Math.max(0, .45 - 3 * Math.abs(b[i] - v[i])); }
    const wide = blur(v, h, w, 1, Math.round(w / 22)), near = blur(v, h, w, 1, 2);
    for (let i = 0; i < n; i++) { const x = clamp(v[i] + o.detail * ((v[i] - wide[i]) * .55 + (v[i] - near[i]) * 1.1), 0, 1); v[i] = x; density[i] = dense ? x : 1 - x; }
    const calm = blur(density, h, w, 1, 1), scale = 1 / (1 - o.empty * .8);
    for (let i = 0; i < n; i++) {
      if (calm[i] < o.empty) continue;
      cover[i] = 1; density[i] = clamp((density[i] - o.empty * .8) * scale, 0, 1) ** .9;
      const q = 4 * i, [H, C] = hue(d[q], d[q + 1], d[q + 2]), far = Math.abs((H - m.hue + 540) % 360 - 180), ramp = C > .16 && far > 75 ? other : main, t = o.swap ? 1 - v[i] : v[i], x = (o.look.dark ? .22 + .78 * t ** .75 : t) * (ramp.length - 1), k = Math.min(x | 0, Math.max(0, ramp.length - 2)), a = ramp[k], b = ramp[Math.min(k + 1, ramp.length - 1)];
      for (let c = 0; c < 3; c++) { let s = a[c] + (b[c] - a[c]) * (x - k); if (o.own) { const f = clamp((d[q + c] / 255 - m.lo) / (m.hi - m.lo), 0, 1), y = o.look.dark ? .16 + .84 * f ** .7 : .7 * f; s += (y - s) * o.own; } colour[3 * i + c] = s; }
    }
    const { W, H } = o, { ink, paint, characters } = this.type.set(density, colour, { cover, mat: new Int16Array(n), line: new Float32Array(n) }, ['default'], 1), out = new Uint8ClampedArray(W * H * 4); this.characters = characters;
    // a faint continuous tone under the type, so that large areas have a body: soft, never in the shape of the grid
    const soft = new Float32Array(4 * n); for (let i = 0; i < n; i++) { const k = density[i] * cover[i]; soft[4 * i] = colour[3 * i] * k; soft[4 * i + 1] = colour[3 * i + 1] * k; soft[4 * i + 2] = colour[3 * i + 2] * k; soft[4 * i + 3] = k; }
    const under = blur(soft, h, w, 4, 2);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const k = Math.min(ink[i] * 1.35, 1), q = 4 * ((y >> 1) * w + (x >> 1)), u = under[q + 3] * o.wash; for (let c = 0; c < 3; c++) { const g = paper[c] * (1 - u) + under[q + c] * o.wash; out[4 * i + c] = 255 * (g + (paint[3 * i + c] - g) * k); } out[4 * i + 3] = 255; }
    return out;
  }
}
