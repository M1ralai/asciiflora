// The part of numpy that the engine uses: arrays with a shape, broadcasting, indexing. Always contiguous, slices are copies.
// Kinds: f4, f8, i8 (whole numbers, 32 bit here), b1. A plain number never changes the kind of an array, as in numpy 2.
import { Generator } from './random.js';

/** While a recorder is set, it may take an operation over: it gives back an array that is worked out later, or null (trace.js). -> the one before */
let card = null;
export const record = r => { const before = card; card = r; return before; };

export const BOX = { f4: Float32Array, f8: Float64Array, i8: Int32Array, b1: Uint8Array };
const size_ = s => { let n = 1; for (const x of s) n *= x; return n; };

export class NA {
  constructor(data, shape, kind) { this.data = data; this.shape = shape; this.kind = kind; }
  get size() { return this.data.length; }
  get ndim() { return this.shape.length; }
  get T() { return transpose(this); }
  get dtype() { return this.kind; }
  *[Symbol.iterator]() { for (let i = 0; i < this.shape[0]; i++) yield row(this, i); }
  astype(k) { return cast(this, kindOf(k)); }
  copy() { return new NA(this.data.slice(), this.shape, this.kind); }
  ravel() { return new NA(this.data, [this.data.length], this.kind); }
  reshape(...s) {
    if (Array.isArray(s[0])) s = s[0];
    const gap = s.indexOf(-1);
    if (gap >= 0) { s = s.slice(); s[gap] = 1; s[gap] = this.data.length / size_(s); }
    if (size_(s) !== this.data.length) throw new Error(`cannot reshape ${this.shape} into ${s}`);
    return new NA(this.data, s, this.kind);
  }
  tolist() { return this.ndim === 1 ? Array.from(this.data) : [...this].map(r => r.tolist()); }
  round(n = 0) { const k = 10 ** n; return map(this, v => even(v * k) / k); }
  tobytes() { let a = 2166136261, b = 5381; for (const v of new Uint8Array(this.data.buffer, this.data.byteOffset, this.data.byteLength)) { a = Math.imul(a ^ v, 16777619); b = Math.imul(b, 33) + v | 0; } return `${this.shape}:${a}:${b}`; }
  put(idx, v) { put(this, idx, v); }
  sum(axis, keepdims) { return reduce(this, 'sum', axis, keepdims); }
  mean(axis, keepdims) { return reduce(this, 'mean', axis, keepdims); }
  max(axis, keepdims) { return reduce(this, 'max', axis, keepdims); }
  min(axis, keepdims) { return reduce(this, 'min', axis, keepdims); }
  any() { return this.data.some(v => v); }
  all() { return this.data.every(v => v); }
}
const sig = (f, ...names) => { f.$sig = { names }; return f; };
for (const n of ['sum', 'mean', 'max', 'min']) sig(NA.prototype[n], 'axis', 'keepdims');

export const kindOf = k => ({ f4: 'f4', f8: 'f8', i8: 'i8', b1: 'b1', int: 'i8', float: 'f8', bool: 'b1' })[typeof k === 'function' ? k.$kind : k] || 'f8';
export const make = (shape, kind, fill = 0) => { const late = card?.fill(shape, kind, fill); if (late) return late; const d = new BOX[kind](size_(shape)); if (fill) d.fill(fill); return new NA(d, shape, kind); };
const cast = (a, kind) => { const late = card?.cast(a, kind); if (late) return late; if (kind !== 'i8' && kind !== 'b1') return new NA(new BOX[kind](a.data), a.shape, kind); const d = new BOX[kind](a.data.length), s = a.data; if (kind === 'b1') for (let i = 0; i < d.length; i++) d[i] = s[i] ? 1 : 0; else for (let i = 0; i < d.length; i++) d[i] = s[i]; return new NA(d, a.shape, kind); };
const even = v => { const f = Math.floor(v), d = v - f; return d < .5 ? f : d > .5 ? f + 1 : f % 2 ? f + 1 : f; };          // Python rounds halves to the even side

/** Anything -> array. Lists of numbers, of lists, of arrays. */
export function arr(x, kind) {
  if (x instanceof NA) return kind && x.kind !== kind ? cast(x, kind) : x;
  if (typeof x === 'number' || typeof x === 'boolean') { const k = kind || (typeof x === 'boolean' ? 'b1' : Number.isInteger(x) ? 'i8' : 'f8'); return new NA(BOX[k].of(+x), [], k); }
  if (!Array.isArray(x)) { if (x?.array) return arr(x.array(), kind); if (x && typeof x.valueOf() === 'number') return arr(x.valueOf(), kind || 'f8'); if (x?.[Symbol.iterator]) return arr([...x], kind); throw new TypeError('not an array: ' + x); }
  if (!x.length) return make([0], kind || 'f8');
  if (x.every(v => typeof v === 'number')) { const k = kind || (x.every(Number.isInteger) ? 'i8' : 'f8'); return new NA(BOX[k].from(x), [x.length], k); }
  if (x.every(v => typeof v === 'boolean')) return new NA(BOX[kind || 'b1'].from(x, Number), [x.length], kind || 'b1');
  const parts = x.map(v => arr(v)), s = parts[0].shape, n = parts[0].data.length;
  const k = kind || parts.reduce((k, p) => join(k, p.kind), parts[0].kind), out = new BOX[k](n * parts.length);
  parts.forEach((p, i) => { if (p.data.length !== n) throw new Error('rows of different length'); out.set(p.data, i * n); });
  return new NA(out, [x.length, ...s], k);
}
const RANK = { b1: 0, i8: 1, f4: 2, f8: 3 };
const join = (a, b) => a === b ? a : a === 'i8' && b === 'f4' || a === 'f4' && b === 'i8' ? 'f8' : RANK[a] > RANK[b] ? a : b;
const isNum = v => typeof v === 'number' || typeof v === 'boolean';

