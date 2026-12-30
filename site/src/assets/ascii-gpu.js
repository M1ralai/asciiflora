// The converter of ascii.js on the graphics card: the same measuring of light and the same choice of characters, for all of them at once.
// Characters stand on a fixed grid here, which is calmer in a moving picture than lines that start at every outline.
import { PASS as SHARED, open } from './engine/card.js';

const HUE = `vec2 hue(vec3 c) { float hi = max(c.r, max(c.g, c.b)), d = hi - min(c.r, min(c.g, c.b)); if (d < 1e-4) return vec2(0); float h = hi == c.r ? (c.g - c.b) / d : hi == c.g ? 2. + (c.b - c.r) / d : 4. + (c.r - c.g) / d; return vec2(mod(h * 60. + 360., 360.), d); }
`;
const PASS = {
  // how light every spot is, between the darkest and the brightest tone of the film; a little of the picture before stays
  tone: `uniform sampler2D film, last; uniform float lo, hi, gamma, own, keep; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec3 c = AT(film, p).rgb; float g = dot(c, vec3(.2126, .7152, .0722)), v = mix(g, .5 * g + .5 * max(c.r, max(c.g, c.b)), own);
  v = pow(clamp((v - lo) / (hi - lo), 0., 1.), gamma); float b = AT(last, p).r; v += keep * (b - v) * max(0., .45 - 3. * abs(b - v)); o = vec4(v, 0, 0, 1); }`,
  small: `uniform sampler2D t; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 4; vec4 s = vec4(0); for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += AT(t, p + ivec2(x, y)); o = s / 16.; }`,
  // small differences are brought out: x is the tone, y how dense the type should be
  detail: `uniform sampler2D t, wide, near; uniform vec2 size; uniform float detail; uniform bool dense; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); float v = AT(t, p).r, x = clamp(v + detail * ((v - texture(wide, gl_FragCoord.xy / size).r) * .55 + (v - AT(near, p).r) * 1.1), 0., 1.); o = vec4(x, dense ? x : 1. - x, 0, 1); }`,
  // rgb: colour of this spot, a: density. 0 where the ground stays empty
  paint: HUE + `uniform sampler2D t, calm, film; uniform vec3 main_[4], other[4]; uniform int nm, no; uniform float empty, hueAt, own, lo, hi; uniform bool dark, swap; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec2 d = AT(t, p).xy; if (AT(calm, p).y < empty) { o = vec4(0); return; }
  vec3 c = AT(film, p).rgb; vec2 h = hue(c); bool far = h.y > .16 && abs(mod(h.x - hueAt + 540., 360.) - 180.) > 75.; int n = far ? no : nm; float v = swap ? 1. - d.x : d.x, x = (dark ? .22 + .78 * pow(v, .75) : v) * float(n - 1); int k = clamp(int(x), 0, max(n - 2, 0)), l = min(k + 1, n - 1);
  vec3 s = far ? mix(other[k], other[l], x - float(k)) : mix(main_[k], main_[l], x - float(k)), f = clamp((c - lo) / (hi - lo), 0., 1.); s = mix(s, dark ? .16 + .84 * pow(f, vec3(.7)) : .7 * f, own);
  o = vec4(s, max(pow(clamp((d.y - empty * .8) / (1. - empty * .8), 0., 1.), .9), 1. / 255.)); }`,
  over: `uniform sampler2D t; out vec4 o; void main() { vec4 c = AT(t, ivec2(gl_FragCoord.xy)); o = vec4(c.rgb * c.a, c.a); }`,
  hue: `uniform sampler2D t; uniform ivec2 part; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy) * part; vec3 s = vec3(0); float n = 0.; for (int y = 0; y < part.y; y++) for (int x = 0; x < part.x; x++) { vec4 c = AT(t, p + ivec2(x, y)); if (c.a > 0.) { s += c.rgb; n++; } } o = vec4(s / max(n, 1.), n / float(part.x * part.y)); }`,
  // which character fits: every one is compared with the spot. r: its number, g: how strongly it is printed
  pick: `uniform sampler2D t, flat_, facts; uniform ivec2 part; uniform int count, letters; uniform float peak, mixed, stiff; uniform sampler2D order; out vec4 o;
float luck(ivec3 p) { uvec3 v = uvec3(p) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; return float(v.x >> 8u) / 16777216.; }
void main() { ivec2 cell = ivec2(gl_FragCoord.xy), p = cell * part; int n = part.x * part.y; float d[80]; float s = 0., on = 0.;
  for (int i = 0; i < n; i++) { d[i] = AT(t, p + ivec2(i % part.x, i / part.x)).a; if (d[i] > 0.) { on++; s += d[i]; } }
  if (on < .5 * float(n)) { o = vec4(0); return; } float mean = s / on; for (int i = 0; i < n; i++) if (d[i] <= 0.) d[i] = mean;
  float press = .2 + .8 * mean; int best = 0;
  if (letters > 0) best = int(texelFetch(order, ivec2((cell.y * 97 + cell.x) % letters, 0), 0).r + .5);
  else { float least = 1e9, want = mean * peak * 1.05; for (int c = 1; c < count; c++) { vec2 f = texelFetch(facts, ivec2(c, 0), 0).xy; float dot_ = 0.; for (int i = 0; i < n; i++) dot_ += (d[i] - mean) * (texelFetch(flat_, ivec2(i, c), 0).r - f.x);
    float cost = (want - f.x) * (want - f.x) * stiff - 3.96 * peak * dot_ + .9 * (f.y - f.x * f.x * float(n)) * .55 + luck(ivec3(cell, c)) * mixed; if (cost < least) { least = cost; best = c; } } }
  o = vec4(float(best) / 255., press, 0, 1); }`,
  print: `uniform sampler2D picks, hues, atlas, under; uniform ivec2 cell; uniform vec2 full; uniform vec3 paper; uniform float wash; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy), c = p / cell, q = p - c * cell; vec4 g = texelFetch(picks, c, 0), u = texture(under, gl_FragCoord.xy / full); vec3 b = paper * (1. - u.a * wash) + u.rgb * wash;
  if (g.a > .5) { int k = int(g.r * 255. + .5); float ink = texelFetch(atlas, ivec2(k % 16, k / 16) * cell + q, 0).r * g.g; b = mix(b, texelFetch(hues, c, 0).rgb, min(ink * 1.35, 1.)); } o = vec4(b, 1); }`,
};

