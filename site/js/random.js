// The same random numbers as numpy.random.default_rng: SeedSequence, PCG64 and its distributions. A shared link must draw the same flower.
import { NA, arr } from './nd.js';

const mul = Math.imul;
function seeds(entropy) {                                      // SeedSequence -> eight 32 bit words
  const words = [];
  for (let v of Array.isArray(entropy) ? entropy : [entropy]) {
    v = Math.trunc(v);
    if (!(v >= 0)) throw new Error('seed must be a whole number, 0 or more');
    do { words.push(v % 2 ** 32 >>> 0); v = Math.floor(v / 2 ** 32); } while (v);
  }
  let h = 0x43b0d7e5;
  const pool = [0, 0, 0, 0];
  const hash = v => { v ^= h; h = mul(h, 0x931e8875); v = mul(v, h); return (v ^ v >>> 16) >>> 0; };
  const mix = (x, y) => { const r = mul(0xca01f9dd, x) - mul(0x4973f715, y) | 0; return (r ^ r >>> 16) >>> 0; };
  for (let i = 0; i < 4; i++) pool[i] = hash(words[i] || 0);
  for (let s = 0; s < 4; s++) for (let d = 0; d < 4; d++) if (s !== d) pool[d] = mix(pool[d], hash(pool[s]));
  for (let s = 4; s < words.length; s++) for (let d = 0; d < 4; d++) pool[d] = mix(pool[d], hash(words[s]));
  let g = 0x8b51f9dd;
  const out = [];
  for (let i = 0; i < 8; i++) { let v = pool[i % 4] ^ g; g = mul(g, 0x58f38ded); v = mul(v, g); out.push((v ^ v >>> 16) >>> 0); }
  return out;
}

// ziggurat tables for normal()
const KI = new Float64Array(256), WI = new Float64Array(256), FI = new Float64Array(256), R = 3.6541528853610087963519472518, V = .00492867323399;
{
  const m = 2 ** 52; let d = R, t = R; const q = V / Math.exp(-.5 * d * d);
  KI[0] = Math.floor(d / q * m); WI[0] = q / m; WI[255] = d / m; FI[0] = 1; FI[255] = Math.exp(-.5 * d * d);
  for (let i = 254; i > 0; i--) { d = Math.sqrt(-2 * Math.log(V / d + Math.exp(-.5 * d * d))); KI[i + 1] = Math.floor(d / t * m); t = d; FI[i] = Math.exp(-.5 * d * d); WI[i] = d / m; }
}
const size = s => s === undefined || s === null ? null : typeof s === 'number' ? [s] : [...s];
const sig = (f, ...names) => { f.$sig = { names }; return f; };