export function shapes(...s) {
  const n = Math.max(...s.map(x => x.length)), out = [];
  for (let i = 0; i < n; i++) {
    let d = 1;
    for (const x of s) { const v = x[x.length - n + i] ?? 1; if (v !== 1) { if (d !== 1 && d !== v) throw new Error(`shapes do not fit: ${s.map(x => `(${x})`).join(' ')}`); d = v; } }
    out.push(d);
  }
  return out;
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const steps = s => { const o = new Array(s.length); let k = 1; for (let i = s.length - 1; i >= 0; i--) { o[i] = k; k *= s[i]; } return o; };
/** Steps through an array as if it had the larger shape. */
const reach = (s, out) => { const st = steps(s), d = out.length - s.length; return out.map((n, i) => i < d || s[i - d] === 1 ? 0 : st[i - d]); };

/** Join neighbouring axes that every operand walks through without a jump. -> [sizes, steps of each] */
function flat(out, ways) {
  const n = [], w = ways.map(() => []);
  for (let i = 0; i < out.length; i++) {
    if (out[i] === 1) continue;
    const l = n.length - 1;
    if (l >= 0 && ways.every((s, j) => w[j][l] === s[i] * out[i])) { n[l] *= out[i]; ways.forEach((s, j) => { w[j][l] = s[i]; }); } else { n.push(out[i]); ways.forEach((s, j) => w[j].push(s[i])); }
  }
  if (!n.length) { n.push(1); w.forEach(x => x.push(0)); }
  return [n, w];
}

// ---------- elementwise. The loops below are written out per operation by compile.py ----------
/*KERNELS*/

function resultKind(op, a, b) {
  if (COMPARE.has(op)) return 'b1';
  const na = a instanceof NA, nb = b instanceof NA;
  let k = na && nb ? join(a.kind, b.kind) : na ? a.kind : b.kind;
  if (!(na && nb) && (k === 'i8' || k === 'b1')) { const v = na ? b : a; k = Number.isInteger(+v) ? (k === 'b1' && typeof v === 'boolean' ? 'b1' : 'i8') : 'f8'; }
  if ((k === 'i8' || k === 'b1') && FLOATS.has(op)) k = 'f8';
  if (k === 'b1' && !BITS.has(op)) k = 'i8';
  return k;
}
export function binary(op, a, b, into) {
  if (into) into.picks = null;
  if (card) { const late = card.binary(op, a, b, into, resultKind); if (late) return late; }
  if (into?.data.held) into.data = into.data.slice();
  if (!(a instanceof NA)) { if (Array.isArray(a)) a = arr(a); else if (typeof a !== 'boolean') a = +a; }
  if (!(b instanceof NA)) { if (Array.isArray(b)) b = arr(b); else if (typeof b !== 'boolean') b = +b; }
  if (!(a instanceof NA) && !(b instanceof NA)) return SCALAR[op](a, b);
  const kind = into ? into.kind : resultKind(op, a, b), f = KERNEL[op];
  if (!(b instanceof NA) || a instanceof NA && b.data.length === 1 && b.ndim <= a.ndim) { const v = b instanceof NA ? b.data[0] : b, o = into ? into.data : new BOX[kind](a.data.length); f.s(o, a.data, a.kind === 'f4' && kind === 'f4' ? Math.fround(v) : +v); return into || new NA(o, a.shape, kind); }
  if (!(a instanceof NA) || a.data.length === 1 && a.ndim <= b.ndim) { const v = a instanceof NA ? a.data[0] : a, o = into ? into.data : new BOX[kind](b.data.length); f.r(o, b.kind === 'f4' && kind === 'f4' ? Math.fround(v) : +v, b.data); return into || new NA(o, b.shape, kind); }
  if (same(a.shape, b.shape)) { const o = into ? into.data : new BOX[kind](a.data.length); f.v(o, a.data, b.data); return into || new NA(o, a.shape, kind); }
  const out = shapes(a.shape, b.shape), o = into ? into.data : new BOX[kind](size_(out));
  const [n, [x, y]] = flat(out, [reach(a.shape, out), reach(b.shape, out)]), last = n.length - 1, m = n[last], outer = size_(n.slice(0, last)), at = new Array(last).fill(0);
  let i = 0, j = 0;
  for (let q = 0, p = 0; q < outer; q++, p += m) {
    f.b(o, p, m, a.data, i, x[last], b.data, j, y[last]);
    for (let d = last - 1; d >= 0; d--) { i += x[d]; j += y[d]; if (++at[d] < n[d]) break; i -= x[d] * n[d]; j -= y[d] * n[d]; at[d] = 0; }
  }
  return into || new NA(o, out, kind);
}
export function unary(op, a) {
  if (Array.isArray(a)) a = arr(a);
  if (!(a instanceof NA)) return ONE[op].f(+a);
  const kind = op === 'abs' || op === 'neg' || op === 'sign' ? a.kind : a.kind === 'f4' ? 'f4' : 'f8', late = card?.unary(op, a, kind); if (late) return late; const o = new BOX[kind](a.data.length);
  ONE[op].v(o, a.data);
  return new NA(o, a.shape, kind);
}
export const map = (a, f, kind) => { const o = new BOX[kind || a.kind](a.data.length), s = a.data; for (let i = 0; i < o.length; i++) o[i] = f(s[i]); return new NA(o, a.shape, kind || a.kind); };
export const invert = a => a instanceof NA ? card?.invert(a) || map(a, a.kind === 'b1' ? v => v ? 0 : 1 : v => ~v) : ~a;

// ---------- shape ----------
export function broadcast(a, s) {
  a = arr(a); if (typeof s === 'number') s = [s];
  if (same(a.shape, s)) return a;
  const late = card?.broadcast(a, s); if (late) return late;
  shapes(a.shape, s);
  const o = new BOX[a.kind](size_(s)), d = a.data;
  if (d.length === 1) return new NA(o.fill(d[0]), s, a.kind);
  const [n, [x]] = flat(s, [reach(a.shape, s)]), last = n.length - 1, m = n[last], k = x[last], outer = size_(n.slice(0, last)), at = new Array(last).fill(0);
  for (let q = 0, p = 0, i = 0; q < outer; q++, p += m) {
    if (k === 0) o.fill(d[i], p, p + m); else if (k === 1) o.set(d.subarray(i, i + m), p); else for (let j = 0; j < m; j++) o[p + j] = d[i + j * k];
    for (let e = last - 1; e >= 0; e--) { i += x[e]; if (++at[e] < n[e]) break; i -= x[e] * n[e]; at[e] = 0; }
  }
  return new NA(o, s, a.kind);
}
function transpose(a) {
  if (a.ndim < 2) return a;
  if (a.ndim > 2) throw new Error('.T is for tables');
  const [r, c] = a.shape, o = new BOX[a.kind](r * c);
  for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) o[j * r + i] = a.data[i * c + j];
  return new NA(o, [c, r], a.kind);
}
const row = (a, i) => { if (a.ndim === 1) return a.kind === 'b1' ? !!a.data[i] : a.data[i]; const n = a.data.length / a.shape[0]; return new NA(a.data.slice(i * n, (i + 1) * n), a.shape.slice(1), a.kind); };
const axisOf = (x, n) => x < 0 ? x + n : x;
/** sizes before, along and after an axis */
const cut = (s, ax) => [size_(s.slice(0, ax)), s[ax], size_(s.slice(ax + 1))];

