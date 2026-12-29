// What compiled Python leans on: calls with names, dictionaries, slices of lists, text formatting.
import { E, NA, S, Slice, arr, binary, bounds, f32, invert, matmul, np, put, take, unary } from './nd.js';

/** Named arguments, always the last argument of a call. */
export class KW { constructor(o) { this.o = o; } }
/** A dictionary. Lists as keys count by their content. */
const key = k => Array.isArray(k) ? '\u0001' + k.map(v => v instanceof NA ? v.tobytes() : typeof v + v).join('\u0002') : k;
export class Dict extends Map {
  static of(o) { const d = new Dict(); for (const k in o) d.set(k, o[k]); return d; }
  get(k, other = null) { k = key(k); return super.has(k) ? super.get(k) : other; }
  has(k) { return super.has(key(k)); }
  set(k, v) { const n = key(k); if (n !== k) (this.long ||= new Map()).set(n, k); return super.set(n, v); }
  name(k) { return this.long?.get(k) ?? k; }
  names() { return this.long ? [...super.keys()].map(k => this.name(k)) : [...super.keys()]; }
  pairs() { return this.long ? [...super.entries()].map(([k, v]) => [this.name(k), v]) : [...super.entries()]; }
}
const num = v => typeof v === 'number' || typeof v === 'boolean';
const isDict = v => v instanceof Dict;
export class Obj { constructor(...a) { this.__init__?.(...a); } }
class PyError extends Error { constructor(m) { super(m); this.name = new.target.name; } }
export class ValueError extends PyError {} export class NotImplementedError extends PyError {} export class KeyError extends PyError {}

/** names: parameters in order. opt: their defaults (functions). rest, only, more: *args, names after it, **kwargs */
export function def(f, names, opt = {}, rest = null, only = [], more = null) { f.$sig = { names, opt, rest, only, more }; return f; }
/** For functions with *args or **kwargs: their arguments, sorted. */
export function sort(args, { names, opt, rest, only, more }) {
  let o = {};
  if (args.length && args[args.length - 1] instanceof KW) { o = { ...args[args.length - 1].o }; args = args.slice(0, -1); }
  const out = names.map((n, i) => { if (i < args.length) return args[i]; if (n in o) { const v = o[n]; delete o[n]; return v; } if (!(n in opt)) throw new Error(`missing ${n}`); return opt[n](); });
  if (rest) out.push(args.slice(names.length)); else if (args.length > names.length) throw new Error('too many arguments');
  for (const n of only) { if (n in o) { out.push(o[n]); delete o[n]; } else out.push(opt[n]()); }
  if (more) out.push(Dict.of(o)); else for (const n in o) throw new Error(`unknown argument ${n}`);
  return out;
}
const isClass = f => typeof f === 'function' && f.prototype instanceof Obj;
export function call(f, self, args, o) {
  if (isClass(f)) { const i = f.prototype.__init__; return i ? new f(...spread(i, args, o)) : new f(...args, new KW(o)); }
  if (f.prototype instanceof Error) return new f(...args);
  return f.apply(self, spread(f, args, o));
}
function spread(f, args, o) {
  const s = f.$sig;
  if (!s) throw new Error(`${f.name || 'a function'} takes no names: ${Object.keys(o)}`);
  if (s.rest || s.only?.length || s.more) return [...args, new KW(o)];
  args = [...args]; let n = 0;
  for (const k in o) { const i = s.names.indexOf(k); if (i < 0) throw new Error(`${f.name}: unknown argument ${k}`); args[i] = o[k]; n++; }
  return args;
}
export const method = (o, n, args, k) => { const f = o[n]; if (typeof f !== 'function') { if (n in TEXT) return TEXT[n](o, ...args, k); throw new Error(`no method ${n}`); } return isClass(f) ? call(f, null, args, k) : f.apply(o, spread(f, args, k)); };
export const kw = (...parts) => { const o = {}; for (const p of parts) if (isDict(p)) for (const [k, v] of p) o[k] = v; else Object.assign(o, p); return o; };

