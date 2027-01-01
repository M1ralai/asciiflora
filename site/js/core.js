// The parts of the engine that do the heavy work, written for speed: scene.py, glyphs.py, scroll.py and the helpers of mathx.py.
import { NA, arr, binary, broadcast, f32, map, matmul, take, unit } from './nd.js';
import { b as py } from './py.js';
import { ImageDraw, LANCZOS, letters, scaled } from './draw.js';
import { font } from './font.js';
import { Generator } from './random.js';

const { min, max, floor, sqrt, abs } = Math, clamp = (v, a, z) => v < a ? a : v > z ? z : v;
export const ease = x => { x = clamp(+x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); };
export const span = (t, a, z) => z <= a && t >= a ? 1 : ease((t - a) / max(z - a, 1e-6));
export const rgb = v => [1, 3, 5].map(i => Math.fround(parseInt(v.slice(i, i + 2), 16) / 255));

/** Two passes of a box blur, in place of a. a: h rows of w times c values */
export function blur(a, h, w, c, r) {
  if (r < 1) return a;
  const one = (a, n, step, lines) => {                         // n values, step apart, for every start in lines
    const o = new Float32Array(a.length), k = 2 * r + 1;
    lines(at => { let s = a[at] * (r + 1); for (let i = 1; i <= r; i++) s += a[at + min(i, n - 1) * step]; for (let i = 0; i < n; i++) { o[at + i * step] = s / k; s += a[at + min(i + r + 1, n - 1) * step] - a[at + max(i - r, 0) * step]; } });
    return o;
  };
  const down = (a) => {                                        // columns, row by row, because memory likes that
    const o = new Float32Array(a.length), n = w * c, s = new Float64Array(n), k = 2 * r + 1;
    for (let j = 0; j < n; j++) { s[j] = a[j] * (r + 1); }
    for (let i = 1; i <= r; i++) { const q = min(i, h - 1) * n; for (let j = 0; j < n; j++) s[j] += a[q + j]; }
    for (let i = 0; i < h; i++) { const p = i * n, q = min(i + r + 1, h - 1) * n, u = max(i - r, 0) * n; for (let j = 0; j < n; j++) { o[p + j] = s[j] / k; s[j] += a[q + j] - a[u + j]; } }
    return o;
  };
  const across = a => one(a, w, c, go => { for (let y = 0; y < h; y++) for (let k = 0; k < c; k++) go(y * w * c + k); });
  return across(down(across(down(a))));
}

export const MATERIALS = ['petal', 'petal_alt', 'core', 'stem', 'leaf', 'wing', 'body', 'mote'], LIKE = {};
export function add_material(name, like = 'petal') { if (!MATERIALS.includes(name)) MATERIALS.push(name); if (name !== like) LIKE[name] = like; }
add_material.$sig = { names: ['name', 'like'], opt: {} };