export function reduce(a, how, axis, keep) {
  a = arr(a);
  const late = card?.reduce(a, how, axis, keep); if (late) return late;
  const mean = how === 'mean', isInt = a.kind === 'i8' || a.kind === 'b1';
  if (axis === undefined || axis === null) {
    const d = a.data; let v;
    if (how === 'max') { v = -Infinity; for (const x of d) if (x > v) v = x; } else if (how === 'min') { v = Infinity; for (const x of d) if (x < v) v = x; } else { v = 0; for (const x of d) v += x; if (mean) v /= d.length; if (a.kind === 'f4') v = Math.fround(v); }
    return keep ? new NA(BOX[a.kind].of(v), a.shape.map(() => 1), a.kind) : v;
  }
  if (Array.isArray(axis)) { for (const x of axis.map(x => axisOf(x, a.ndim)).sort((p, q) => q - p)) a = reduce(a, how, x, true); if (keep) return a; const gone = new Set(axis.map(x => axisOf(x, a.ndim))); const s = a.shape.filter((_, i) => !gone.has(i)); return s.length ? new NA(a.data, s, a.kind) : a.data[0]; }
  axis = axisOf(axis, a.ndim);
  const [p, n, q] = cut(a.shape, axis), d = a.data, kind = isInt ? mean ? 'f8' : 'i8' : a.kind, t = new Float64Array(p * q);
  if (how === 'max' || how === 'min') t.fill(how === 'max' ? -Infinity : Infinity);
  for (let i = 0, k = 0; i < p; i++) for (let j = 0; j < n; j++) for (let l = 0, at = i * q; l < q; l++, k++, at++) { const v = d[k]; if (how === 'max') { if (v > t[at]) t[at] = v; } else if (how === 'min') { if (v < t[at]) t[at] = v; } else t[at] += v; }
  if (mean) for (let i = 0; i < t.length; i++) t[i] /= n;
  const s = a.shape.slice(); keep ? s[axis] = 1 : s.splice(axis, 1);
  return s.length ? new NA(BOX[kind].from(t), s, kind) : kind === 'f4' ? Math.fround(t[0]) : t[0];
}