export const dict = (...p) => { const d = new Dict(); for (const x of p) if (isDict(x)) for (const [k, v] of x.pairs()) d.set(k, v); else d.set(x[0], x[1]); return d; };
export const both = (a, f) => truth(a) ? f() : a, either = (a, f) => truth(a) ? a : f();
/** self.__dict__, for the few places that keep something there */
export const fields = o => ({ setdefault: (k, v) => o[k] ??= v });

// ---------- operators ----------
const B = (op, f) => (a, b) => typeof a === 'number' && typeof b === 'number' ? f(a, b) : binary(op, a, b);
const mod = (a, b) => ((a % b) + b) % b;
export const add = (a, b) => typeof a === 'number' && typeof b === 'number' || typeof a === 'string' ? a + b : Array.isArray(a) && Array.isArray(b) ? [...a, ...b] : binary('add', a, b);
export const sub = B('sub', (a, b) => a - b), div = B('div', (a, b) => a / b), floordiv = B('floordiv', (a, b) => Math.floor(a / b)), modulo = B('mod', mod), pow = B('pow', (a, b) => a ** b);
export const mul = (a, b) => typeof a === 'number' && typeof b === 'number' ? a * b : typeof a === 'string' ? a.repeat(Math.max(b, 0)) : typeof b === 'string' ? b.repeat(Math.max(a, 0)) : Array.isArray(a) && num(b) ? Array.from({ length: a.length * b }, (_, i) => a[i % a.length]) : binary('mul', a, b);
export const lt = B('lt', (a, b) => a < b), le = B('le', (a, b) => a <= b), gt = B('gt', (a, b) => a > b), ge = B('ge', (a, b) => a >= b);
export const eq = (a, b) => a instanceof NA || b instanceof NA ? binary('eq', a, b) : Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((v, i) => eq(v, b[i])) : a === b || num(a) && num(b) && +a === +b;
export const ne = (a, b) => a instanceof NA || b instanceof NA ? binary('ne', a, b) : !eq(a, b);
export const and = (a, b) => typeof a === 'boolean' && typeof b === 'boolean' ? a && b : typeof a === 'number' && typeof b === 'number' ? a & b : binary('and_', a, b);
export const or = (a, b) => isDict(a) ? merge(a, b) : typeof a === 'boolean' && typeof b === 'boolean' ? a || b : typeof a === 'number' && typeof b === 'number' ? a | b : binary('or_', a, b);
export const xor = (a, b) => typeof a === 'boolean' && typeof b === 'boolean' ? a !== b : typeof a === 'number' && typeof b === 'number' ? a ^ b : binary('xor', a, b);
export const neg = a => typeof a === 'number' ? -a : unary('neg', a), inv = invert, at = matmul;
export const truth = v => v instanceof NA ? v.size === 1 ? !!v.data[0] : (() => { throw new Error('an array has no single truth'); })() : Array.isArray(v) ? v.length > 0 : v instanceof Map || v instanceof Set ? v.size > 0 : v && typeof v === 'object' && typeof v.valueOf() === 'number' ? !!v.valueOf() : !!v;
const merge = (a, b) => { const d = new Dict(); for (const x of [a, b]) for (const [k, v] of x.pairs()) d.set(k, v); return d; };
/** x += y changes an array in place, as in numpy. */
export function inplace(op, a, b) {
  if (a instanceof NA) return binary(op, a, b, a);
  if (Array.isArray(a) && op === 'add') { a.push(...it(b)); return a; }
  if (isDict(a) && op === 'or_') { for (const [k, v] of b.pairs()) a.set(k, v); return a; }
  return ({ add, sub, mul, div, pow, mod: modulo, floordiv, and_: and, or_: or })[op](a, b);
}
export const has = (box, v) => typeof box === 'string' ? box.includes(v) : isDict(box) || box instanceof Set ? box.has(v) : [...box].some(x => truth(eq(x, v)));