let who = new Int32Array(0), near = new Float32Array(0);       // kept between frames
export class Scene {
  constructor(E, width, height, yaw = 0, tilt = 0, zoom = 1, center = [0, 0, 0], names = MATERIALS) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    this.E = E; this.m = matmul(f32([[1, 0, 0], [0, ct, -st], [0, st, ct]]), f32([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]));
    this.view = matmul(this.m.T, f32([0, 0, 1])); this.w = width; this.h = height; this.zoom = zoom; this.distance = 18; this.center = f32(center);
    this.parts = []; this.index = new Map(names.map((n, i) => [n, i])); this.move = null; this.reveal = 1; this.patch = [.06, .1]; this.ink = false; this.skin = {};
  }
  get px() { return this.w / 10 * this.zoom; }
  /** Points that are ready: arrays with one row or one number per point */
  points(pos, nrm, tone, keep, mat) { this.parts.push({ pos: pos.data, nrm: nrm.data, tone: tone.data, mat: mat instanceof NA ? mat.data : mat }); }
  add(pos, nrm, material, tone, keep = null) {
    if (!this.index.has(material)) throw new Error(`unknown material '${material}'`);
    pos = f32(pos); nrm = f32(nrm); const lead = pos.shape.slice(0, -1);
    if (pos.shape.at(-1) !== 3 || nrm.shape.at(-1) !== 3) throw new Error(`scene.add needs points and normals shaped (..., 3), got (${pos.shape}) and (${nrm.shape})`);
    nrm = broadcast(nrm, pos.shape).reshape(-1, 3); pos = pos.reshape(-1, 3); tone = broadcast(f32(tone), lead).ravel();
    if (keep !== null) { keep = broadcast(arr(keep), arr(keep).ndim === 1 ? tone.shape : arr(keep).shape).ravel(); pos = take(pos, keep); nrm = take(nrm, keep); tone = take(tone, keep); }
    if (this.move && pos.shape[0]) [pos, nrm] = this.move(pos, nrm, material);
    if (this.reveal < 1) {                                     // patches about as large as a character, always in the same order
      const n = pos.shape[0], d = pos.data, k = new Uint8Array(n), [pw, ph] = this.patch, a = Math.fround(pw), c = Math.fround(ph);
      for (let i = 0; i < n; i++) { const v = abs(Math.sin(floor(Math.fround(d[3 * i] / a)) * 12.9898 + floor(Math.fround(d[3 * i + 1] / c)) * 78.233)) * 43758.5453; k[i] = v - floor(v) < this.reveal ? 1 : 0; }
      keep = new NA(k, [n], 'b1'); pos = take(pos, keep); nrm = take(nrm, keep); tone = take(tone, keep);
    }
    if (pos.shape[0]) this.parts.push({ pos: f32(pos).data, nrm: f32(nrm).data, tone: tone.data, mat: this.index.get(this.skin[material] ?? material) });
  }
  glow(level, on = null) { level = this.E.np.clip(f32(level), 0, 1); if (this.ink) level = binary('sub', 1, level); return on === null ? [this.E.shine(level), level] : [this.E.shine(level), on, level]; }
  /** World points -> x, y in raster pixels and the distance from the camera. */
  spots(p) {
    const n = p.length / 3, x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n), m = this.m.data, [cx, cy, cz] = this.center.data, D = this.distance, f0 = this.zoom * D * this.w / 10, w = this.w / 2, h = this.h / 2;
    for (let i = 0, j = 0; i < n; i++, j += 3) { const a = p[j] - cx, b = p[j + 1] - cy, c = p[j + 2] - cz, q = D - (a * m[6] + b * m[7] + c * m[8]), f = f0 / (q > .5 ? q : .5); x[i] = w + (a * m[0] + b * m[1] + c * m[2]) * f; y[i] = h - (a * m[3] + b * m[4] + c * m[5]) * f; z[i] = q; }
    return [x, y, z];
  }
  project(pos) { return this.spots(f32(pos).data).map(v => new NA(v, [v.length], 'f4')); }

  /** -> cover, tone, mat, light, line, rim: one value per raster pixel */
  resolve(light) {
    const { w, h, zoom, distance: D, parts } = this, N = w * h, tone = new Float32Array(N), lum = new Float32Array(N), cov = new Float32Array(N), line = new Float32Array(N), rim = new Float32Array(N), mat = new Int16Array(N).fill(-1);
    if (!parts.length) return { cover: cov, tone, mat, light: lum, line, rim };
    if (who.length !== N) { who = new Int32Array(N); near = new Float32Array(N); }
    who.fill(-1); near.fill(Infinity);
    const starts = []; let total = 0;
    for (const p of parts) {                                    // every point covers four pixels, the nearest one stays
      const [x, y, z] = this.spots(p.pos), n = z.length;
      for (let i = 0; i < n; i++) { const X = x[i], Y = y[i], Z = z[i]; if (!(X > 0 && X < w - 2 && Y > 0 && Y < h - 2 && Z > .6)) continue; const at = (Y | 0) * w + (X | 0), id = total + i; if (Z <= near[at]) { near[at] = Z; who[at] = id; } if (Z <= near[at + 1]) { near[at + 1] = Z; who[at + 1] = id; } if (Z <= near[at + w]) { near[at + w] = Z; who[at + w] = id; } if (Z <= near[at + w + 1]) { near[at + w + 1] = Z; who[at + w + 1] = id; } }
      starts.push(total); total += n;
    }
    const mT = this.m.T, key = unit(matmul(mT, unit(f32(light.key)))).data, fill = unit(matmul(mT, f32([.7, -.2, .5]))).data, v = this.view.data, { ambient, diffuse, through, shadow, occlusion } = light;
    const dark = shadow > 0 ? this._shadow(key, light.softness ?? .1) : null;
    const owner = new Uint16Array(total ? floor(total / 256) + 1 : 1); for (let i = 0, k = 0; i < owner.length; i++) { while (k + 1 < starts.length && starts[k + 1] <= i * 256) k++; owner[i] = k; }
    for (let i = 0; i < N; i++) {
      const id = who[i]; if (id < 0) continue;
      let k = owner[id >> 8]; while (k + 1 < starts.length && starts[k + 1] <= id) k++;
      const p = parts[k], j = id - starts[k], q = 3 * j; let a = p.nrm[q], b = p.nrm[q + 1], c = p.nrm[q + 2];
      if (a * v[0] + b * v[1] + c * v[2] < 0) { a = -a; b = -b; c = -c; }
      const d = a * key[0] + b * key[1] + c * key[2], shade = dark ? 1 - shadow * (1 - dark(p.pos[q], p.pos[q + 1], p.pos[q + 2])) : 1, f = .5 + .5 * (a * fill[0] + b * fill[1] + c * fill[2]);
      lum[i] = ambient * (.6 + .4 * f) + diffuse * clamp(d, 0, 1) * shade + through * clamp(-d, 0, 1) * (.4 + .6 * shade);
      tone[i] = p.tone[j]; mat[i] = typeof p.mat === 'number' ? p.mat : p.mat[j]; cov[i] = 1;
    }
    // occlusion in the folds
    const close = new Float32Array(N); for (let i = 0; i < N; i++) close[i] = cov[i] ? (D + 8 - near[i]) * zoom : 0;
    for (const [r, k] of [[3, 1.3], [10, .5]]) { const a = blur(close, h, w, 1, r), b = blur(cov, h, w, 1, r); for (let i = 0; i < N; i++) if (cov[i]) lum[i] *= 1 - clamp((a[i] / max(b[i], 1e-3) - close[i]) * k, 0, .7) * occlusion; }
    // line: silhouettes and overlaps, like a pen drawing
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (!cov[i]) continue;
      const u = y ? i - w : i + N - w, d = y < h - 1 ? i + w : i - N + w, l = x ? i - 1 : i + w - 1, r = x < w - 1 ? i + 1 : i - w + 1, z = near[i]; let s = 0;
      if (cov[u]) s = max(s, near[u] - z); if (cov[d]) s = max(s, near[d] - z); if (cov[l]) s = max(s, near[l] - z); if (cov[r]) s = max(s, near[r] - z);
      line[i] = clamp(s * zoom * 5 - .35, 0, 1); rim[i] = cov[u] && cov[d] && cov[l] && cov[r] ? 0 : 1;
    }
    return { cover: cov, tone, mat, light: lum, line, rim };
  }
  /** Depth map from the lamp. -> a function of a place: 1 = lit, 0 = in shadow */
  _shadow(key, soft) {
    const n = 420, half = 9 / max(this.zoom, .6), K = new NA(key, [3], 'f4'), a = unit(this.E.np.cross(K, f32([.1, .95, .3]))).data, b = this.E.np.cross(K, new NA(a, [3], 'f4')).data, [cx, cy, cz] = this.center.data, grid = new Float32Array(n * n).fill(-99);
    const s = .5 / half; let U = 0, V = 0;
    const at = (x, y, z) => { x -= cx; y -= cy; z -= cz; U = clamp(((x * a[0] + y * a[1] + z * a[2]) * s + .5) * n, 0, n - 1) | 0; V = clamp(((x * b[0] + y * b[1] + z * b[2]) * s + .5) * n, 0, n - 1) | 0; return x * key[0] + y * key[1] + z * key[2]; };
    for (const { pos } of this.parts) for (let i = 0; i < pos.length; i += 3) { const d = at(pos[i], pos[i + 1], pos[i + 2]), k = V * n + U; if (d > grid[k]) grid[k] = d; }
    const du = [0, 2, -1, -2, 1], dv = [0, 1, 2, -1, -2];
    return (x, y, z) => { const d = at(x, y, z), u = U, v = V; let t = 0; for (let i = 0; i < 5; i++) { const g = grid[clamp(v + dv[i], 0, n - 1) * n + clamp(u + du[i], 0, n - 1)]; t += clamp(1 - (g - d - soft) / (soft * 2), 0, 1); } return t / 5; };
  }
}