// ---------- indexing ----------
export class Slice { constructor(a, b, c) { this.a = a; this.b = b; this.c = c; } }
export const S = (a = null, b = null, c = null) => new Slice(a, b, c);
export const E = Symbol('...');
export function bounds(s, n) {
  const c = s.c ?? 1, fix = (v, d) => v === null ? d : v < 0 ? Math.max(v + n, c < 0 ? -1 : 0) : Math.min(v, c < 0 ? n - 1 : n);
  const a = fix(s.a, c < 0 ? n - 1 : 0), b = fix(s.b, c < 0 ? -1 : n);
  return [a, c, Math.max(0, Math.ceil((b - a) / c))];
}
/** What an index picks: {base, dims: [{n, step} or {n, at: offsets}]} */
function plan(a, idx) {
  let used = 0;
  for (const i of idx) if (i !== null && i !== E) used += i instanceof NA && i.kind === 'b1' ? i.ndim : 1;
  if (!idx.includes(E)) idx = [...idx, E];
  const st = steps(a.shape), dims = [], lists = []; let base = 0, ax = 0, spot = -1;
  for (let i of idx) {
    if (Array.isArray(i)) i = arr(i);
    if (i === null) dims.push({ n: 1, step: 0 });
    else if (i === E) for (let k = a.ndim - used; k > 0; k--, ax++) dims.push({ n: a.shape[ax], step: st[ax] });
    else if (i instanceof Slice) { const [from, c, n] = bounds(i, a.shape[ax]); base += from * st[ax]; dims.push({ n, step: c * st[ax] }); ax++; }
    else if (i instanceof NA && i.kind === 'b1') {                                     // a mask over one or more axes
      const m = i.data, k = i.ndim, unit = st[ax + k - 1]; let n = 0;
      if (i.picks?.unit === unit) { if (spot < 0) { spot = dims.length; dims.push(null); } lists.push([i.picks.at, [i.picks.at.length]]); ax += k; continue; }   // the same mask is mostly used several times
      for (let j = 0; j < i.ndim; j++) if (i.shape[j] !== a.shape[ax + j]) throw new Error(`mask (${i.shape}) does not fit (${a.shape})`);
      for (let j = 0; j < m.length; j++) n += m[j];
      const at = new Int32Array(n); n = 0;
      for (let j = 0; j < m.length; j++) if (m[j]) at[n++] = j * unit;
      i.picks = { unit, at };
      if (spot < 0) { spot = dims.length; dims.push(null); } lists.push([at, [at.length]]); ax += k;
    } else if (i instanceof NA && i.ndim) {
      const n = a.shape[ax], s = st[ax], at = Int32Array.from(i.data, v => { if (v < -n || v >= n) throw new Error(`index ${v} is out of range (${n})`); return (v < 0 ? v + n : v) * s; });
      if (spot < 0) { spot = dims.length; dims.push(null); } lists.push([at, i.shape]); ax++;
    } else { let v = i instanceof NA ? i.data[0] : +i; if (v < 0) v += a.shape[ax]; if (!(v >= 0 && v < a.shape[ax])) throw new Error(`index ${v} is out of range (${a.shape})`); base += v * st[ax]; ax++; }
  }
  let shape = null;
  if (lists.length) {
    shape = lists.length === 1 ? lists[0][1] : shapes(...lists.map(l => l[1]));
    const at = new Int32Array(size_(shape));
    if (lists.length === 1) at.set(lists[0][0]); else for (const [o, s] of lists) { const w = same(s, shape) ? o : broadcast(new NA(o, s, 'i8'), shape).data; for (let j = 0; j < at.length; j++) at[j] += w[j]; }
    dims[spot] = { n: at.length, at, shape };
  }
  return { base, dims, shape: dims.flatMap(d => d.shape || [d.n]) };
}
function walk(dims, base, visit) {
  dims = dims.filter(d => d.n !== 1 || d.at);
  if (!dims.length) dims = [{ n: 1, step: 0 }];
  let k = 0; const last = dims.length - 1;
  const go = (i, from) => {
    const d = dims[i];
    if (i === last) { visit(from, d, k); k += d.n; return; }
    for (let j = 0; j < d.n; j++) go(i + 1, from + (d.at ? d.at[j] : j * d.step));
  };
  if (dims.every(d => d.n)) go(0, base);
}
export function take(a, ...idx) {
  const late = card?.take(a, idx); if (late) return late;
  const { base, dims, shape } = plan(a, idx), d = a.data;
  if (!dims.length) return a.kind === 'b1' ? !!d[base] : d[base];
  const o = new BOX[a.kind](size_(shape));
  walk(dims, base, (from, { n, step, at }, k) => {
    if (at) for (let j = 0; j < n; j++) o[k + j] = d[from + at[j]];
    else if (step === 1) { if (n < 12) for (let j = 0; j < n; j++) o[k + j] = d[from + j]; else o.set(d.subarray(from, from + n), k); }
    else for (let j = 0; j < n; j++) o[k + j] = d[from + j * step];
  });
  return new NA(o, shape, a.kind);
}
export function put(a, idx, v) {
  a.picks = null; if (card?.put(a, idx, v)) return; if (a.data.held) a.data = a.data.slice();
  const { base, dims, shape } = plan(a, idx), d = a.data;
  if (v instanceof NA || Array.isArray(v)) v = broadcast(arr(v), shape).data; else v = +v;
  const one = typeof v === 'number';
  walk(dims, base, (from, { n, step, at }, k) => { for (let j = 0; j < n; j++) d[from + (at ? at[j] : j * step)] = one ? v : v[k + j]; });
}

