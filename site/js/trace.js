// Drawing code on the graphics card, without writing it twice. While a recorder is switched on (nd.js: record), operations on large arrays are not worked
// out but written down. What a drawing hands to the scene is then a formula per point: it becomes a shader and the card works out all points at once.
// Whatever cannot be written down asks an array for its .data, and then the processor works out just that part, with the same loops as ever.
import { BOX, E, NA, Slice, argmin, arr, binary, bounds, broadcast, clip, concatenate, cross, gradient, interp, kindOf, matmul, norm, record, reduce, shapes, stack, take, unary, unit, where } from './nd.js';

const LEAST = 600, LARGE = 4096;                                 // smaller arrays than LEAST are quicker on the processor. LARGE ones get a texture of their own
const sizeOf = s => { let n = 1; for (const x of s) n *= x; return n; }, same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]), axisOf = (x, n) => x < 0 ? x + n : x;
let ids = 0;
class Node { constructor(op, args, shape, kind, how, again) { this.id = ++ids; this.op = op; this.args = args; this.shape = shape; this.kind = kind; this.how = how; this.again = again; this.data = null; } }

/** An array that is not worked out yet. It behaves like any other: the first look at .data does the work. */
export class Late extends NA {
  constructor(node) { super(null, node.shape, node.kind); this.n = node; }
  get data() { return this.n ? work(this.n) : this._; }
  set data(v) { this._ = v; if (v) this.n = null; }
  get late() { return !!this.n && !this.n.data; }
  get size() { return sizeOf(this.shape); }
  copy() { return this.n ? new Late(this.n) : super.copy(); }
  ravel() { return this.reshape(this.size); }
  reshape(...s) {
    if (!this.n) return super.reshape(...s);
    if (Array.isArray(s[0])) s = s[0]; s = s.slice(); const gap = s.indexOf(-1); if (gap >= 0) { s[gap] = 1; s[gap] = this.size / sizeOf(s); }
    if (sizeOf(s) !== this.size) throw new Error(`cannot reshape ${this.shape} into ${s}`);
    return same(s, this.shape) ? new Late(this.n) : late('reshape', [this], s, this.kind, null, a => a.reshape(s));
  }
  *[Symbol.iterator]() { for (let i = 0; i < this.shape[0]; i++) yield take(this, i); }
}
const waiting = a => a instanceof Late && a.n && !a.n.data;
function nodeOf(a) {
  if (a instanceof Late && a.n) return a.n;
  const d = a.data; if (a.node?.data !== d) { a.node = new Node('leaf', [], a.shape, a.kind); a.node.data = d; d.held = true; } return a.node;      // held: whoever writes into it takes a copy first
}
const late = (op, args, shape, kind, how, again) => new Late(new Node(op, args.map(nodeOf), shape, kind, how, again));
/** The processor's way: everything a formula needs, worked out once and kept. */
function work(n) {
  if (n.data) return n.data;
  if (trace.press && sizeOf(n.shape) <= 1 << 21 && effort(n) > HEAVY) { const d = trace.press.fetch(n); if (d) { n.data = d; n.args = []; return d; } }
  const before = record(null); trace.forced += sizeOf(n.shape); if (trace.why) { const k = n.op + ' ' + new Error().stack.split('\n').slice(3, 9).map(s => s.trim().split(/[ (]/)[1]).join('<'); trace.why[k] = (trace.why[k] || 0) + sizeOf(n.shape); }
  try { const r = n.again(...n.args.map(a => new NA(work(a), a.shape, a.kind))); n.data = r.data; n.args = []; return n.data; } finally { record(before); }
}
/** press: the card, while a picture is being drawn. Heavy work whose result the processor needs (a mask, for example) is done there and read back. */
export const trace = { forced: 0, why: null, press: null };
const HEAVY = 1 << 20;
/** How many numbers would have to be worked out for this one */
function effort(n) { const seen = new Set(), go = x => { if (x.data || x.baked || seen.has(x)) return 0; seen.add(x); let k = sizeOf(x.shape); for (const a of x.args) { if (k > HEAVY) break; k += go(a); } return k; }; return go(n); }

// ---------- writing down: one function per operation of nd.js. null = the processor does it ----------
const big = (a, s) => waiting(a) || sizeOf(s) >= LEAST, isNum = v => typeof v === 'number' || typeof v === 'boolean';
const list = v => Array.isArray(v) ? arr(v) : v, constant = v => arr(+v, 'f8'), floats = k => k === 'f4' || k === 'f8';
/** x becomes the array that was written down, for x += y and x[...] = y */
function become(x, node) { if (x instanceof Late) { x._ = null; x.n = node; } else { delete x.data; Object.setPrototypeOf(x, Late.prototype); x._ = null; x.n = node; } return x; }
/** What an index takes from every axis, or null when it depends on the numbers themselves (a mask). */
function parts(shape, idx) {
  let used = 0; for (const i of idx) if (i !== null && i !== E) { if (i instanceof NA && i.kind === 'b1') return null; used++; }
  if (!idx.includes(E)) idx = [...idx, E]; const axes = [], out = []; let ax = 0, first = null;
  for (let i of idx) {
    if (Array.isArray(i)) { i = arr(i); if (i.kind === 'b1') return null; }
    if (i === null) out.push(1); else if (i === E) for (let k = shape.length - used; k > 0; k--, ax++) { axes.push({ from: 0, step: 1, at: out.length }); out.push(shape[ax]); }
    else if (i instanceof Slice) { const [from, step, n] = bounds(i, shape[ax++]); axes.push({ from, step, at: out.length }); out.push(n); }
    else if (i instanceof NA && i.ndim) { if (i.kind !== 'i8' || first && !same(first.list.shape, i.shape)) return null; const x = { list: i, at: first ? first.at : out.length, n: shape[ax++] }; if (!first) { first = x; out.push(...i.shape); } axes.push(x); }
    else { let v = i instanceof NA ? i.data[0] : +i; if (v < 0) v += shape[ax]; if (!(v >= 0 && v < shape[ax])) return null; axes.push({ one: v }); ax++; }
  }
  return { axes, out };
}
export const recorder = {
  binary(op, a, b, into, kindFor) {
    a = list(a); b = list(b); const na = a instanceof NA, nb = b instanceof NA; if (!na && !nb) return null;
    const s = na && nb ? shapes(a.shape, b.shape) : na ? a.shape : b.shape; if (!(waiting(a) || waiting(b) || sizeOf(s) >= LEAST)) return null;
    if (/_$|xor/.test(op) && !((na ? a.kind === 'b1' : typeof a === 'boolean') && (nb ? b.kind === 'b1' : typeof b === 'boolean'))) return null;
    const kind = into ? into.kind : kindFor(op, a, b); if (into && !same(s, into.shape)) return null;
    const how = { op, power: op === 'pow' && !nb && Number.isInteger(+b) && Math.abs(b) <= 6 ? +b : null }, one = v => v instanceof NA ? v : typeof v === 'boolean' ? arr(v) : constant(v);
    const r = late('binary', [one(a), one(b)], s, kind, how, (x, y) => { const v = binary(op, na ? x : a, nb ? y : b); return v.kind === kind ? v : v.astype(kind); });
    return into ? become(into, r.n) : r;
  },
  unary: (op, a, kind) => big(a, a.shape) ? late('unary', [a], a.shape, kind, { op }, x => unary(op, x)) : null,
  invert: a => a.kind === 'b1' && big(a, a.shape) ? late('not', [a], a.shape, 'b1', null, x => { const o = x.copy(); for (let i = 0; i < o.data.length; i++) o.data[i] = o.data[i] ? 0 : 1; return o; }) : null,
  cast: (a, kind) => waiting(a) ? late('cast', [a], a.shape, kind, null, x => x.astype(kind)) : null,
  broadcast(a, s) { if (!big(a, s)) return null; const t = shapes(a.shape, s); return same(t, s) ? late('broadcast', [a], s, a.kind, null, x => { const r = broadcast(x, s); return r === x ? x.copy() : r; }) : null; },
  fill: (s, kind, v) => sizeOf(s) >= LEAST ? late('broadcast', [arr(v, kind)], s, kind, null, x => broadcast(x, s)) : null,
  clip(a, lo, hi, kind) { return big(a, a.shape) ? late('clip', [a, constant(lo ?? -3e38), constant(hi ?? 3e38)], a.shape, kind, null, x => clip(x, lo, hi)) : null; },
  where(c, a, b, kind) {
    const one = v => v instanceof NA ? v : typeof v === 'boolean' ? arr(v) : arr(v, Number.isInteger(v) ? 'i8' : 'f8'), x = one(a), y = one(b), s = shapes(c.shape, x.shape, y.shape);
    return big(c, s) || waiting(x) || waiting(y) ? late('where', [c, x, y], s, kind, null, (p, q, r) => { const v = where(p, a instanceof NA ? q : a, b instanceof NA ? r : b); return v.kind === kind ? v : v.astype(kind); }) : null;
  },
  stack(all, axis, shape, kind) { return all.some(waiting) || sizeOf(shape) >= LEAST ? late('stack', all, shape, kind, { axis }, (...x) => stack(x, axis)) : null; },
  concatenate(all, axis, shape, kind) { return all.some(waiting) && all.length < 5 ? late('join', all, shape, kind, { axis, sizes: all.map(a => a.shape[axis]) }, (...x) => concatenate(x, axis)) : null; },
  cross(a, b, s, kind) { return waiting(a) || waiting(b) || sizeOf(s) >= LEAST ? late('cross', [a, b], s, kind, null, (x, y) => cross(x, y)) : null; },
  unit: v => v.shape.at(-1) === 3 && big(v, v.shape) ? late('unit', [v], v.shape, 'f4', null, x => unit(x)) : null,
  /** Sums, means, largest and smallest, over a short axis */
  reduce(a, how, axis, keep) {
    if (axis === undefined || axis === null || Array.isArray(axis) || !waiting(a)) return null; const ax = axisOf(axis, a.ndim), n = a.shape[ax]; if (n > 256 || !floats(a.kind)) return null;
    const s = a.shape.slice(); keep ? s[ax] = 1 : s.splice(ax, 1); if (!s.length || sizeOf(s) < 256) return null;
    return late('reduce', [a], s, how === 'norm' && a.kind !== 'f4' ? 'f8' : a.kind, { how, ax, n, keep }, x => how === 'norm' ? norm(x, ax, keep) : reduce(x, how, ax, keep));
  },
  argmin(a, axis) {
    if (axis === undefined || a.ndim < 2 || !waiting(a)) return null; const ax = axisOf(axis, a.ndim), n = a.shape[ax]; if (n > 40) return null;
    return late('argmin', [a], a.shape.filter((_, i) => i !== ax), 'i8', { ax, n }, x => argmin(x, ax));
  },
  matmul(a, b, kind) {
    const n = a.shape.at(-1); if (!(waiting(a) || a.size >= LEAST) || n > 256 || a.ndim < 2 || b.ndim > 2 || b.shape[0] !== n) return null; const s = [...a.shape.slice(0, -1), ...b.shape.slice(1)];
    return late('matmul', [a, b], s, kind, { n }, (x, y) => matmul(x, y));
  },
  gradient(a, axis, kind) { return big(a, a.shape) && a.shape[axis] > 1 ? late('gradient', [a], a.shape, kind, { axis }, x => gradient(x, axis)) : null; },
  interp: (x, xp, fp) => big(x, x.shape) && xp.size < LARGE && xp.data && fp.data ? late('interp', [x, xp, fp], x.shape, 'f8', { n: xp.size }, (a, b, c) => interp(a, b, c)) : null,
  take(a, idx) {
    if (!(a instanceof NA)) return null; const p = parts(a.shape, idx); if (!p || !p.out.length || !(waiting(a) || sizeOf(p.out) >= LEAST)) return null;
    return late('take', [a, ...p.axes.flatMap(x => x.list ? [x.list] : [])], p.out, a.kind, p, (x, ...lists) => take(x, ...idx.map(v => v instanceof NA && v.ndim || Array.isArray(v) ? lists.shift() : v)));
  },
  /** a[idx] = v. The array is a new formula from here on: the value where the index points, the old one elsewhere */
  put(a, idx, v) {
    v = list(v); if (!(waiting(a) || waiting(v) || v instanceof NA && a.size >= LEAST)) return false; const p = parts(a.shape, idx); if (!p || p.axes.some(x => x.list || x.step !== 1 && x.one === undefined)) return false;
    const old = a instanceof Late && a.n ? a.n : nodeOf(a), one = v instanceof NA ? v : constant(v); if (!same(shapes(one.shape, p.out), p.out)) return false;
    become(a, new Node('put', [old, nodeOf(one)], a.shape, a.kind, p, (x, y) => { const o = new NA(x.data.slice(), x.shape, x.kind); o.put(idx, v instanceof NA ? y : v); return o; })); return true;
  },
};

// ---------- from the formula to a shader ----------
const LOOP = 8, WIDE = 1024, REST = 'graphics card: this drawing needs too many ';
export const LATER = new Error('graphics card: a shader is still being translated');
const HELP = `ivec2 at_(int i, int w) { return ivec2(i % w, i / w); }
#define D(i) texelFetch(D_, at_(i, ${WIDE}), 0).r
float sin_(float x) { return sin(x - 6.283185307179586 * floor(x * .15915494309189535 + .5)); }
float cos_(float x) { return cos(x - 6.283185307179586 * floor(x * .15915494309189535 + .5)); }
float pow_(float x, float y) { return x > 0. ? pow(x, y) : y == 0. ? 1. : 0.; }
float look_(float v, int x, int y, int n) { if (v <= D(x)) return D(y); if (v >= D(x + n - 1)) return D(y + n - 1); int a = 0, b = n - 1; while (b - a > 1) { int m = (a + b) / 2; if (D(x + m) <= v) a = m; else b = m; } float p = D(x + a), q = D(x + b); return D(y + a) + (D(y + b) - D(y + a)) * (v - p) / (q - p); }
`;
const ONE = { sin: x => `sin_(${x})`, cos: x => `cos_(${x})`, tan: x => `tan(${x})`, exp: x => `exp(${x})`, log: x => `log(max(${x}, 1e-37))`, sqrt: x => `sqrt(max(${x}, 0.))`, abs: x => `abs(${x})`, floor: x => `floor(${x})`, ceil: x => `ceil(${x})`, arctan: x => `atan(${x})`, arcsin: x => `asin(clamp(${x}, -1., 1.))`, arccos: x => `acos(clamp(${x}, -1., 1.))`, sign: x => `sign(${x})`, tanh: x => `tanh(clamp(${x}, -40., 40.))`, rint: x => `roundEven(${x})`, neg: x => `(-${x})` };
const TWO = { add: '+', sub: '-', mul: '*', div: '/' }, TEST = { lt: '<', le: '<=', gt: '>', ge: '>=', eq: '==', ne: '!=' }, LOGIC = { and_: '&&', or_: '||', xor: '^^' };

class Writer {
  constructor(press) { this.press = press; this.here = { lines: [], memo: new Map(), up: null, depth: 0 }; this.owner = new Map(); this.floats = []; this.ints = []; this.small = []; this.long = 0; this.places = new Map(); this.textures = []; this.names = 0; }
  int(v) { this.ints.push(v); const k = this.ints.length - 1; return `I[${k >> 2}][${k & 3}]`; }
  float(v) { this.floats.push(v); const k = this.floats.length - 1; return `U[${k >> 2}][${k & 3}]`; }
  get lines() { return this.here.lines; }
  known(key) { for (let s = this.here; s; s = s.up) { const v = s.memo.get(key); if (v !== undefined) return v; } }
  once(key, make) { let v = this.known(key); if (v === undefined) this.here.memo.set(key, v = make()); return v; }
  /** Does `make` as far outside of the loops as its indices allow, so that nothing is worked out twice */
  outside(idx, make) {
    let deep = 0; for (const i of idx) if (typeof i === 'string') for (const [v] of i.matchAll(/v\d+/g)) deep = Math.max(deep, this.owner.get(v) ?? 0);
    const was = this.here; while (this.here.depth > deep) this.here = this.here.up; try { return make(); } finally { this.here = was; }
  }
  /** A loop over n steps. each(i): the value of a step; start and add: how they come together. Its length is a number from outside, so the text stays the same for every n */
  loop(n, start, each, add) {
    const sum = this.name('float', start), out = this.here, i = 'v' + this.names++; this.here = { lines: [], memo: new Map(), up: out, depth: out.depth + 1 }; this.owner.set(i, this.here.depth);
    let text; try { const v = each(i); text = `${this.here.lines.join('\n')}\n${add(sum, v)}`; } finally { this.here = out; } out.lines.push(`for (int ${i} = 0; ${i} < ${this.int(n)}; ${i}++) {\n${text}\n}`); return sum;
  }
  name(type, text) { if (type === 'int' && /^-?\d+$/.test(text)) return +text; const n = 'v' + this.names++; this.owner.set(n, this.here.depth); this.lines.push(`${type} ${n} = ${text};`); return n; }
  /** Steps through a node, one per axis: numbers where they are known */
  steps(n) { return n.steps_?.by === this ? n.steps_.v : (n.steps_ = { by: this, v: (() => { const o = new Array(n.shape.length); let k = 1; for (let i = o.length - 1; i >= 0; i--) { o[i] = k; const d = n.shape[i]; if (d === 1) continue; k = typeof k === 'number' && d <= 4 ? k * d : i ? this.int(sizeOf(n.shape.slice(i))) : 0; } return o; })() }).v; }
  /** Position in memory of an element. -> a number when everything is known */
  spot(n, idx) {
    const st = this.steps(n); let fixed = 0; const parts = [];
    idx.forEach((i, k) => { if (n.shape[k] === 1 || i === 0) return; if (typeof i === 'number' && typeof st[k] === 'number') fixed += i * st[k]; else parts.push(st[k] === 1 ? `${i}` : `${i} * ${st[k]}`); });
    if (!parts.length) return fixed; if (fixed) parts.push(`${fixed}`); return parts.join(' + ');
  }
  leaf(n, idx) {
    const at = this.spot(n, idx), d = n.data, bool = n.kind === 'b1';
    if (typeof at === 'number') { const v = this.float(+d[at]); return bool ? `(${v} != 0.)` : v; }
    let text;
    if (d.length >= LARGE) { let k = this.textures.findIndex(t => t.of === d); if (k < 0) k = this.textures.push({ of: d }) - 1; text = `texelFetch(T${k}, at_(${at}, 2048), 0).r`; } else text = `D(${this.small_(d)} + ${at})`;
    return this.name(bool ? 'bool' : 'float', bool ? `${text} != 0.` : text);
  }
  small_(d) { if (!this.places.has(d)) { this.places.set(d, this.int(this.long)); this.small.push([d, this.long]); this.long += d.length; } return this.places.get(d); }
  num(n, idx) { const v = this.get(n, idx); return n.kind === 'b1' ? `float(${v})` : v; }
  /** Element idx of a node, the axes counted from the right as numpy does */
  fit(n, idx) { const d = idx.length - n.shape.length; return this.get(n, n.shape.map((s, i) => s === 1 ? 0 : idx[d + i])); }
  fitNum(n, idx) { const v = this.fit(n, idx); return n.kind === 'b1' ? `float(${v})` : v; }
  get(n, idx) { const v = this.known(n.id + '|' + idx.join(',')); return v !== undefined ? v : this.outside(idx, () => this.make(n, idx)); }
  make(n, idx) {
    const key = n.id + '|' + idx.join(','); let v = this.known(key); if (v !== undefined) return v;
    if (n.baked) { const [t, wide] = n.baked, at = this.spot({ shape: wide ? n.shape.slice(0, -1) : n.shape }, wide ? idx.slice(0, -1) : idx); let k = this.textures.findIndex(x => x.is === t); if (k < 0) k = this.textures.push({ is: t }) - 1; const all = this.once(`b${n.id}|${idx.slice(0, wide ? -1 : undefined)}`, () => this.name('vec3', `texelFetch(T${k}, at_(${at}, 2048), 0).rgb`)); v = wide ? `${all}[${idx.at(-1)}]` : `${all}.r`; if (n.kind === 'b1') v = `(${v} != 0.)`; } else v = n.data ? this.leaf(n, idx) : this.write(n, idx);      // yes and no come back from a texture as 1 and 0
    this.here.memo.set(key, v); return v;
  }
  write(n, idx) {
    const { op, args, how } = n, [a, b, c] = args, type = n.kind === 'b1' ? 'bool' : 'float', out = text => this.name(type, text), whole = v => n.kind === 'i8' ? `trunc(${v})` : v;
    switch (op) {
      case 'binary': {
        const o = how.op; if (LOGIC[o]) return out(`${this.fit(a, idx)} ${LOGIC[o]} ${this.fit(b, idx)}`);
        const x = this.fitNum(a, idx); if (how.power !== null) { const p = Math.abs(how.power); if (!p) return '1.'; const v = Array(p).fill(x).join(' * '); return out(how.power < 0 ? `1. / (${v})` : v); }
        const y = this.fitNum(b, idx); if (TEST[o]) return out(`${x} ${TEST[o]} ${y}`); let v = TWO[o] ? `${x} ${TWO[o]} ${y}` : o === 'floordiv' ? `floor(${x} / ${y})` : o === 'atan2' ? `atan(${x}, ${y})` : o === 'hypot' ? `length(vec2(${x}, ${y}))` : `${o === 'pow' ? 'pow_' : o}(${x}, ${y})`; if (n.kind === 'b1') v = `(${v}) != 0.`; return out(v);
      }
      case 'unary': return out(ONE[how.op](this.num(a, idx)));
      case 'not': return out(`!${this.get(a, idx)}`);
      case 'cast': { const v = this.get(a, idx); if (n.kind === 'b1') return a.kind === 'b1' ? v : out(`${v} != 0.`); return a.kind === 'b1' ? out(`float(${v})`) : n.kind === 'i8' && a.kind !== 'i8' ? out(whole(v)) : v; }
      case 'broadcast': return this.fit(a, idx);
      case 'clip': return out(`clamp(${this.num(a, idx)}, ${this.num(b, [])}, ${this.num(c, [])})`);
      case 'where': { const t = this.fit(a, idx), test = a.kind === 'b1' ? t : `${t} != 0.`, f = type === 'bool' ? 'fit' : 'fitNum', x = this[f](b, idx), y = this[f](c, idx); return out(`(${test}) ? ${x} : ${y}`); }
      case 'reshape': return this.get(a, this.unfold(n.shape, a.shape, idx));
      case 'stack': { const k = idx[how.axis], rest = idx.filter((_, i) => i !== how.axis), f = type === 'bool' ? 'get' : 'num'; if (typeof k === 'number') return this[f](args[k], rest); const all = args.map(x => this[f](x, rest)); return out(all.slice(0, -1).map((v, i) => `${k} == ${i} ? ${v} : `).join('') + all.at(-1)); }
      case 'join': {
        const f = type === 'bool' ? 'get' : 'num', k = idx[how.axis]; let from = 0, text = ''; const go = (x, i) => this[f](x, idx.map((v, j) => j === how.axis ? i : v));
        if (typeof k === 'number' && n.shape[how.axis] <= 4) { for (let i = 0; i < args.length; i++) { if (k < from + how.sizes[i]) return go(args[i], k - from); from += how.sizes[i]; } }
        args.forEach((x, i) => { const m = how.sizes[i], here = this.name('int', `clamp(${k} - ${from ? this.int(from) : 0}, 0, ${this.int(m - 1)})`), v = go(x, m === 1 ? 0 : here); from += m; text += i < args.length - 1 ? `${k} < ${this.int(from)} ? ${v} : ` : v; }); return out(text);
      }
      case 'cross': { const k = idx.at(-1), rest = idx.slice(0, -1); if (typeof k !== 'number') { const v = [0, 1, 2].map(i => this.get(n, [...rest, i])); return out(`${k} == 0 ? ${v[0]} : ${k} == 1 ? ${v[1]} : ${v[2]}`); } const p = (k + 1) % 3, q = (k + 2) % 3; return out(`${this.fitNum(a, [...rest, p])} * ${this.fitNum(b, [...rest, q])} - ${this.fitNum(a, [...rest, q])} * ${this.fitNum(b, [...rest, p])}`); }
      case 'unit': { const rest = idx.slice(0, -1), l = this.once(`u${n.id}|${rest}`, () => { const [x, y, z] = [0, 1, 2].map(i => this.num(a, [...rest, i])); return this.name('float', `max(length(vec3(${x}, ${y}, ${z})), 1e-8)`); }); return out(`${this.num(a, idx)} / ${l}`); }
      case 'reduce': {
        if (how.n > LOOP) { const f = how.how, v = this.loop(how.n, f === 'min' ? '3e38' : f === 'max' ? '-3e38' : '0.', i => { const at = idx.slice(); at.splice(how.ax, how.keep ? 1 : 0, i); return this.num(a, at); }, (s, x) => f === 'min' || f === 'max' ? `${s} = ${f}(${s}, ${x});` : f === 'norm' ? `${s} += ${x} * ${x};` : `${s} += ${x};`); return f === 'mean' ? out(`${v} / ${this.float(how.n)}`) : f === 'norm' ? out(`sqrt(${v})`) : v; }
        const all = Array.from({ length: how.n }, (_, i) => { const at = idx.slice(); at.splice(how.ax, how.keep ? 1 : 0, how.n === 1 ? 0 : i); return this.num(a, at); }); if (how.how === 'max' || how.how === 'min') return all.length < 2 ? all[0] : out(all.reduce((x, y) => `${how.how}(${x}, ${y})`)); if (how.how === 'norm') return out(all.length <= 4 && all.length > 1 ? `length(vec${all.length}(${all.join(', ')}))` : `sqrt(${all.map(x => `${x} * ${x}`).join(' + ')})`); const v = all.join(' + '); return out(how.how === 'mean' ? `(${v}) / ${how.n}.` : v); }
      case 'argmin': { let v, k; for (let i = 0; i < how.n; i++) { const at = idx.slice(); at.splice(how.ax, 0, how.n === 1 ? 0 : i); const x = this.num(a, at); if (!i) { v = x; k = '0.'; } else { k = this.name('float', `${x} < ${v} ? ${i}. : ${k}`); v = this.name('float', `min(${x}, ${v})`); } } return k; }
      case 'matmul': { const col = b.shape.length > 1, rest = col ? idx.slice(0, -1) : idx; if (how.n > LOOP) return this.loop(how.n, '0.', i => `${this.num(a, [...rest, i])} * ${this.num(b, col ? [i, idx.at(-1)] : [i])}`, (s, x) => `${s} += ${x};`); return out(Array.from({ length: how.n }, (_, i) => `${this.num(a, [...rest, i])} * ${this.num(b, col ? [i, idx.at(-1)] : [i])}`).join(' + ')); }
      case 'gradient': {
        if (!a.data) this.press.bake(a); const ax = how.axis, i = idx[ax]; const [u, v, k] = this.once(`g${ax}|${i}|${n.shape[ax]}`, () => { const last = this.int(n.shape[ax] - 1); return [this.name('int', `max(${i} - 1, 0)`), this.name('int', `min(${i} + 1, ${last})`), this.name('float', `${i} == 0 || ${i} == ${last} ? 1. : .5`)]; });
        const at = j => idx.map((x, m) => m === ax ? j : x); return out(`(${this.num(a, at(v))} - ${this.num(a, at(u))}) * ${k}`);
      }
      case 'interp': return out(`look_(${this.num(a, idx)}, ${this.small_(b.data)}, ${this.small_(c.data)}, ${this.int(how.n)})`);
      case 'take': {
        let k = 1; return this.get(a, how.axes.map((x, ax) => {
          if (x.one !== undefined) return a.shape[ax] <= 4 ? x.one : this.once(`o${n.id}|${ax}`, () => this.name('int', this.int(x.one)));
          if (x.list) { const l = args[k++], v = this.num(l, idx.slice(x.at, x.at + l.shape.length)); return this.once(`l${n.id}|${ax}|${idx}`, () => this.name('int', `int(${v} < 0. ? ${v} + ${this.float(x.n)} : ${v})`)); }
          const i = idx[x.at]; if (a.shape[ax] === 1) return 0; if (!x.from && x.step === 1) return i; if (typeof i === 'number' && a.shape[ax] <= 4) return x.from + i * x.step;
          return this.once(`s${n.id}|${ax}|${i}`, () => this.name('int', `${this.int(x.from)} + ${i} * ${x.step === 1 || x.step === -1 ? x.step : this.int(x.step)}`));
        }));
      }
      case 'put': {
        const tests = [], into = new Array(how.out.length).fill(0); let never = false;
        how.axes.forEach((x, ax) => { const i = idx[ax], small = n.shape[ax] <= 4; if (x.one !== undefined) { if (typeof i === 'number' && small) { if (i !== x.one) never = true; } else tests.push(`${i} == ${small ? x.one : this.int(x.one)}`); return; } const m = how.out[x.at]; if (!x.from && m === n.shape[ax]) { into[x.at] = i; return; } if (typeof i === 'number' && small) { if (i < x.from || i >= x.from + m) never = true; else into[x.at] = i - x.from; return; } const f = this.int(x.from); tests.push(`${i} >= ${f} && ${i} < ${f} + ${this.int(m)}`); into[x.at] = m === 1 ? 0 : this.name('int', `clamp(${i} - ${f}, 0, ${this.int(m - 1)})`); });
        const f = type === 'bool' ? 'get' : 'num'; if (never) return this[f](a, idx); const v = type === 'bool' && b.kind !== 'b1' ? `(${this.fitNum(b, into)} != 0.)` : type === 'bool' ? this.fit(b, into) : whole(this.fitNum(b, into)); return tests.length ? out(`${tests.join(' && ')} ? ${v} : ${this[f](a, idx)}`) : v;
      }
    }
    throw new Error('graphics card: no way to write ' + op);
  }
  /** The place in `to` of what stands at idx in `from`, for the same numbers in another shape */
  unfold(from, to, idx) {
    let f = from.length, t = to.length; while (f && t && from[f - 1] === to[t - 1]) { f--; t--; } const tail = idx.slice(f); if (!t) return tail; while (f && from[f - 1] === 1) f--;
    const head = this.once(`r${from.slice(0, f)}>${to.slice(0, t)}|${idx.slice(0, f)}`, () => {
      const at = this.spot({ shape: from.slice(0, f) }, idx.slice(0, f)), o = new Array(t).fill(0); let rest = f ? this.name('int', `${at}`) : 0, left = to.slice(0, t).filter(d => d !== 1).length;
      for (let i = t - 1; i >= 0; i--) { const d = to[i]; if (d === 1) continue; if (!--left) { o[i] = rest; break; } if (typeof rest === 'number') { o[i] = rest % d; rest = Math.floor(rest / d); continue; } const m = d <= 4 ? d : this.int(d); o[i] = this.name('int', `${rest} % ${m}`); rest = this.name('int', `${rest} / ${m}`); } return o;
    }); return [...head, ...tail];
  }
}

/** Works out formulas on the card, into textures 2048 wide. */
export class Press {
  /** soon: do not wait for a new shader. What needs one is left out, and `missing` counts it. */
  soon = false; missing = 0; halted = false;
  constructor(card) { this.card = card; this.pool = []; this.kept = new Map(); this.used = []; this.small = []; this.turns = 0; this.now = 0; }
  /** A texture for n values. Heights go in steps: textures that are drawn into together have to be equally tall, or Metal mixes up their rows. */
  spare(n, kind) {
    let h = 256; while (h * 2048 < n) h *= 2; if (h > this.card.widest) throw new Error(REST + 'points');
    const i = this.pool.findIndex(t => t.h === h && t.kind === kind), t = i >= 0 ? this.pool.splice(i, 1)[0] : this.card.texture(2048, h, kind); t.seen = this.now; this.used.push(t); return t;
  }
  /** A large array of the processor. One that stays the same from picture to picture stays on the card. */
  bring(d) { let k = this.kept.get(d); if (!k) { const h = Math.ceil(d.length / 2048), a = new Float32Array(2048 * h); a.set(d); this.kept.set(d, k = { t: this.card.texture(2048, h, 'one', a) }); } k.seen = this.now; return k.t; }
  bake(n) { if (n.baked) return; const wide = n.shape.at(-1) === 3, size = sizeOf(n.shape) / (wide ? 3 : 1), t = this.spare(size, 'full'), s = wide ? n.shape.slice(0, -1) : n.shape; this.work(size, [t], w => { const idx = w.unfold([size], s, [size === 1 ? 0 : 'i_']); return [wide ? `vec4(${[0, 1, 2].map(k => w.num(n, [...idx, k])).join(', ')}, 1)` : `vec4(${w.num(n, idx)}, 0, 0, 1)`]; }); n.baked = [t, wide]; this.baked.push(n); }
  baked = [];
  /** The numbers of a formula, for the processor. null: this one cannot be done here. With soon, a picture that hangs on numbers whose shader is not there yet stops here (LATER), and halted says so */
  fetch(n) {
    const { card, missing } = this, wide = n.shape.at(-1) === 3, size = sizeOf(n.shape) / (wide ? 3 : 1);
    try { this.bake(n); } catch (e) { if (!e.message.startsWith(REST)) throw e; return null; }
    if (this.missing > missing) { this.halted = true; throw LATER; }
    const all = card.numbers(n.baked[0], Math.ceil(size / 2048)), o = new BOX[n.kind](sizeOf(n.shape)); if (wide) for (let i = 0, k = 0; i < size; i++, k += 4) { o[3 * i] = all[k]; o[3 * i + 1] = all[k + 1]; o[3 * i + 2] = all[k + 2]; } else for (let i = 0; i < size; i++) o[i] = all[4 * i]; return o;
  }
  work(size, to, make, row = 0) {
    const { card } = this, w = new Writer(this), first = w.int(row), out = make(w), wait = card.vectors - 24; if (w.floats.length / 4 + w.ints.length / 4 > wait) throw new Error(REST + 'numbers'); if (w.textures.length > 15) throw new Error(REST + 'arrays');
    const U = Math.max(1, Math.ceil(w.floats.length / 4)), I = Math.max(1, Math.ceil(w.ints.length / 4)), text = `uniform sampler2D D_${w.textures.map((_, i) => `, T${i}`).join('')}; uniform vec4 U[${U}]; uniform ivec4 I[${I}];\n${out.map((_, i) => `layout(location = ${i}) out vec4 o${i};`).join(' ')}\n${HELP}void main() { int i_ = (int(gl_FragCoord.y) - ${first}) * 2048 + int(gl_FragCoord.x);\n${w.lines.join('\n')}\n${out.map((v, i) => `o${i} = ${v};`).join(' ')} }`;
    const u = new Float32Array(4 * U), i = new Int32Array(4 * I); u.set(w.floats); i.set(w.ints); const values = { U: u, I: i };
    if (w.long) { const h = Math.ceil(w.long / WIDE), a = new Float32Array(WIDE * h); for (const [d, at] of w.small) a.set(d, at); const k = this.turns = (this.turns + 1) % 64; let t = this.small[k]; if (!t || t.h < h) { card.free(t); t = this.small[k] = card.texture(WIDE, Math.max(8, h), 'one'); } card.fill(t, a, 0, h); values.D_ = t; } else values.D_ = this.small[0] ||= card.texture(WIDE, 8, 'one');
    w.textures.forEach((t, k) => { values['T' + k] = t.is || this.bring(t.of); });
    this.text = text; const program = card.program(text, undefined, this.soon); if (!program) { this.missing++; return; }
    const { gl } = card, h = Math.ceil(size / 2048); card.aim(to); gl.viewport(0, row, 2048, h); card.use(program, values); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** Points, normals, tones: formulas or arrays with n rows. keep: which of them count, or null. mat: a number or one per point. -> two textures: place and material + 1 (0 = not there), normal and tone */
  points(n, pos, nrm, tone, keep, mat, to = [this.spare(n, 'full'), this.spare(n, 'half')], row = 0) {
    const [P, N, T, K] = [pos, nrm, tone, keep].map(a => a && nodeOf(a)), M = mat instanceof NA ? nodeOf(mat) : null;
    this.work(n, to, w => { const three = a => [0, 1, 2].map(k => w.num(a, ['i_', k])).join(', '), here = M ? `${w.num(M, ['i_'])} + 1.` : w.float(mat + 1); return [`vec4(${three(P)}, ${K ? `${w.get(K, ['i_'])} ? ${here} : 0.` : here})`, `vec4(${three(N)}, ${w.num(T, ['i_'])})`]; }, row);
    return to;
  }
  /** What was only needed for this drawing can be used again. */
  done() { this.pool.push(...this.used); this.used = []; for (const n of this.baked) n.baked = null; this.baked = []; }
  /** Once per picture: forgets arrays that nobody asked for lately. */
  turn() { this.now++; for (const [d, k] of this.kept) if (this.now - k.seen > 2) { this.card.free(k.t); this.kept.delete(d); } this.pool = this.pool.filter(t => this.now - t.seen < 60 || void this.card.free(t)); }
}
export { kindOf };