let card = null, programs = {};
/** Is there a graphics card that can do it? */
export function ready() {
  if (card && !card.lost) return true;
  try { card = open(); if (!card) return false; programs = {}; const all = { ...PASS, blur: SHARED.blur, yuv: SHARED.yuv }; for (const k in all) programs[k] = card.program(all[k]); return true; } catch (e) { console.warn('no graphics card:', e.message); card = null; return false; }
}

export class Gpu {
  /** like: the Ascii of the same settings, for its characters and measurements */
  constructor(like) {
    const { o, w, h, type } = this.like = like, set = type.sets.default, [cw, ch] = o.cell, C = set.chars.length, masks = set.masks[2], atlas = new Uint8Array(16 * cw * Math.ceil(C / 16) * ch); this.made = [];
    masks.forEach((a, k) => { for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) atlas[((k >> 4) * ch + y) * 16 * cw + (k & 15) * cw + x] = Math.round(a[y * cw + x] * 255); });
    this.atlas = this.texture(16 * cw, Math.ceil(C / 16) * ch, 'gray', atlas); this.count = C; const n = cw * ch / 4;
    if (set.text) { this.letters = Math.min(set.order.length, 2000); this.order = this.texture(this.letters, 1, 'one', Float32Array.from(set.order.slice(0, this.letters))); this.flat = this.facts = this.order; this.peak = 1; }
    else { this.letters = 0; const f = new Float32Array(n * C); set.flat.forEach((a, k) => f.set(a, k * n)); this.flat = this.texture(n, C, 'one', f); this.facts = this.texture(C, 1, 'two', Float32Array.from(set.mean.flatMap((v, k) => [v, set.norm[k]]))); this.order = this.facts; this.peak = set.peak; }
    const eight = 'byte', fine = card.fine ? 'half' : eight, t = (a, b, k = fine) => this.texture(a, b, k), W4 = Math.ceil(w / 4), H4 = Math.ceil(h / 4);
    this.film = t(w, h, eight); this.now = t(w, h); this.last = t(w, h); this.s1 = t(W4, H4); this.s2 = t(W4, H4); this.n1 = t(w, h); this.n2 = t(w, h); this.d = t(w, h); this.c1 = t(w, h); this.c2 = t(w, h); this.paint = t(w, h); this.u1 = t(w, h); this.u2 = t(w, h);
    this.hues = t(type.cols, type.rows, eight); this.picks = t(type.cols, type.rows, eight); this.out = t(o.W, o.H, eight); this.packed = t(o.W / 4, o.H * 3 / 2, eight); this.first = true; this.n = n;
  }
  texture(...a) { const r = card.texture(...a); this.made.push(r); return r; }
  run(name, to, values) { card.run(programs[name], to, values); }
  /** source: a picture of w x h, as an ImageBitmap or as RGBA bytes */
  draw(source, film) {
    const { o, m, w, h, main, other, paper, gamma } = this.like, [cw, ch] = o.cell, part = [cw / 2, ch / 2], x = [1, 0], y = [0, 1];
    card.fill(this.film, source.close ? source : new Uint8Array(source.buffer, source.byteOffset, source.length)); source.close?.();
    this.run('tone', this.now, { film: this.film, last: this.last, lo: m.lo, hi: m.hi, gamma, own: o.own, keep: film && !this.first ? 1 : 0 }); this.first = false;
    this.run('small', this.s1, { t: this.now }); const r = Math.max(1, Math.round(w / 22 / 4 * 1.7)); this.run('blur', this.s2, { t: this.s1, way: x, r }); this.run('blur', this.s1, { t: this.s2, way: y, r });
    this.run('blur', this.n1, { t: this.now, way: x, r: 4 }); this.run('blur', this.n2, { t: this.n1, way: y, r: 4 });
    this.run('detail', this.d, { t: this.now, wide: this.s1, near: this.n2, size: [w, h], detail: o.detail, dense: o.look.dark !== o.swap });
    this.run('blur', this.c1, { t: this.d, way: x, r: 2 }); this.run('blur', this.c2, { t: this.c1, way: y, r: 2 });
    const ramp = l => Float32Array.from({ length: 12 }, (_, i) => l[Math.min(i / 3 | 0, l.length - 1)][i % 3]);
    this.run('paint', this.paint, { t: this.d, calm: this.c2, film: this.film, main_: ramp(main), other: ramp(other), nm: Math.min(main.length, 4), no: Math.min(other.length, 4), empty: o.empty, hueAt: m.hue, own: o.own, lo: m.lo, hi: m.hi, dark: o.look.dark, swap: o.swap });
    this.run('over', this.u1, { t: this.paint }); this.run('blur', this.u2, { t: this.u1, way: x, r: 4 }); this.run('blur', this.u1, { t: this.u2, way: y, r: 4 });
    this.run('hue', this.hues, { t: this.paint, part });
    this.run('pick', this.picks, { t: this.paint, flat_: this.flat, facts: this.facts, order: this.order, part, count: this.count, letters: this.letters, peak: this.peak, mixed: (.01 + .9 * .42 * .42) * this.peak, stiff: this.n * 1.5 });
    this.run('print', this.out, { picks: this.picks, hues: this.hues, atlas: this.atlas, under: this.u1, cell: o.cell, full: [2 * w, 2 * h], paper, wash: o.wash });
    [this.now, this.last] = [this.last, this.now];
  }
  still(source) { this.draw(source, false); const { W, H } = this.like.o, a = new Uint8ClampedArray(W * H * 4); card.read(this.out, new Uint8Array(a.buffer)); return a; }
  /** -> the picture as I420 */
  video(source) { this.draw(source, true); this.run('yuv', this.packed, { t: this.out, size: [this.like.o.W, this.like.o.H] }); return card.read(this.packed, this.kept ||= new Uint8Array(this.like.o.W * this.like.o.H * 3 / 2)); }
  free() { card.free(...this.made); this.made = []; }
}