// ---------- functions ----------
export function matmul(a, b) {
  a = arr(a); b = arr(b);
  const kind = join(a.kind, b.kind), one = a.ndim === 1, col = b.ndim === 1;
  if (b.ndim > 2) throw new Error('matmul: the right side must be a table');
  const late = card?.matmul(a, b, kind); if (late) return late; const x = a.data, y = b.data;
  const n = a.shape[a.ndim - 1], c = col ? 1 : b.shape[1], r = x.length / n;
  if (b.shape[0] !== n) throw new Error(`matmul: (${a.shape}) @ (${b.shape})`);
  const o = new BOX[kind](r * c);
  if (n === 3 && c === 3) {
    const [p, q, s, t, u, v, w, z, e] = y;
    for (let i = 0; i < o.length; i += 3) { const f = x[i], g = x[i + 1], h = x[i + 2]; o[i] = f * p + g * t + h * w; o[i + 1] = f * q + g * u + h * z; o[i + 2] = f * s + g * v + h * e; }
  } else for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) { let v = 0; for (let k = 0; k < n; k++) v += x[i * n + k] * y[k * c + j]; o[i * c + j] = v; }
  const s = [...(one ? [] : a.shape.slice(0, -1)), ...(col ? [] : [c])];
  return s.length ? new NA(o, s, kind) : o[0];
}
export function clip(a, lo, hi) {
  if (isNum(a)) return Math.min(Math.max(a, lo ?? -Infinity), hi ?? Infinity);
  a = arr(a);
  if (lo instanceof NA || hi instanceof NA) { if (lo !== null) a = binary('max', a, lo); return hi === null ? a : binary('min', a, hi); }
  const kind = a.kind === 'i8' && !(Number.isInteger(lo ?? 0) && Number.isInteger(hi ?? 0)) ? 'f8' : a.kind, late = card?.clip(a, lo, hi, kind); if (late) return late;
  const o = new BOX[kind](a.data.length), s = a.data; lo ??= -Infinity; hi ??= Infinity;
  if (kind === 'f4') { lo = Math.fround(lo); hi = Math.fround(hi); }
  for (let i = 0; i < o.length; i++) { const v = s[i]; o[i] = v < lo ? lo : v > hi ? hi : v; }
  return new NA(o, a.shape, kind);
}
export function where(c, a, b) {
  if (!(c instanceof NA) && !Array.isArray(c)) c = arr(!!c);
  c = arr(c);
  const na = a instanceof NA || Array.isArray(a), nb = b instanceof NA || Array.isArray(b);
  if (na) a = arr(a); if (nb) b = arr(b);
  const kind = na && nb ? join(a.kind, b.kind) : na ? resultKind('max', a, typeof b === 'boolean' ? b : +b) : nb ? resultKind('max', typeof a === 'boolean' ? a : +a, b) : typeof a === 'boolean' && typeof b === 'boolean' ? 'b1' : Number.isInteger(+a) && Number.isInteger(+b) ? 'i8' : 'f8';
  const s = shapes(c.shape, na ? a.shape : [], nb ? b.shape : []), late = card?.where(c, a, b, kind); if (late) return late;
  c = broadcast(c, s).data; const x = na ? broadcast(a, s).data : +a, y = nb ? broadcast(b, s).data : +b, o = new BOX[kind](c.length);
  for (let i = 0; i < o.length; i++) o[i] = c[i] ? na ? x[i] : x : nb ? y[i] : y;
  return s.length ? new NA(o, s, kind) : o[0];
}
export function stack(list, axis = 0) {
  list = [...list].map(x => arr(x));
  const n = list[0].ndim + 1; axis = axisOf(axis, n);
  const s = list[0].shape, kind = list.reduce((k, x) => join(k, x.kind), list[0].kind), m = list.length, late = card?.stack(list, axis, [...s.slice(0, axis), m, ...s.slice(axis)], kind); if (late) return late; const q = size_(s.slice(axis)), p = size_(s.slice(0, axis)), o = new BOX[kind](p * m * q);
  list.forEach((x, k) => { if (!same(x.shape, s)) throw new Error(`stack: (${x.shape}) beside (${s})`); const d = x.data; if (q === 1) for (let i = 0, j = k; i < p; i++, j += m) o[j] = d[i]; else for (let i = 0; i < p; i++) o.set(d.subarray(i * q, (i + 1) * q), (i * m + k) * q); });
  return new NA(o, [...s.slice(0, axis), m, ...s.slice(axis)], kind);
}
export function concatenate(list, axis = 0) {
  list = [...list].map(x => arr(x)); axis = axisOf(axis, list[0].ndim);
  const kind = list.reduce((k, x) => join(k, x.kind), list[0].kind), s = list[0].shape.slice(), p = size_(s.slice(0, axis)), q = size_(s.slice(axis + 1));
  s[axis] = list.reduce((n, x) => n + x.shape[axis], 0);
  const late = card?.concatenate(list, axis, s, kind); if (late) return late; const o = new BOX[kind](size_(s)), line = s[axis] * q; let from = 0;
  for (const x of list) { const w = x.shape[axis] * q; for (let i = 0; i < p; i++) o.set(x.data.subarray(i * w, (i + 1) * w), i * line + from); from += w; }
  return new NA(o, s, kind);
}
export function cross(a, b) {
  a = arr(a); b = arr(b);
  const s = shapes(a.shape, b.shape), kind = join(a.kind, b.kind), late = card?.cross(a, b, s, kind); if (late) return late; const x = broadcast(a, s).data, y = broadcast(b, s).data, o = new BOX[kind](x.length);
  for (let i = 0; i < o.length; i += 3) { const p = x[i], q = x[i + 1], r = x[i + 2], u = y[i], v = y[i + 1], w = y[i + 2]; o[i] = q * w - r * v; o[i + 1] = r * u - p * w; o[i + 2] = p * v - q * u; }
  return new NA(o, s, kind);
}
export function norm(a, axis, keepdims) {
  a = arr(a);
  if (axis === undefined || axis === null) { let v = 0; for (const x of a.data) v += x * x; v = Math.sqrt(v); return a.kind === 'f4' ? Math.fround(v) : v; }
  const late = card?.reduce(a, 'norm', axis, keepdims); if (late) return late; axis = axisOf(axis, a.ndim);
  const [p, n, q] = cut(a.shape, axis), t = new Float64Array(p * q), d = a.data, kind = a.kind === 'f4' ? 'f4' : 'f8';
  if (q === 1) for (let i = 0, k = 0; i < p; i++) { let v = 0; for (let j = 0; j < n; j++, k++) v += d[k] * d[k]; t[i] = v; }
  else for (let i = 0, k = 0; i < p; i++) for (let j = 0; j < n; j++) for (let l = 0, at = i * q; l < q; l++, at++, k++) t[at] += d[k] * d[k];
  for (let i = 0; i < t.length; i++) t[i] = Math.sqrt(t[i]);
  const s = a.shape.slice(); keepdims ? s[axis] = 1 : s.splice(axis, 1);
  return s.length ? new NA(BOX[kind].from(t), s, kind) : t[0];
}
export function unit(v) {
  v = arr(v, 'f4'); const late = card?.unit(v); if (late) return late;
  const n = v.shape[v.ndim - 1], d = v.data, o = new Float32Array(d.length);
  if (n === 3) for (let i = 0; i < d.length; i += 3) { const x = d[i], y = d[i + 1], z = d[i + 2], l = Math.max(Math.sqrt(x * x + y * y + z * z), 1e-8); o[i] = x / l; o[i + 1] = y / l; o[i + 2] = z / l; }
  else for (let i = 0; i < d.length; i += n) { let l = 0; for (let j = 0; j < n; j++) l += d[i + j] ** 2; l = Math.max(Math.sqrt(l), 1e-8); for (let j = 0; j < n; j++) o[i + j] = d[i + j] / l; }
  return new NA(o, v.shape, 'f4');
}
export function linspace(a, b, n = 50, endpoint = true, dtype) {
  if (a instanceof NA) a = a.data[0]; if (b instanceof NA) b = b.data[0];
  const kind = dtype ? kindOf(dtype) : 'f8', o = new BOX[kind](n), step = (b - a) / (endpoint ? Math.max(n - 1, 1) : n);
  for (let i = 0; i < n; i++) o[i] = a + i * step;
  if (endpoint && n > 1) o[n - 1] = b;
  return new NA(o, [n], kind);
}
export function arange(a, b, c = 1) { if (b === undefined) { b = a; a = 0; } const n = Math.max(0, Math.ceil((b - a) / c)), k = [a, b, c].every(Number.isInteger) ? 'i8' : 'f8', o = new BOX[k](n); for (let i = 0; i < n; i++) o[i] = a + i * c; return new NA(o, [n], k); }
export function gradient(a, axis) {
  a = arr(a); if (axis === undefined || axis === null) { if (a.ndim > 1) return a.shape.map((_, i) => gradient(a, i)); axis = 0; } axis = axisOf(axis, a.ndim);
  const kind = a.kind === 'f4' ? 'f4' : 'f8', late = card?.gradient(a, axis, kind); if (late) return late;
  const [p, n, q] = cut(a.shape, axis), d = a.data, o = new BOX[kind](d.length);
  if (n < 2) throw new Error('gradient needs two or more rows');
  for (let i = 0; i < p; i++) for (let j = 0; j < n; j++) { const at = (i * n + j) * q, u = j ? at - q : at, v = j < n - 1 ? at + q : at, k = j && j < n - 1 ? .5 : 1; for (let l = 0; l < q; l++) o[at + l] = (d[v + l] - d[u + l]) * k; }
  return new NA(o, a.shape, kind);
}
/** The same along uneven steps x. */
function slope(f, x) {
  const n = f.size, d = f.data, p = x.data, o = new Float64Array(n);
  o[0] = (d[1] - d[0]) / (p[1] - p[0]); o[n - 1] = (d[n - 1] - d[n - 2]) / (p[n - 1] - p[n - 2]);
  for (let i = 1; i < n - 1; i++) { const a = p[i] - p[i - 1], b = p[i + 1] - p[i]; o[i] = (a * a * d[i + 1] + (b * b - a * a) * d[i] - b * b * d[i - 1]) / (a * b * (a + b)); }
  return new NA(o, [n], 'f8');
}
export function cumsum(a, axis, dtype) {
  a = arr(a); if (axis === undefined || axis === null) { a = a.ravel(); axis = 0; } axis = axisOf(axis, a.ndim);
  const [p, n, q] = cut(a.shape, axis), d = a.data, kind = dtype ? kindOf(dtype) : a.kind === 'b1' ? 'i8' : a.kind, o = new BOX[kind](d.length);
  for (let i = 0; i < p; i++) for (let l = 0; l < q; l++) { let v = 0; for (let j = 0, at = i * n * q + l; j < n; j++, at += q) { v = o[at] = v + d[at]; if (kind === 'f4') v = o[at]; } }
  return new NA(o, a.shape, kind);
}
export function diff(a, axis = -1) { a = arr(a); axis = axisOf(axis, a.ndim); const ix = k => a.shape.map((_, i) => i === axis ? k : S()); return binary('sub', take(a, ...ix(S(1))), take(a, ...ix(S(null, -1)))); }
export function interp(x, xp, fp) {
  if (card && !isNum(x)) { const late = card.interp(arr(x), arr(xp), arr(fp)); if (late) return late; }
  xp = arr(xp).data; fp = arr(fp).data;
  const n = xp.length, one = v => { if (v <= xp[0]) return fp[0]; if (v >= xp[n - 1]) return fp[n - 1]; let a = 0, b = n - 1; while (b - a > 1) { const m = a + b >> 1; xp[m] <= v ? a = m : b = m; } return fp[a] + (fp[b] - fp[a]) * (v - xp[a]) / (xp[b] - xp[a]); };
  return isNum(x) ? one(x) : map(arr(x), one, 'f8');
}
export function repeat(a, n, axis) {
  a = arr(a); if (axis === undefined || axis === null) { a = a.ravel(); axis = 0; } axis = axisOf(axis, a.ndim);
  const m = a.shape[axis], at = []; for (let i = 0; i < m; i++) for (let j = isNum(n) ? n : arr(n).data[i]; j > 0; j--) at.push(i);
  return take(a, ...a.shape.map((_, i) => i === axis ? arr(at, 'i8') : S()));
}
export function pad(a, w, mode = 'constant') {
  a = arr(a); if (isNum(w)) w = a.shape.map(() => [w, w]); else if (isNum(w[0])) w = a.shape.map(() => w);
  for (let i = 0; i < a.ndim; i++) {
    const [p, q] = w[i], n = a.shape[i]; if (!p && !q) continue;
    if (mode === 'edge') { const at = new Int32Array(n + p + q); for (let j = 0; j < at.length; j++) at[j] = Math.min(Math.max(j - p, 0), n - 1); a = take(a, ...a.shape.map((_, k) => k === i ? new NA(at, [at.length], 'i8') : S())); }
    else { const s = k => a.shape.map((v, j) => j === i ? k : v); a = concatenate([make(s(p), a.kind), a, make(s(q), a.kind)], i); }
  }
  return a;
}
export function argsort(a, axis = -1) {
  a = arr(a);
  if (a.ndim !== 1) throw new Error('argsort is for rows');
  const d = a.data; return new NA(Int32Array.from(d, (_, i) => i).sort((p, q) => d[p] - d[q] || p - q), a.shape, 'i8');
}
export function argmin(a, axis) {
  a = arr(a); const late = card?.argmin(a, axis); if (late) return late; if (axis === undefined) { let k = 0; a.data.forEach((v, i) => { if (v < a.data[k]) k = i; }); return k; }
  axis = axisOf(axis, a.ndim); const [p, n, q] = cut(a.shape, axis), o = new Int32Array(p * q);
  for (let i = 0; i < p; i++) for (let l = 0; l < q; l++) { let b = Infinity; for (let j = 0; j < n; j++) { const v = a.data[(i * n + j) * q + l]; if (v < b) { b = v; o[i * q + l] = j; } } }
  return new NA(o, a.shape.filter((_, i) => i !== axis), 'i8');
}
export function einsum(how, a, b) {
  a = arr(a); b = arr(b); if (card) { if (how === 'nmi,nmi->nm') return reduce(binary('mul', a, b), 'sum', -1); if (how === 'nj,nij->ni') return reduce(binary('mul', take(a, S(), null), b), 'sum', -1); }
  const kind = join(a.kind, b.kind), x = a.data, y = b.data, [n, m] = a.shape;
  if (how === 'nmi,nmi->nm') { const c = a.shape[2], o = new BOX[kind](n * m); for (let i = 0, k = 0; i < o.length; i++) { let v = 0; for (let j = 0; j < c; j++, k++) v += x[k] * y[k]; o[i] = v; } return new NA(o, [n, m], kind); }
  if (how === 'mij,mj->mi') { const c = a.shape[2], o = new BOX[kind](n * m); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { let v = 0; for (let k = 0; k < c; k++) v += x[(i * m + j) * c + k] * y[i * c + k]; o[i * m + j] = v; } return new NA(o, [n, m], kind); }
  if (how === 'nj,nij->ni') { const r = b.shape[1], o = new BOX[kind](n * r); for (let i = 0; i < n; i++) for (let j = 0; j < r; j++) { let v = 0; for (let k = 0; k < m; k++) v += x[i * m + k] * y[(i * r + j) * m + k]; o[i * r + j] = v; } return new NA(o, [n, r], kind); }
  throw new Error('einsum: ' + how);
}
export const meshgrid = sig((a, b, indexing = 'xy') => { a = arr(a); b = arr(b); const n = a.size, m = b.size; return indexing === 'ij' ? [broadcast(a.reshape(n, 1), [n, m]), broadcast(b, [n, m])] : [broadcast(a, [m, n]), broadcast(b.reshape(m, 1), [m, n])]; }, 'a', 'b', 'indexing');