// ---------- items ----------
export function get(o, ...i) {
  if (o instanceof NA) return take(o, ...(i.length === 1 && Array.isArray(i[0]) && i[0].some(v => v instanceof Slice || v === E || v === null) ? i[0] : i));
  const k = i.length === 1 ? i[0] : i;
  if (isDict(o)) { if (!o.has(k)) throw new KeyError(String(k)); return o.get(k); }
  if (k instanceof Slice) { const [a, c, n] = bounds(k, o.length); if (c === 1) return o.slice(a, a + n); const r = Array.from({ length: n }, (_, j) => o[a + j * c]); return typeof o === 'string' ? r.join('') : r; }
  if (Array.isArray(o) || typeof o === 'string') { const n = +k, v = o[n < 0 ? n + o.length : n]; if (v === undefined) throw new Error(`index ${n} of ${o.length}`); return v; }
  throw new Error(`cannot look up ${String(k)} in ${o}`);
}
export function set(o, i, v) {
  if (o instanceof NA) return put(o, i, v);
  const k = i.length === 1 ? i[0] : i;
  if (isDict(o)) return void o.set(k, v);
  o[k < 0 ? k + o.length : k] = v;
}
export const it = v => isDict(v) ? v.names() : v;
export const getattr = (o, n, other) => { const v = o[n]; if (v === undefined) { if (other === undefined) throw new Error(`no ${n}`); return other; } if (typeof v === 'function' && !isClass(v) && !Object.hasOwn(o, n)) { const f = v.bind(o); f.$sig = v.$sig; return f; } return v; };

// ---------- methods of text, lists and dictionaries ----------
const strip = (s, c, a, b) => { let i = 0, j = s.length; const no = c ? x => c.includes(x) : x => /\s/.test(x); while (a && i < j && no(s[i])) i++; while (b && j > i && no(s[j - 1])) j--; return s.slice(i, j); };
const TEXT = {
  append: (o, v) => void o.push(v), extend: (o, v) => void o.push(...it(v)), insert: (o, i, v) => void o.splice(i, 0, v),
  get: (o, k, d) => o.get(k, d), items: o => o.pairs(), keys: o => o.names(), values: o => [...o.values()],
  setdefault: (o, k, v = null) => { if (!o.has(k)) o.set(k, v); return o.get(k); },
  pop: (o, k, d) => { if (Array.isArray(o)) return k === undefined ? o.pop() : o.splice(k < 0 ? k + o.length : k, 1)[0]; if (!o.has(k)) return d; const v = o.get(k); o.delete(key(k)); return v; },
  update: (o, v) => void inplace('or_', o, v), clear: o => { if (Array.isArray(o)) o.length = 0; else o.clear(); }, copy: o => isDict(o) ? merge(o, new Dict()) : o.slice(),
  split: (s, c) => c === undefined ? s.trim().split(/\s+/).filter(Boolean) : s.split(c), join: (s, l) => [...it(l)].join(s),
  strip: (s, c) => strip(s, c, 1, 1), lstrip: (s, c) => strip(s, c, 1, 0), rstrip: (s, c) => strip(s, c, 0, 1),
  startswith: (s, v) => Array.isArray(v) ? v.some(x => s.startsWith(x)) : s.startsWith(v), endswith: (s, v) => Array.isArray(v) ? v.some(x => s.endsWith(x)) : s.endsWith(v),
  lower: s => s.toLowerCase(), upper: s => s.toUpperCase(), title: s => s.replace(/\p{L}+/gu, w => w[0].toUpperCase() + w.slice(1).toLowerCase()), isdigit: s => /^\d+$/.test(s), isspace: s => /^\s+$/.test(s),
  replace: (s, a, b) => s.replaceAll(a, b), removesuffix: (s, v) => v && s.endsWith(v) ? s.slice(0, -v.length) : s, removeprefix: (s, v) => s.startsWith(v) ? s.slice(v.length) : s,
  partition: (s, c) => { const i = s.indexOf(c); return i < 0 ? [s, '', ''] : [s.slice(0, i), c, s.slice(i + c.length)]; },
  index: (o, v) => { const i = typeof o === 'string' ? o.indexOf(v) : o.findIndex(x => eq(x, v)); if (i < 0) throw new ValueError('not found'); return i; }, count: (o, v) => typeof o === 'string' ? o.split(v).length - 1 : o.filter(x => eq(x, v)).length,
};
export const BUILTIN = Object.keys(TEXT);
export const m = (o, n, ...a) => typeof o === 'string' || Array.isArray(o) || isDict(o) ? TEXT[n](o, ...a) : o[n](...a);