const KEPT = new Map();
export class Generator {
  constructor(seed) {
    const w = seeds(seed), big = (a, b) => BigInt(b) << 32n | BigInt(a), full = (1n << 128n) - 1n, k = 0x2360ED051FC65DA44385DF649FCCF645n;
    const start = big(w[0], w[1]) << 64n | big(w[2], w[3]), inc = ((big(w[4], w[5]) << 64n | big(w[6], w[7])) << 1n | 1n) & full;
    const state = ((inc + start & full) * k + inc) & full, part = v => [0n, 32n, 64n, 96n].map(s => Number(v >> s & 0xffffffffn));
    [this.a, this.b, this.c, this.d] = part(state); this.inc = part(inc);
    this.lo = this.hi = 0; this.half = null;
  }
  /** One step of the 128 bit counter, then 64 random bits in this.hi and this.lo. */
  next() {
    const { a, b, c, d } = this, [i0, i1, i2, i3] = this.inc;                          // times 0x2360ED05 1FC65DA4 4385DF64 9FCCF645
    const a0 = a & 65535, a1 = a >>> 16, b0 = b & 65535, b1 = b >>> 16, c0 = c & 65535, c1 = c >>> 16;
    // words are multiplied in halves of 16 bits: K = F645 9FCC DF64 4385 5DA4 1FC6 ED05 2360
    let t = a0 * 0xF645 + (i0 & 65535); const r0 = t & 65535; t = Math.floor(t / 65536);
    t += a1 * 0xF645 + a0 * 0x9FCC + (i0 >>> 16); const r1 = t % 65536; t = Math.floor(t / 65536);
    t += b0 * 0xF645 + a1 * 0x9FCC + a0 * 0xDF64 + (i1 & 65535); const r2 = t % 65536; t = Math.floor(t / 65536);
    t += b1 * 0xF645 + b0 * 0x9FCC + a1 * 0xDF64 + a0 * 0x4385 + (i1 >>> 16); const r3 = t % 65536; t = Math.floor(t / 65536);
    t += c0 * 0xF645 + b1 * 0x9FCC + b0 * 0xDF64 + a1 * 0x4385 + a0 * 0x5DA4 + (i2 & 65535); const r4 = t % 65536; t = Math.floor(t / 65536);
    t += c1 * 0xF645 + c0 * 0x9FCC + b1 * 0xDF64 + b0 * 0x4385 + a1 * 0x5DA4 + a0 * 0x1FC6 + (i2 >>> 16); const r5 = t % 65536; t = Math.floor(t / 65536);
    t += (d & 65535) * 0xF645 + c1 * 0x9FCC + c0 * 0xDF64 + b1 * 0x4385 + b0 * 0x5DA4 + a1 * 0x1FC6 + a0 * 0xED05 + (i3 & 65535); const r6 = t % 65536; t = Math.floor(t / 65536);
    t += (d >>> 16) * 0xF645 + (d & 65535) * 0x9FCC + c1 * 0xDF64 + c0 * 0x4385 + b1 * 0x5DA4 + b0 * 0x1FC6 + a1 * 0xED05 + a0 * 0x2360 + (i3 >>> 16); const r7 = t % 65536;
    this.a = (r1 << 16 | r0) >>> 0; this.b = (r3 << 16 | r2) >>> 0; this.c = (r5 << 16 | r4) >>> 0; this.d = (r7 << 16 | r6) >>> 0;
    let lo = this.a ^ this.c, hi = this.b ^ this.d, s = this.d >>> 26;
    if (s >= 32) { const x = lo; lo = hi; hi = x; s -= 32; }
    this.lo = s ? (lo >>> s | hi << 32 - s) >>> 0 : lo >>> 0; this.hi = s ? (hi >>> s | lo << 32 - s) >>> 0 : hi >>> 0;
  }
  double() { this.next(); return (this.hi * 2097152 + (this.lo >>> 11)) / 9007199254740992; }
  word() { if (this.half !== null) { const v = this.half; this.half = null; return v; } this.next(); this.half = this.hi; return this.lo; }
  /** A whole number 0..top, top included. */
  below(top) {
    if (!top) return 0;
    const n = top + 1; let p = this.word() * n;                 // under 2^53: the engine never asks for more than two million
    let low = p % 4294967296;
    if (low < n) { const least = (4294967295 - top) % n; while (low < least) { p = this.word() * n; low = p % 4294967296; } }
    return Math.floor(p / 4294967296);
  }
  /** The same for shuffling: numbers with as many bits as top has, until one fits. */
  within(top) { const mask = 2 ** (32 - Math.clz32(top)) - 1; let v; do v = (this.word() & mask) >>> 0; while (v > top); return v; }
  gauss() {
    for (;;) {
      this.next();
      const i = this.lo & 255, minus = this.lo >>> 8 & 1, r = (this.hi & 0x1fffffff) * 8388608 + (this.lo >>> 9);
      const x = (minus ? -r : r) * WI[i];
      if (r < KI[i]) return x;
      if (!i) for (;;) { const a = -Math.log1p(-this.double()) / R, b = -Math.log1p(-this.double()); if (b + b > a * a) return Math.floor(r / 256) & 1 ? -(R + a) : R + a; }
      if ((FI[i - 1] - FI[i]) * this.double() + FI[i] < Math.exp(-.5 * x * x)) return x;
    }
  }
  _fill(s, f) { s = size(s); if (!s) return f(); let n = 1; for (const v of s) n *= v; const o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = f(); return new NA(o, s, 'f8'); }
  /** n numbers 0..1. Every frame asks for the same rows again, often a little longer or shorter, so long rows are kept. */
  row(n) {
    if (n < 256) { const o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = this.double(); return o; }
    const id = `${this.a} ${this.b} ${this.c} ${this.d} ${this.inc}`; let had = KEPT.get(id);
    if (!had || had.length < n) {
      const o = new Float64Array(Math.ceil(n * 1.1)), from = had ? had.length : 0; if (from) o.set(had);
      const start = [this.a, this.b, this.c, this.d]; if (from) this.skip(from); for (let i = from; i < o.length; i++) o[i] = this.double(); [this.a, this.b, this.c, this.d] = start;
      if (KEPT.size > 200) KEPT.clear(); KEPT.set(id, had = o);
    }
    this.skip(n);
    return had.slice(0, n);
  }
  /** As if n numbers had been drawn. */
  skip(n) {
    const full = (1n << 128n) - 1n, join = w => w.reduce((v, x, i) => v | BigInt(x) << BigInt(32 * i), 0n); let k = 0x2360ED051FC65DA44385DF649FCCF645n, c = join(this.inc), K = 1n, C = 0n;
    for (; n > 0; n = Math.floor(n / 2)) { if (n % 2) { K = K * k & full; C = C * k + c & full; } c = (k + 1n) * c & full; k = k * k & full; }
    const v = join([this.a, this.b, this.c, this.d]) * K + C & full; [this.a, this.b, this.c, this.d] = [0n, 32n, 64n, 96n].map(x => Number(v >> x & 0xffffffffn));
  }
  _rows(s, lo, wide) { s = size(s); if (!s) return lo + wide * this.double(); let n = 1; for (const v of s) n *= v; const o = this.row(n); if (lo !== 0 || wide !== 1) for (let i = 0; i < n; i++) o[i] = lo + wide * o[i]; return new NA(o, s, 'f8'); }
  random(s) { return this._rows(s, 0, 1); }
  uniform(lo = 0, hi = 1, s) {
    if (typeof lo === 'number' && typeof hi === 'number') return this._rows(s, lo, hi - lo);
    lo = arr(lo, 'f8'); hi = arr(hi, 'f8'); const n = Math.max(lo.size, hi.size);
    return arr(Array.from({ length: n }, (_, i) => { const a = lo.data[i % lo.size]; return a + (hi.data[i % hi.size] - a) * this.double(); }), 'f8');
  }
  normal(mid = 0, wide = 1, s) { return this._fill(s, () => mid + wide * this.gauss()); }
  integers(lo, hi, s) { if (hi === undefined || hi === null) { hi = lo; lo = 0; } const a = this._fill(s, () => lo + this.below(hi - lo - 1)); return a instanceof NA ? a.astype('i8') : a; }
  permutation(n) {
    const o = typeof n === 'number' ? Int32Array.from({ length: n }, (_, i) => i) : arr(n).data.slice();
    for (let i = o.length - 1; i > 0; i--) { const j = this.within(i), v = o[i]; o[i] = o[j]; o[j] = v; }
    return new NA(o, [o.length], typeof n === 'number' ? 'i8' : arr(n).kind);
  }
  choice(from, s) { const n = typeof from === 'number' ? from : from.length ?? from.size, pick = this.integers(0, n, s); if (typeof from === 'number') return pick; return pick instanceof NA ? arr(Array.from(pick.data, i => from[i])) : from[pick]; }
}
sig(Generator.prototype.random, 'size'); sig(Generator.prototype.uniform, 'low', 'high', 'size'); sig(Generator.prototype.normal, 'loc', 'scale', 'size'); sig(Generator.prototype.integers, 'low', 'high', 'size');