// ---------- np ----------
const F = n => a => unary(n, a), B = n => (a, b) => binary(n, a, b), zeros = (s, dtype) => make(isNum(s) ? [s] : [...s], dtype ? kindOf(dtype) : 'f8');
const like = v => sig((a, dtype) => { a = arr(a); return make(a.shape, dtype ? kindOf(dtype) : a.kind, v); }, 'a', 'dtype');
export const np = {
  pi: Math.PI, inf: Infinity, newaxis: null, float32: 'f4', float64: 'f8', int32: 'i8', int64: 'i8', int16: 'i8', uint8: 'i8', ndarray: NA,
  ...Object.fromEntries(['sin', 'cos', 'tan', 'exp', 'log', 'sqrt', 'abs', 'floor', 'ceil', 'arctan', 'arcsin', 'arccos', 'sign', 'tanh', 'rint'].map(n => [n, F(n)])),
  arctan2: B('atan2'), hypot: B('hypot'), minimum: B('min'), maximum: B('max'), mod: B('mod'),
  clip, where, cross, interp, einsum, meshgrid, argsort, argmin: sig(argmin, 'a', 'axis'),
  linspace: sig(linspace, 'start', 'stop', 'num', 'endpoint', 'dtype'), arange, stack: sig(stack, 'arrays', 'axis'), concatenate: sig(concatenate, 'arrays', 'axis'),
  gradient: sig((f, x, axis) => x === undefined || x === null ? gradient(f, axis) : isNum(x) ? binary('div', gradient(f, axis), x) : slope(arr(f), arr(x)), 'f', 'x', 'axis'), cumsum: sig(cumsum, 'a', 'axis', 'dtype'), diff: sig(diff, 'a', 'axis'), repeat: sig(repeat, 'a', 'repeats', 'axis'), pad: sig(pad, 'a', 'w', 'mode'),
  broadcast_to: broadcast, broadcast_shapes: shapes, shape: x => x instanceof NA ? x.shape : Array.isArray(x) ? arr(x).shape : [],
  array: sig((x, dtype) => { const a = arr(x, dtype && kindOf(dtype)); return a === x ? a.copy() : a; }, 'x', 'dtype'), asarray: sig((x, dtype) => arr(x, dtype && kindOf(dtype)), 'x', 'dtype'),
  zeros: sig(zeros, 'shape', 'dtype'), ones: sig((s, dtype) => make(isNum(s) ? [s] : [...s], dtype ? kindOf(dtype) : 'f8', 1), 'shape', 'dtype'),
  full: sig((s, v, dtype) => make(isNum(s) ? [s] : [...s], dtype ? kindOf(dtype) : Number.isInteger(v) ? 'i8' : 'f8', +v), 'shape', 'v', 'dtype'),
  zeros_like: like(0), ones_like: like(1), full_like: (a, v) => make(arr(a).shape, arr(a).kind, v),
  eye: n => { const a = make([n, n], 'f8'); for (let i = 0; i < n; i++) a.data[i * n + i] = 1; return a; },
  take: (a, i, axis = 0) => take(a, ...a.shape.map((_, k) => k === axis ? arr(i) : S())),
  mean: sig((a, axis, keepdims) => reduce(a, 'mean', axis, keepdims), 'a', 'axis', 'keepdims'), sum: sig((a, axis, keepdims) => reduce(a, 'sum', axis, keepdims), 'a', 'axis', 'keepdims'),
  min: sig((a, axis, keepdims) => reduce(a, 'min', axis, keepdims), 'a', 'axis', 'keepdims'), max: sig((a, axis, keepdims) => reduce(a, 'max', axis, keepdims), 'a', 'axis', 'keepdims'),
  ptp: a => reduce(a, 'max') - reduce(a, 'min'), setdiff1d: (a, b) => { const gone = new Set(b instanceof NA ? b.data : b), k = arr(a).data.filter(v => !gone.has(v)); return new NA(k, [k.length], arr(a).kind); },
  hanning: n => map(arange(n), i => .5 - .5 * Math.cos(2 * Math.PI * i / (n - 1)), 'f8'),
  convolve: (a, w, mode) => { a = arr(a).data; w = arr(w).data; if (mode !== 'valid') throw new Error('convolve: ' + mode); const n = a.length - w.length + 1, o = new Float64Array(n); for (let i = 0; i < n; i++) for (let j = 0; j < w.length; j++) o[i] += a[i + j] * w[w.length - 1 - j]; return new NA(o, [n], 'f8'); },
  mgrid: { grid: (...s) => { const ax = s.map(({ a, b, c }) => c && typeof c === 'object' ? linspace(a, b, c.im) : arange(a, b, c ?? 1)), n = ax.map(x => x.size); return ax.map((x, i) => broadcast(x.reshape(n.map((v, j) => i === j ? v : 1)), n)); } },
  linalg: { norm: sig(norm, 'x', 'axis', 'keepdims') },
  random: { default_rng: seed => new Generator(seed) },
};
export const f32 = x => arr(x, 'f4');