// ---------- characters ----------
export const SETS = {};
export const LEVELS = 5;
const blank = /^\s$/u;
function mask(ch, role, size, w, h) {
  const W = w * 4, H = h * 4, a = new Float32Array(W * H), code = ch.codePointAt(0);
  if (code >= 0x2800 && code <= 0x28ff) {
    const r = W * .15;
    const d = ImageDraw.Draw({ w: W, h: H, a });
    [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [0, 3], [1, 3]].forEach(([c, l], bit) => { if (code >> bit & 1) { const x = W * (.27 + .46 * c), y = H * (.14 + .24 * l); d.ellipse([x - r, y - r, x + r, y + r], 255); } });
  } else { const f = font(role, size * 4); letters(a, W, H, ch, W / 2 - f.step(ch) / 2, H * .76, f, 255); }
  return Float32Array.from(scaled(a, W, H, w, h, LANCZOS, 3), v => clamp(Math.round(v), 0, 255) / 255);
}
const missing = (chars, role) => { const f = font(role, 20); return chars.filter(c => !blank.test(c) && !(c >= '\u2800' && c <= '\u28ff') && !f.has(c)); };
const DICE = new Map();
export const dice = n => { if (!DICE.has(n)) DICE.set(n, Float32Array.from(new Generator(4).random([997, n]).data)); return DICE.get(n); };