// ---------- text ----------
export function str(v) {
  if (v === null || v === undefined) return 'None'; if (v === true) return 'True'; if (v === false) return 'False';
  if (Array.isArray(v)) return `[${v.map(repr).join(', ')}]`; if (isDict(v)) return `{${v.pairs().map(([k, x]) => repr(k) + ': ' + repr(x)).join(', ')}}`;
  return String(v);
}
export const repr = v => typeof v === 'string' ? v.includes("'") && !v.includes('"') ? `"${v}"` : `'${v.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n')}'` : str(v);
export function fmt(v, how = '', conv = '') {
  let s = conv === 'r' ? repr(v) : null; if (!how) return s ?? str(v);
  const [, , , , , zero, wide, , more, kind] = /^((.?)([<>^]))?([+]?)(0?)(\d*)(,?)(?:\.(\d+))?([a-z%]?)$/.exec(how) ? [null, ...parts(how)] : [];
  s ??= kind === 'f' ? (+v).toFixed(more ?? 6) : kind === 'x' ? Math.trunc(v).toString(16) : kind === 'g' ? String(+(+v).toPrecision(more ?? 6)) : str(v);
  return wide ? zero || num(v) ? s.padStart(+wide, zero ? '0' : ' ') : s.padEnd(+wide) : s;
}
const parts = how => { const r = /^((.?)([<>^]))?([+]?)(0?)(\d*)(,?)(?:\.(\d+))?([a-z%]?)$/.exec(how); return [r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9]]; };

