// A small drawing board in shades of grey, for cards and for words as a mask. It answers to the names that Pillow uses.
import { NA } from './nd.js';
import { KW, def } from './py.js';
import { font } from './font.js';

export class Img {
  constructor(w, h, a) { this.w = w; this.h = h; this.a = a || new Uint8ClampedArray(w * h); }
  get size() { return [this.w, this.h]; }
  array() { return new NA(Float32Array.from(this.a), [this.h, this.w], 'f4'); }
  crop([x0, y0, x1, y1]) { const o = new Img(x1 - x0, y1 - y0); for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { const X = x + x0, Y = y + y0; if (X >= 0 && X < this.w && Y >= 0 && Y < this.h) o.a[y * o.w + x] = this.a[Y * this.w + X]; } return o; }
  paste(im, at = [0, 0]) { for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) { const X = x + at[0], Y = y + at[1]; if (X >= 0 && X < this.w && Y >= 0 && Y < this.h) this.a[Y * this.w + X] = im.a[y * im.w + x]; } }
  rotate(deg) { if (deg !== 180) throw new Error('only half turns'); return new Img(this.w, this.h, this.a.slice().reverse()); }
  resize([w, h]) { return new Img(w, h, Uint8ClampedArray.from(scaled(this.a, this.w, this.h, w, h, BOX, .5), v => Math.round(v))); }
}
const BOX = x => x > -.5 && x <= .5 ? 1 : 0, sinc = x => x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1;
export const LANCZOS = x => x > -3 && x < 3 ? sinc(x) * sinc(x / 3) : 0;
/** Smaller or larger, first across, then down, as Pillow does it. */
export function scaled(a, w, h, W, H, how, reach) {
  const plan = (n, m) => { const s = n / m, f = Math.max(s, 1), r = reach * f; return Array.from({ length: m }, (_, i) => { const c = (i + .5) * s, lo = Math.max(0, Math.floor(c - r + .5)), hi = Math.min(n, Math.floor(c + r + .5)), k = []; let t = 0; for (let x = lo; x < hi; x++) { const v = how((x - c + .5) / f); k.push(v); t += v; } return [lo, k.map(v => v / t)]; }); };
  const X = plan(w, W), Y = plan(h, H), m = new Float64Array(W * h), o = new Float64Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { const [lo, k] = X[x]; let v = 0; for (let j = 0; j < k.length; j++) v += a[y * w + lo + j] * k[j]; m[y * W + x] = v; }
  for (let y = 0; y < H; y++) { const [lo, k] = Y[y]; for (let j = 0; j < k.length; j++) for (let x = 0; x < W; x++) o[y * W + x] += m[(lo + j) * W + x] * k[j]; }
  return o;
}

class Draw {
  constructor(im) { this.im = im; }
  row(y, a, b, v) { const { w, h, a: d } = this.im; if (y >= 0 && y < h) { a = Math.max(a, 0); b = Math.min(b, w - 1); if (b >= a) d.fill(v, y * w + a, y * w + b + 1); } }
  polygon(points, fill) {
    let y0 = Infinity, y1 = -Infinity; for (const [, y] of points) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const n = points.length;
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.im.h - 1, Math.ceil(y1)); y++) {
      const c = Math.min(Math.max(y, y0 + 1e-6), y1 - 1e-6), x = [];
      for (let i = 0; i < n; i++) { const [px, py] = points[i], [qx, qy] = points[(i + 1) % n]; if (py <= c !== qy <= c) x.push(px + (c - py) * (qx - px) / (qy - py)); }
      x.sort((a, b) => a - b);
      if (Math.abs(c - y) <= .5) for (let i = 0; i + 1 < x.length; i += 2) this.row(y, Math.ceil(x[i] - .5), Math.floor(x[i + 1] + .5), fill);
    }
  }
  ellipse(box, fill) {
    const [x0, y0, x1, y1] = box.map(Math.round), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
    for (let y = y0; y <= y1; y++) { const k = 1 - ((y - cy) / ry) ** 2; if (k > 0) { const r = rx * Math.sqrt(k); this.row(y, Math.ceil(cx - r), Math.floor(cx + r), fill); } }
  }
  line(p, width, joint, fill) {
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = p[i], [c, d] = p[i + 1], l = Math.hypot(c - a, d - b); if (!l) continue;
      const k = Math.max(width - 1, 0) / 2 / l, u = (d - b) * k, v = (c - a) * k;
      this.polygon([[a + u, b - v], [c + u, d - v], [c - u, d + v], [a - u, b + v]], fill);
      if (i && joint === 'curve' && width > 3) { const r = (width - 1) / 2; this.ellipse([a - r, b - r, a + r, b + r], fill); }
    }
  }
  text([x, y], words, fill, ft, anchor = 'la', stroke = 0) {
    const n = ft.getlength(words);
    x -= anchor[0] === 'm' ? n / 2 : anchor[0] === 'r' ? n : 0;
    y += anchor[1] === 'm' ? (ft.up + ft.down) / 2 : anchor[1] === 'a' ? ft.up : 0;
    letters(this.im.a, this.im.w, this.im.h, words, x, y, ft, fill, stroke);
  }
}
def(Draw.prototype.polygon, ['xy', 'fill']); def(Draw.prototype.ellipse, ['xy', 'fill']); def(Draw.prototype.line, ['xy', 'width', 'joint', 'fill']); def(Draw.prototype.text, ['xy', 'text', 'fill', 'font', 'anchor', 'stroke_width']);
/** Words on a grey picture, starting at x on the line y. */
export function letters(a, w, h, words, x, y, ft, fill, stroke = 0) {
  const Y = Math.floor(y);
  for (const ch of words) {
    const X = Math.floor(x), g = ft.glyph(ch, x - X, y - Y, stroke);
    for (let j = Math.max(0, -(Y + g.y)); j < g.h && Y + g.y + j < h; j++) for (let i = Math.max(0, -(X + g.x)); i < g.w && X + g.x + i < w; i++) { const k = g.a[j * g.w + i]; if (k) { const at = (Y + g.y + j) * w + X + g.x + i; a[at] += (fill - a[at]) * k; } }
    x += ft.step(ch);
  }
}
export const Image = { new: (_, [w, h]) => new Img(w, h), BOX: 0, LANCZOS: 1, fromarray: null };
export const ImageDraw = { Draw: im => new Draw(im) };
export function stencil(words, role = 'serif', height = 64) {
  const ft = font(role, height); let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = -Infinity, x = 0;
  for (const ch of words || ' ') { const g = ft.glyph(ch); if (g.w) { let l = g.w, r = -1, t = g.h, b = -1; for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (g.a[j * g.w + i]) { l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, j); b = Math.max(b, j); } x0 = Math.min(x0, x + g.x + l); x1 = Math.max(x1, x + g.x + r + 1); y0 = Math.min(y0, g.y + t); y1 = Math.max(y1, g.y + b + 1); } x += ft.step(ch); }
  if (y1 < y0) { y0 = 0; y1 = 1; }
  x0 = Math.min(x0, 0); x1 = Math.max(x1, x);
  const im = new Img(Math.max(Math.trunc(x1 - x0), 1), Math.max(Math.trunc(y1 - y0), 1)); letters(im.a, im.w, im.h, words, -x0, -y0, ft, 255);
  const o = im.array(); for (let i = 0; i < o.data.length; i++) o.data[i] /= 255; return o;
}
def(stencil, ['text', 'role', 'height']);