/** What a visitor reads whose sentence needs letters that the font does not have. Here nobody can choose another font, so it says less than the command line does */
export const LACKING = 'Emoji and some alphabets cannot be drawn. Please write it with other letters.';
class GlyphSet {
  constructor(spec, role, cw, ch, variation) {
    this.text = spec.startsWith('text:') ? [...spec.slice(5)] : null; this.w = cw; this.h = ch;
    const size = min(ch * .92, cw / .602), need = chars => { if (missing(chars, role).length) throw new Error(LACKING); };
    if (this.text) {
      if (!this.text.join('').trim()) throw new Error("a 'text:' glyph set needs some text");
      this.chars = [...new Set(this.text)].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)); need(this.chars);
      this.order = this.text.map(c => this.chars.indexOf(c)); this.words = [0]; this.text.forEach((c, i) => { if (c === ' ' && i + 1 < this.text.length && this.text[i + 1] !== ' ') this.words.push(i + 1); });
    } else {
      let chars = [...new Set(' ' + (SETS[spec] ?? spec))];
      if (spec in SETS) { const gone = new Set(missing(chars, role)); chars = chars.filter(c => !gone.has(c)); } else need(chars);
      if (chars.length < 2) throw new Error(`glyph set '${spec}' has no visible characters`);
      this.chars = chars;
    }
    this.masks = [-1, -.5, 0, .5, 1].map(k => this.chars.map(c => mask(c, role, size * (1 + variation * k), cw, ch)));
    if (this.text) return;
    const w = cw / 2, h = ch / 2, n = w * h, m = this.masks[2];
    this.n = n; this.flat = m.map(a => { const s = new Float32Array(n), o = new Float32Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = 2 * y * cw + 2 * x; s[y * w + x] = (a[q] + a[q + 1] + a[q + cw] + a[q + cw + 1]) / 4; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; o[i] = (s[i] * 4 + (y ? s[i - w] : 0) + (y < h - 1 ? s[i + w] : 0) + (x ? s[i - 1] : 0) + (x < w - 1 ? s[i + 1] : 0)) / 8; } return o; });
    this.mean = this.flat.map(a => a.reduce((p, q) => p + q, 0) / n); this.norm = this.flat.map(a => a.reduce((p, q) => p + q * q, 0));
    const top = [...this.mean].sort((a, b) => a - b).slice(-max(1, floor(this.chars.length / 12))); this.peak = top.reduce((a, b) => a + b, 0) / top.length;
    this.bent = new Float32Array(n * this.chars.length); this.flat.forEach((a, i) => a.forEach((v, j) => { this.bent[i * n + j] = v - this.mean[i]; }));
  }
  /** patch: wanted density under one character, mean: its average -> the picture of the best character */
  pick(patch, mean, row, run, place, structure, mix, jitter, whole) {
    const level = clamp(py.round((mean + (jitter - .5) * .35) * (LEVELS - 1)), 0, LEVELS - 1), masks = this.masks[level];
    if (this.text) { const first = whole ? this.words[(row * 7 + run * 4) % this.words.length] : row * 97; return masks[this.order[(first + place) % this.order.length]]; }
    const { n, peak, bent, norm } = this, want = mean * peak * 1.05, s = peak * 2.2 * structure, C = this.chars.length, luck = dice(C), from = (row * 131 + place * 17) % 997 * C, k = (.01 + .9 * mix * mix) * peak, stiff = n * (1 + 5 * (1 - structure));
    let best = Infinity, id = 0;
    for (let c = whole ? 1 : 0; c < C; c++) { const m = this.mean[c]; let dot = 0; for (let j = 0, q = c * n; j < n; j++) dot += (patch[j] - mean) * bent[q + j]; const cost = (want - m) ** 2 * stiff - 2 * s * dot + structure * (norm[c] - m * m * n) * .55 + luck[from + c] * k; if (cost < best) { best = cost; id = c; } }
    return masks[id];
  }
}