// ---------- built in functions ----------
const kind = (f, k) => { f.$kind = k; return f; };
const most = how => { const f = (...a) => { let o = {}; if (a[a.length - 1] instanceof KW) o = a.pop().o; let l = a.length === 1 ? [...it(a[0])] : a; if (!l.length && 'default' in o) return o.default; const by = o.key || (v => v); let b = l[0], w = by(b); for (const v of l.slice(1)) { const x = by(v); if (how > 0 ? x > w : x < w) { b = v; w = x; } } return typeof b === 'object' && !Array.isArray(b) ? +b : b; }; return def(f, [], { key: () => undefined, default: () => undefined }, 'a', [], 'k'); };
const plain = v => v instanceof NA ? v.data[0] : +v;
export const b = {
  max: most(1), min: most(-1), len: v => v.length ?? (v instanceof NA ? v.shape[0] : v.size), abs: v => typeof v === 'number' ? Math.abs(v) : unary('abs', v),
  int: kind((v, base) => { const n = typeof v === 'string' ? parseInt(v, base || 10) : Math.trunc(plain(v)); if (Number.isNaN(n)) throw new ValueError(`not a number: ${v}`); return n; }, 'int'), float: kind(plain, 'float'), bool: kind(truth, 'bool'), str: kind(str, 'str'), repr,
  range: (a, z, c = 1) => { if (z === undefined) { z = a; a = 0; } const o = []; for (let i = a; c > 0 ? i < z : i > z; i += c) o.push(i); return o; },
  enumerate: def((l, start = 0) => { const o = []; let i = start; for (const v of it(l)) o.push([i++, v]); return o; }, ['l', 'start'], { start: () => 0 }),
  zip: (...l) => { l = l.map(x => [...it(x)]); return Array.from({ length: Math.min(...l.map(x => x.length)) }, (_, i) => l.map(x => x[i])); },
  tuple: kind(l => l ? [...it(l)] : [], 'tuple'), list: kind(l => l ? [...it(l)] : [], 'list'), set: kind(l => new Set(l ? it(l) : []), 'set'), reversed: l => [...it(l)].reverse(),
  dict: kind(def((...a) => { const d = new Dict(); for (const x of a) if (x instanceof KW) for (const k in x.o) d.set(k, x.o[k]); else for (const [k, v] of isDict(x) ? x.pairs() : x) d.set(k, v); return d; }, [], {}, 'a', [], 'k'), 'dict'),
  sorted: def((l, by, back) => { by = by || (v => v); const less = (p, q) => Array.isArray(p) ? p.reduce((r, v, i) => r || less(v, q[i]), 0) : p < q ? -1 : p > q ? 1 : 0; const o = [...it(l)].sort((p, q) => less(by(p), by(q))); return back ? o.reverse() : o; }, ['l', 'key', 'reverse'], { key: () => null, reverse: () => false }),
  any: l => { for (const v of l) if (truth(v)) return true; return false; }, all: l => { for (const v of l) if (!truth(v)) return false; return true; }, sum: (l, s = 0) => { for (const v of it(l)) s = add(s, v); return s; },
  round: (v, n = 0) => { const k = 10 ** n, x = v * k, f = Math.floor(x), d = x - f; return (d < .5 ? f : d > .5 ? f + 1 : f % 2 ? f + 1 : f) / k; }, map: (f, ...l) => b.zip(...l).map(a => f(...a)), next: (l, other) => { for (const v of l) return v; if (other === undefined) throw new Error('nothing left'); return other; },
  getattr, hasattr: (o, n) => o[n] !== undefined, isinstance, print: console.log, type: v => typeof v === 'string' ? b.str : typeof v === 'boolean' ? b.bool : num(v) ? b.float : Array.isArray(v) ? b.list : isDict(v) ? b.dict : v.constructor, ord: c => c.codePointAt(0), chr: c => String.fromCodePoint(c), hash: v => v, iter: v => it(v), property: f => f,
};
function isinstance(v, k) {
  if (Array.isArray(k)) return k.some(x => isinstance(v, x));
  switch (k?.$kind) { case 'int': return typeof v === 'boolean' || Number.isInteger(v); case 'float': return typeof v === 'number'; case 'str': return typeof v === 'string'; case 'bool': return typeof v === 'boolean'; case 'list': case 'tuple': return Array.isArray(v); case 'dict': return isDict(v); }
  return v instanceof k;
}
const one = f => a => typeof a === 'number' ? f(a) : f(plain(a));
export const math = { pi: Math.PI, tau: 2 * Math.PI, inf: Infinity, e: Math.E, ...Object.fromEntries(['sin', 'cos', 'tan', 'exp', 'sqrt', 'atan', 'asin', 'acos', 'floor', 'ceil'].map(n => [n, one(Math[n])])), log: (v, z) => z ? Math.log(v) / Math.log(z) : Math.log(v), log2: Math.log2, atan2: Math.atan2, hypot: Math.hypot, radians: v => v * (Math.PI / 180), degrees: v => v * (180 / Math.PI), copysign: (a, s) => s < 0 || Object.is(s, -0) ? -Math.abs(a) : Math.abs(a), isfinite: Number.isFinite, fabs: Math.abs, pow: Math.pow, dist: (a, z) => Math.hypot(...a.map((v, i) => v - z[i])) };
export const lru_cache = def((_, size = 64) => f => { const kept = new Map(), g = (...a) => { const k = key(a); if (!kept.has(k)) { if (kept.size >= size) kept.delete(kept.keys().next().value); kept.set(k, f(...a)); } return kept.get(k); }; g.$sig = f.$sig; return g; }, ['f', 'maxsize'], { maxsize: () => 64 });
/** Class attributes: seen on the class and on everything made from it. */
export const attrs = (c, o) => { for (const k in o) for (const x of [c, c.prototype]) Object.defineProperty(x, k, { value: o[k], writable: true, configurable: true }); return c; };
export { E, NA, S, arr, f32, np };