export class Typesetter {
  constructor(width, height, [cw, ch], sets, g, seed) {
    if (cw % 2 || ch % 2 || cw < 4 || ch < 4) throw new Error('cell sizes must be even numbers, 4 or more');
    if (!['type', 'drawn'].includes(g.edge)) throw new Error(`edge must be 'type' or 'drawn', got '${g.edge}'`);
    if (!(g.variation >= 0 && g.variation <= .15)) throw new Error('variation must be between 0 and 0.15: larger jumps in type size look like noise');
    if (!(g.mix >= 0 && g.mix <= 1)) throw new Error('mix must be between 0 and 1');
    Object.assign(this, { W: width, H: height, cw, ch, cols: Math.ceil(width / cw), rows: Math.ceil(height / ch), structure: g.structure, edge: g.edge, folds: g.folds, mix: g.mix });
    this.sub = [this.cols * cw / 2, this.rows * ch / 2];
    const built = {}; for (const s of Object.values(sets)) built[s] ??= new GlyphSet(s, g.font, cw, ch, g.variation);
    this.sets = {}; for (const m in sets) this.sets[m] = built[sets[m]];
    this.noise = Float32Array.from(new Generator(seed + 9).random([this.rows, this.cols + 2]).data); this.veil = Float32Array.from(new Generator(seed).random([this.rows, this.cols + 2]).data);
  }
  /** Where characters go -> list of [row, x in pixels, stretch within the line, position in it, material] */
  place({ cover, mat, line }) {
    const sh = this.ch / 2, sw = this.cw / 2, W = this.sub[0], out = [];
    if (this.edge === 'drawn') {
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) { let n = 0, m = -1; for (let y = 0; y < sh; y++) for (let x = 0, i = (r * sh + y) * W + c * sw; x < sw; x++, i++) { n += cover[i]; if (mat[i] > m) m = mat[i]; } if (n / (sh * sw) > .02) out.push([r, c * this.cw, 0, c, m]); }
      return out;
    }
    const key = new Int16Array(W), fold = new Uint8Array(W), top = this.cols * this.cw - this.cw;
    for (let r = 0; r < this.rows; r++) {
      const base = r * sh * W, middle = base + (sh >> 1) * W; let any = false;
      for (let x = 0; x < W; x++) { let n = 0, f = 0; for (let y = 0, i = base + x; y < sh; y++, i += W) { n += cover[i]; f += line[i]; } fold[x] = this.folds && f / sh > .45 ? 1 : 0; let k = 0; if (n / sh >= .5 && !(fold[x] && !(x && fold[x - 1]))) { let m = mat[middle + x]; if (m < 0) for (let y = 0, i = base + x; y < sh; y++, i += W) if (mat[i] > m) m = mat[i]; k = m + 1; any = true; } key[x] = k; }
      if (!any) continue;
      let runs = []; for (let x = 0; x < W;) { let e = x + 1; while (e < W && key[e] === key[x]) e++; if (key[x]) runs.push([x, e, key[x] - 1]); x = e; }
      const kept = [];                                          // stretches too narrow for one character join the one they touch
      for (let i = 0; i < runs.length; i++) { const s = runs[i], b = kept[kept.length - 1], n = runs[i + 1]; if (s[1] - s[0] < sw) { if (b && s[0] - b[1] <= 1) { b[1] = s[1]; continue; } if (n && n[0] - s[1] <= 1) { n[0] = s[0]; continue; } } kept.push(s); }
      let run = 0, line_ = [];
      for (const [a, e, k] of kept) {
        const long = e - a; if (long < max(1, sw * .34)) continue;
        const n = max(1, floor(long / sw)), step = n > 1 ? (long - sw) / (n - 1) : 0, from = n > 1 ? a : a + (long - sw) / 2;
        for (let p = 0; p < n; p++) line_.push([r, clamp(py.round((from + p * step) * 2), 0, top), run, p, k]);
        run++;
      }
      for (;;) {                                                // a character never covers part of another one
        const hit = line_.map((v, i) => i > 0 && v[1] - line_[i - 1][1] < this.cw); if (!hit.includes(true)) break;
        const gone = hit.map((v, i) => v && !hit[i - 1]); line_ = line_.filter((_, i) => !gone[i]);
      }
      for (const v of line_) out.push(v);
    }
    return out;
  }
  /** -> ink (one value per pixel) and paint (three), and how many characters */
  set(density, colour, b, names, presence) {
    const { cw, ch, W, H } = this, sh = ch / 2, sw = cw / 2, whole = this.edge === 'type', w = this.sub[0], ink = new Float32Array(W * H), paint = new Float32Array(W * H * 3), cover = b.cover, d = new Float32Array(sh * sw), c = new Float32Array(sh * sw), spots = this.place(b), N = this.cols + 2;
    for (const [row, x, run, place, kind] of spots) {
      let share = 0, sum = 0, R = 0, G = 0, B = 0;
      for (let y = 0, k = 0; y < sh; y++) for (let i = 0; i < sw; i++, k++) { const at = (row * sh + y) * w + min((x >> 1) + i, w - 1), v = c[k] = cover[at]; d[k] = density[at]; sum += d[k]; if (v) { share += v; R += colour[3 * at] * v; G += colour[3 * at + 1] * v; B += colour[3 * at + 2] * v; } }
      share = max(share, 1e-3); R /= share; G /= share; B /= share;
      let mean = sum / share;
      if (whole) { let s = 0; for (let k = 0; k < d.length; k++) { if (!c[k]) d[k] = mean; s += d[k]; } mean = s / d.length; } else mean = sum / d.length;
      const tone = clamp(whole ? sum / share : mean, 0, 1); let press = whole ? .2 + .8 * tone : .4 + .6 * tone ** .7;
      if (presence < 1) press *= clamp((presence - this.veil[row * N + clamp(floor(x / cw), 0, this.cols)] * .75) / .25, 0, 1);
      const set = this.sets[names[kind]] || this.sets.default, tile = set.pick(d, mean, row, run, place, this.structure, this.mix, this.noise[row * N + clamp(place, 0, this.cols)], whole);
      for (let y = 0; y < ch && row * ch + y < H; y++) for (let i = 0; i < cw && x + i < W; i++) { const at = (row * ch + y) * W + x + i, v = tile[y * cw + i] * press; if (v > ink[at]) ink[at] = v; paint[3 * at] = R; paint[3 * at + 1] = G; paint[3 * at + 2] = B; }
    }
    return { ink, paint, characters: spots.length };
  }
}

// ---------- text running behind the subject ----------
const WORDS = /^\s*(def|class|return|for|if|elif|else|while|with|from|import|yield|raise|@|\[)/;
export class Scroll {
  constructor(o, width, height, ink, sources) {
    for (const [k, a, z] of [['cover', 0, 1], ['fade', 0, 1], ['opacity', 0, 1], ['size', 6, 400], ['leading', .8, 5], ['margin', 0, .9]]) if (!(o[k] >= a && o[k] <= z)) throw new Error(`scroll.${k} must be between ${a} and ${z}, got ${o[k]}`);
    if (!['bottom', 'top', 'left', 'right'].includes(o.side)) throw new Error(`scroll.side: '${o.side}' is not one of bottom, top, left, right`);
    if (o.color && !/^#[0-9a-f]{6}$/i.test(o.color)) throw new Error(`scroll.color must look like '#8fa3af', got '${o.color}'`);
    this.o = o; this.w = width; this.h = height; this.ink = rgb(o.color || ink);
    const text = sources[o.text] ?? o.text; this.lines = text.replaceAll('\t', '    ').split('\n').map(s => s.trimEnd()); if (!this.lines.some(Boolean)) throw new Error('scroll.text is empty');
    this.pitch = max(1, py.round(o.size * o.leading)); this.rows = new Map(); this.captions = [];
    this.along = o.side === 'bottom' || o.side === 'top'; const n = this.along ? height : width;
    this.gradient = Float32Array.from({ length: n }, (_, i) => { if (o.side === 'bottom' || o.side === 'right') i = n - 1 - i; const away = i / (n - 1) / max(o.cover, 1e-6), g = o.fade > 0 ? clamp((1 - away) / max(o.fade, 1e-6), 0, 1) : away <= 1 ? 1 : 0; return g * g * (3 - 2 * g) * o.opacity; });
  }
  room([x0, y0, x1, y1], enter) { const h = Math.ceil(this.h / 2), w = Math.ceil(this.w / 2), m = new Float32Array(h * w), f = v => max(0, Math.trunc(v / 2)); for (let y = f(y0); y < min(f(y1), h); y++) m.fill(1, y * w + min(f(x0), w), y * w + min(f(x1), w)); this.captions.push([blur(m, h, w, 1, 8), enter, w]); }
  row(i) {
    if (!this.rows.has(i)) { const s = this.lines[i], a = new Float32Array(this.w * this.pitch), t = s.trimStart(); if (s) letters(a, this.w, this.pitch, s, this.o.margin * this.w, this.pitch * .76, font(this.o.font, this.o.size), t.startsWith('#') || t.startsWith('"""') ? 135 : WORDS.test(s) ? 255 : 200); if (this.rows.size > 4 * this.h / this.pitch + 8) this.rows.clear(); this.rows.set(i, a); }
    return this.rows.get(i);
  }
  top(t) { return this.o.start * this.pitch + py.round(this.o.speed * t); }
  draw(img, t, cover, w, amount, left) {
    const o = this.o, here = span(t, ...o.enter) * left; if (here <= 0 || o.cover <= 0) return;
    const { pitch, W = this.w, h, gradient, along } = this, top = this.top(t), n = this.lines.length, room = blur(Float32Array.from(cover), cover.length / w, w, 1, 3), [R, G, B] = this.ink, masks = this.captions.map(([m, e, k]) => [m, span(t, ...e), k]);
    for (let y = 0; y < h; y++) {
      const at = top + y, line = floor(at / pitch), a = this.row((line % n + n) % n), off = (at - line * pitch) * W, g = along ? gradient[y] : 1; if (!g) continue;
      for (let x = 0; x < W; x++) { let v = a[off + x]; if (!v) continue; v = v / 255 * g * (along ? 1 : gradient[x]) * here; const q = (y >> 1) * w + (x >> 1); let r = clamp(room[q] * 4.5, 0, 1) * amount; for (const [m, s, k] of masks) r = max(r, m[(y >> 1) * k + (x >> 1)] * s); v *= 1 - r; const p = 3 * (y * W + x); img[p] += (R - img[p]) * v; img[p + 1] += (G - img[p + 1]) * v; img[p + 2] += (B - img[p + 2]) * v; }
    }
  }
}
export { map };
