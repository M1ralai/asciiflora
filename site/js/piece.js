// A piece as plain data -> its frames. piece.py, timeline.py, morph.py and bridge.py for the browser.
// Python checks the same pieces while the site is built; the tests compare both, picture by picture.
import * as $ from './py.js';
import { NA, arr, binary, f32, make, matmul, np, record, unit } from './nd.js';
import { Generator } from './random.js';
import { font, roles } from './font.js';
import { Image, ImageDraw, letters, stencil } from './draw.js';
import { LACKING, LIKE, MATERIALS, SETS, Scene, Scroll, Typesetter, add_material, blur, ease, rgb, span } from './core.js';
import facts from './facts.js';
import mathx from './c_mathx.js';
import base from './c_base.js';
import flora from './c_flora.js';
import fauna from './c_fauna.js';

const { min, max, floor } = Math, clamp = (v, a, z) => v < a ? a : v > z ? z : v, deep = v => v instanceof $.Dict ? $.dict(v) : Array.isArray(v) ? v.map(deep) : v, isNum = v => typeof v === 'number', isObj = v => v && typeof v === 'object' && !Array.isArray(v), rad = v => v * Math.PI / 180;
const q = v => typeof v === 'string' ? $.repr(v) : JSON.stringify(v);

// ---------- what compiled code finds around it ----------
const { looks: LOOKS, sections: SECTIONS, caption: CAPTION, repeat: REPEAT, whole: WHOLE, plugins: PLUGINS } = facts;
export const ACTORS = {};
const COLLECTIONS = {}, DOCS = new Map();
Object.assign(SETS, facts.sets);
class Wind { constructor(v) { this.v = +v; this.speed = 1; } valueOf() { return this.v; } }
class Stage { constructor(l = -5, r = 5, b = -8.9, t = 8.9) { this.left = l; this.right = r; this.bottom = b; this.top = t; } }
const param = $.def((default_, help, choices = null, vary = 0, keys = null, limits = null, steady = false) => ({ default: default_, choices, vary, keys, limits, steady }), ['default', 'help', 'choices', 'vary', 'keys', 'limits', 'steady']);
function check_keys(given, spec, where) {
  const out = new $.Dict();
  for (const [k, v] of given instanceof Map ? given : Object.entries(given)) {
    if (!spec.has(k)) throw new Error(`${where}: unknown key ${q(k)}. Allowed: ${[...spec.keys()].join(', ')}`);
    const [start, , lo, hi] = spec.get(k), pair = Array.isArray(start);
    if (typeof start === 'boolean') { if (typeof v !== 'boolean') throw new Error(`${where}.${k} must be true or false, got ${q(v)}`); out.set(k, v); continue; }
    const values = pair ? Array.isArray(v) ? v : [v, v] : [v];
    if (values.length !== (pair ? 2 : 1) || !values.every(isNum)) throw new Error(`${where}.${k} must be a number${pair ? ' or [heart, rim]' : ''}, got ${q(v)}`);
    if (values.some(x => !(x >= lo && x <= hi))) throw new Error(`${where}.${k} must be between ${lo} and ${hi}, got ${q(v)}`);
    if (WHOLE.includes(k) && !Number.isInteger(values[0])) throw new Error(`${where}.${k} must be a whole number, got ${q(v)}`);
    out.set(k, pair ? [...values] : values[0]);
  }
  return out;
}
const E = {
  f32, unit, np, blur: null, rgb: null, gradient: null, param, check_keys, Wind, Stage, ACTORS, COLLECTIONS, REPEAT, add_material, font, Image, ImageDraw, stencil, SETS, dataclass: c => c,
  actor: name => cls => { cls.kind = name; Object.defineProperty(cls.prototype, 'kind', { value: name }); ACTORS[name] = cls; return cls; },
  add_collection: $.def((name, things) => { COLLECTIONS[name] = things; }, ['name', 'things', 'title', 'note']), add_look() {}, add_glyph_set: (n, c) => { SETS[n] = c; },
};
/** Parameters of an actor, those of its parents first. */
function describe(kind) {
  if (!DOCS.has(kind)) { const chain = [], out = new Map(); for (let c = ACTORS[kind]; c && c !== $.Obj; c = Object.getPrototypeOf(c)) if (Object.hasOwn(c, '$own')) chain.unshift(c.$own); for (const own of chain) for (const [n, d, type] of own) out.set(n, { ...d, type }); DOCS.set(kind, out); }
  return DOCS.get(kind);
}
Object.assign(E, mathx($, E)); E.np = np;
E.ease = ease; E.span = $.def(span, ['t', 'start', 'end']); E.smooth = smooth; $.def(E.lerp, ['a', 'b', 't']);
/** Smoothstep, in one loop because everything uses it. */
function smooth(lo, hi, x) {
  if (lo instanceof NA || hi instanceof NA || x instanceof NA && x.late) { const u = np.clip(binary('div', binary('sub', f32(x), lo), binary('sub', hi, lo)), 0, 1); return binary('mul', binary('mul', u, u), binary('sub', 3, binary('mul', 2, u))); }
  const one = v => { v = clamp((v - lo) / (hi - lo), 0, 1); return v * v * (3 - 2 * v); }; if (isNum(x)) return one(x);
  x = f32(x); const o = new Float32Array(x.data.length); for (let i = 0; i < o.length; i++) o[i] = one(x.data[i]); return new NA(o, x.shape, 'f4');
}
Object.assign(E, base($, E)); Object.assign(E, flora($, E)); Object.assign(E, fauna($, E));
const { SPECIES, SHAPE, Actor } = E, HOME = new Set(Object.keys(ACTORS)), loaded = new Map();

/** The fonts a piece is set in. Titles on cards and letters on a compass count too. */
export const roles_ = state => [...new Set(['mono', ...needs(state).flatMap(n => facts.fonts[n]), state.glyphs?.font, ...(state.caption ?? []).map(c => c?.font ?? 'italic'), state.scroll?.show && state.scroll.font].filter(r => roles.includes(r)))];
/** Plugins come one by one, and only those that a piece uses. */
export const needs = state => { const found = new Set(), look = v => { if (Array.isArray(v)) v.forEach(look); else if (isObj(v)) { if (typeof v.type === 'string' && PLUGINS[v.type]) found.add(PLUGINS[v.type]); Object.values(v).forEach(look); } }; look(state.actor); return [...found].sort(); };
/** A plugin that is not on the list: a file the command line has compiled */
export const plug = file => import(file).then(m => { m.default($, { ...E }); });
export async function prepare(state) { for (const name of needs(state)) { if (!loaded.has(name)) loaded.set(name, import(`./c_${name}.js`).then(m => { m.default($, { ...E }); })); await loaded.get(name); } }

// ---------- a piece from a link ----------
const LIMITS = { leaves: 12, count: 400, pairs: 40, rings: 12, petals: 140, stamens: 200, seconds: 30, size: 200, fps: 30, zoom: 6 }, SIZES = ['1080x1920', '1080x1350', '1080x1080', '1920x1080'];
function walk(v, key = '', depth = 0) {
  if (depth > 12) throw new Error('this link is nested too deeply');
  if (Array.isArray(v)) return v.slice(0, 60).map(x => walk(x, key, depth + 1));
  if (typeof v === 'string') return [...v].slice(0, 2000).filter(c => c === '\n' || c === '\t' || c === ' ' || !/[\p{C}\p{Z}\ufe0e\ufe0f]/u.test(c)).join('');      // the last two are invisible: they only tell a phone whether ❤ shall be red
  if (typeof v === 'boolean' || v === null || v === undefined) return !!v;
  if (isNum(v)) { if (!Number.isFinite(v)) throw new Error(`${key} is not a number`); const top = LIMITS[key] ?? 1e4; return clamp(v, -top, top); }
  const e = Object.entries(v); if (e.length > 60) throw new Error('this link has too many settings');
  return Object.fromEntries(e.map(([k, x]) => [k.slice(0, 40), walk(x, k, depth + 1)]));
}
function bound(x, kind) {
  const doc = ACTORS[kind] ? describe(kind) : new Map(), events = x.then ?? [];
  if (!Array.isArray(events) || !events.every(isObj)) throw new Error('then must be a list of events');
  if (events.length > 24) throw new Error('24 events for one thing are the most this page draws');
  for (const box of [x, ...events]) for (const k in box) if (isNum(box[k])) { const [lo, hi] = doc.get(k)?.limits || (k === 'size' ? [.01, 20] : k === 'count' ? [0, 60] : [-Infinity, Infinity]); box[k] = clamp(box[k], lo, hi); }
  for (const e of events) if (isObj(e.into)) bound(e.into, String(e.into.type));
}
export function clean(state) {
  if (!isObj(state)) throw new Error('this link does not contain a piece');
  const { gift, ...rest } = state, s = walk(rest), p = s.piece ??= {};
  if (!SIZES.includes(`${p.width ?? 1080}x${p.height ?? 1920}`)) { delete p.width; delete p.height; }
  p.seconds = max(2, p.seconds ?? 10); p.cadence = clamp(Math.trunc(p.cadence ?? 15), 5, 15); p.fps = 30;
  const actors = s.actor ?? []; if (!Array.isArray(actors) || !actors.every(isObj)) throw new Error('actor must be a list');
  let total = 0; for (const a of actors) { for (const x of [a, ...a.each ?? []]) bound(x, String(a.type)); total += max(a.places?.length ?? 0, a.each?.length ?? 0, 1); if (total > 24) throw new Error('24 things in one piece are the most this page draws'); }
  delete p.plugins; const used = needs(s); if (used.length) p.plugins = used.map(n => n + '.py');
  if ((s.caption?.length ?? 0) > 6) throw new Error('6 captions are the most this page draws');
  for (const box of [s.glyphs, ...s.caption ?? [], s.scroll]) if (box && !roles.includes(box.font ?? 'mono')) delete box.font;
  if (s.glyphs?.cell) s.glyphs.cell = s.glyphs.cell.slice(0, 2).map(v => max(4, 2 * $.b.round(v / 2)));
  if (s.camera?.zoom) s.camera.zoom = s.camera.zoom.slice(0, 2).map(z => clamp(z, .15, 6));
  const text = s.scroll?.text; if (text !== undefined && text !== 'engine' && text !== 'piece' && !/\s/.test(text)) s.scroll.text = text + ' ';
  return s;
}
function smaller(s, width) {
  s = structuredClone(s); const p = s.piece, w = p.width ?? 1080, h = p.height ?? 1920, k = width / min(w, h); if (k >= 1) return s;
  const r = $.b.round; p.width = 2 * r(w * k / 2); p.height = 2 * r(h * k / 2); (s.glyphs ??= {}).cell = (s.glyphs.cell ?? [6, 10]).map(v => max(4, 2 * r(v * k / 2 + .1)));
  for (const c of s.caption ?? []) c.size = max(7, r((c.size ?? 34) * k));
  if (s.scroll) { s.scroll.size = max(6, r((s.scroll.size ?? 19) * k)); s.scroll.speed = (s.scroll.speed ?? 45) * k; }
  return s;
}
const name_ = k => /^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k);
const value = v => typeof v === 'boolean' ? String(v) : isNum(v) ? Number.isInteger(v) ? String(v) : v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0') : typeof v === 'string' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(value).join(', ')}]` : `{ ${Object.entries(v).map(([k, x]) => `${name_(k)} = ${value(x)}`).join(', ')} }`;
function dumps(table, path = '') {
  let plain = '', tables = '', lists = '';
  for (const [k, v] of Object.entries(table)) {
    const n = path ? `${path}.${name_(k)}` : name_(k);
    if (isObj(v)) { if (path.endsWith('then')) plain += `${name_(k)} = ${value(v)}\n`; else if (Object.keys(v).length) tables += `\n[${n}]\n` + dumps(v, n); } else if (Array.isArray(v) && v.length && v.every(isObj)) for (const x of v) lists += `\n[[${n}]]\n` + dumps(x, n);
    else if (Array.isArray(v) && !v.length && ['then', 'each', 'caption', 'actor'].includes(k)) continue; else plain += `${name_(k)} = ${value(v)}\n`;
  }
  return plain + tables + lists;
}
export const toml = state => '# Made with asciiflora. Draw it: python -m asciiflora render <folder with this file>\n' + dumps(clean(state)).replace(/^\n+/, '');

// ---------- events ----------
const EASES = { soft: ease, linear: u => clamp(u, 0, 1), snap: u => 1 - (1 - clamp(u, 0, 1)) ** 4, spring: u => u <= 0 ? 0 : u >= 1 ? 1 : 1 - (1 - u) ** 2 * Math.exp(-3 * u) * Math.cos(5.5 * Math.PI * u) }, FIXED = ['seed', 'enter', 'entrance', 'alive'];
const pathOf = (...p) => p.join('\u0001');
const mixHex = (stops, n) => { const c = stops.map(s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16))); return Array.from({ length: n }, (_, i) => { const u = i / max(n - 1, 1) * (c.length - 1), a = c[Math.trunc(u)], b = c[min(Math.trunc(u) + 1, c.length - 1)]; return a.map((x, j) => x + (b[j] - x) * (u - Math.trunc(u))); }); };
function before(params, doc, [k, n], stops) {
  if (k === 'colors') return stops(n);
  const v = params[k] ?? doc.get(k).default; if (n === undefined) return v; if (v.has(n)) return v.get(n);
  const s = params.species ?? doc.get('species')?.default; return k === 'shape' && SPECIES.has(s) ? SPECIES.get(s).get(n) : doc.get(k).keys.get(n)[0];
}
function readEvents(tables, params, doc, stops, where) {
  return tables.map((given, i) => {
    const at = `${where}.then ${i + 1}`; let { time, back = false, ease: how, ...raw } = given; how ??= 'shed' in raw ? 'linear' : 'soft';
    if (time === undefined) throw new Error(`${at} needs time = [start, end]`);
    if (isNum(time)) time = [time, time + 1];
    if (!(Array.isArray(time) && time.length === 2 && time.every(isNum) && time[0] < time[1])) throw new Error(`${at}.time must be [start, end] in seconds, got ${q(time)}`);
    if (typeof back !== 'boolean') throw new Error(`${at}.back must be true or false`); if (!EASES[how]) throw new Error(`${at}.ease: ${q(how)} is not one of ${Object.keys(EASES).join(', ')}`);
    if (!Object.keys(raw).length) throw new Error(`${at} changes nothing. Add a parameter with its new value, such as open = 0.2`);
    const to = [];
    for (let [k, v] of Object.entries(raw)) {
      if (k === 'colors') { for (const [m, c] of Object.entries(colours(v, `${at}.colors`, MATERIALS))) to.push([[k, m], c]); continue; }
      const d = doc.get(k); if (!d && doc.get('motion').keys.has(k)) throw new Error(`${at}: write it as motion = { ${k} = ${value(v)} }`); if (!d || FIXED.includes(k)) throw new Error(`${at}: ${q(k)} cannot be changed`);
      if (d.keys) { for (const [n, x] of check_keys(v, d.keys, `${at}.${k}`).pairs()) { if (n === 'speed' || typeof d.keys.get(n)[0] === 'boolean' || WHOLE.includes(n)) throw new Error(`${at}.${k}.${n} cannot change gradually, set it on the actor`); to.push([[k, n], x]); } continue; }
      const old = before(params, doc, [k], stops); if (Array.isArray(old) && Array.isArray(v) && v.length === 2 && old.length === 3) v = [...v, old[2]];
      if (d.type === 'float' && isNum(v) && !d.steady) to.push([[k], v]); else if (Array.isArray(old) && old.length && old.every(isNum) && Array.isArray(v) && v.length === old.length && v.every(isNum)) to.push([[k], v]);
      else if ((d.type === 'float' || Array.isArray(old)) && !d.steady) throw new Error(`${at}.${k} must look like the value it changes, ${q(old)}, got ${q(v)}`); else throw new Error(`${at}.${k} cannot change gradually, set it on the actor`);
    }
    return { start: time[0], end: time[1], back, ease: EASES[how], to };
  }).sort((a, b) => a.start - b.start);
}
function valuesAt(events, params, doc, stops, t) {
  const now = new Map();
  for (const e of events) {
    const u = (t - e.start) / (e.end - e.start); if (u <= 0 || e.back && u >= 1) continue; const k = e.back ? Math.sin(Math.PI * ease(u)) : e.ease(u);
    for (const [path, target] of e.to) {
      const id = pathOf(...path), old = now.get(id)?.value ?? before(params, doc, path, stops); let v;
      if (path[0] === 'colors') { const n = max(old.length, target.length), a = mixHex(old, n), b = mixHex(target, n), w = clamp(k, 0, 1); v = a.map((x, i) => '#' + x.map((c, j) => $.b.round(c + (b[i][j] - c) * w).toString(16).padStart(2, '0')).join('')); } else v = Array.isArray(old) ? old.map((a, i) => a + (target[i] - a) * k) : old + (target - old) * k;
      if (path.length === 2 && path[0] !== 'colors') { const [, , lo, hi] = doc.get(path[0]).keys.get(path[1]); v = Array.isArray(v) ? v.map(x => clamp(x, lo, hi)) : clamp(v, lo, hi); }
      now.set(id, { path, value: v });
    }
  }
  return now;
}
function applied(params, now) { const out = {}; for (const k in params) out[k] = params[k] instanceof $.Dict ? $.dict(params[k]) : params[k]; for (const { path: [k, n], value: v } of now.values()) if (k !== 'colors') { if (n === undefined) out[k] = v; else (out[k] ??= new $.Dict()).set(n, v); } return out; }

// ---------- one thing becomes another ----------
function split(tables, where) {
  const start = e => Array.isArray(e.time) ? e.time[0] ?? 0 : e.time ?? 0, first = tables.filter(e => 'into' in e).reduce((a, e) => !a || start(e) < start(a) ? e : a, null); if (!first) return [tables, null, []];
  let { time, into, ease: how = 'linear', ...extra } = first; if (isNum(time)) time = [time, time + 1.5];
  if (!(Array.isArray(time) && time.length === 2 && time.every(isNum) && time[0] < time[1])) throw new Error(`${where}: an event with into needs time = [start, end], got ${q(time)}`);
  if (Object.keys(extra).length) throw new Error(`${where}: write ${q(Object.keys(extra)[0])} inside into = { ... }, an event with into has only time and ease beside it`);
  if (!isObj(into) || !('type' in into)) throw new Error(`${where}: into needs a type, like into = { type = "flower", species = "rose" }`);
  const others = tables.filter(e => e !== first); return [others.filter(e => start(e) < time[0]), { time, ease: how, into }, others.filter(e => start(e) >= time[0])];
}
function front(scene) {
  const { w, h, parts } = scene, who = new Int32Array(w * h).fill(-1), near = new Float32Array(w * h).fill(Infinity); let total = 0; const from = [];
  for (const p of parts) { const [x, y, z] = scene.spots(p.pos); for (let i = 0; i < z.length; i++) if (x[i] > 0 && x[i] < w - 1 && y[i] > 0 && y[i] < h - 1 && z[i] > .6) { const at = (y[i] | 0) * w + (x[i] | 0); if (z[i] <= near[at]) { near[at] = z[i]; who[at] = total + i; } } from.push(total); total += z.length; }
  const out = []; for (const id of who) if (id >= 0) { let k = from.length - 1; while (from[k] > id) k--; const p = parts[k], j = id - from[k]; out.push([p.pos[3 * j], p.pos[3 * j + 1], p.pos[3 * j + 2], p.nrm[3 * j], p.nrm[3 * j + 1], p.nrm[3 * j + 2], p.tone[j], typeof p.mat === 'number' ? p.mat : p.mat[j]]); }
  return out;
}
/** Halves them above and below, then left and right, again and again: equal ranks end up in matching corners of both shapes. Value and place go into one number each, because plain numbers are sorted three times as fast as points, and the place keeps equal values in their order */
function ordered(points, levels) {
  const n = points.length, f = new Float32Array(1), bits = new Int32Array(f.buffer), P = 1 << 17, keys = [0, 1].map(ax => Float64Array.from(points, p => { f[0] = p[ax]; return P * (bits[0] < 0 ? -(bits[0] & 0x7fffffff) : bits[0]); })), all = new Float64Array(n); let order = Int32Array.from(points, (_, i) => i);
  for (let k = 0, size = n; k < levels; k++, size /= 2) {
    const key = keys[k ? k % 2 : 1], next = new Int32Array(n);
    for (let from = 0; from < n; from += size) { for (let i = 0; i < size; i++) all[from + i] = key[order[from + i]] + i; const part = all.subarray(from, from + size).sort(); for (let i = 0; i < size; i++) next[from + i] = order[from + part[i] - Math.floor(part[i] / P) * P]; }
    order = next;
  }
  return Array.from(order, i => points[i]);
}
function pair(first, second, seed) {
  const r = new Generator(seed); if (!first.parts.length || !second.parts.length) return null; const a = front(first), b = front(second); if (!a.length || !b.length) return null;
  const n = min(1 << Math.ceil(Math.log2(max(a.length, b.length, 1024))), 1 << 17), levels = max(2, Math.trunc(Math.log2(n)) - 5);
  const [p, s] = [a, b].map(part => { const m = part.length, pick = m >= n ? Array.from(r.permutation(m).data.subarray(0, n)) : [...Array(m).keys(), ...r.integers(0, m, n - m).data]; return ordered(pick.map(i => part[i]), levels); });
  const low = [0, 1, 2].map(k => p.reduce((v, x) => min(v, x[k]), Infinity)), high = [0, 1, 2].map(k => p.reduce((v, x) => max(v, x[k]), -Infinity)), luck = r.random(n).data, wide = r.normal(0, 1, [n, 3]).data;
  return { a: p, b: s, late: p.map((x, i) => .55 * (x[1] - low[1]) / max(high[1] - low[1], 1e-3) + .45 * luck[i]), side: wide.map((v, i) => v * [1, .7, .35][i % 3]), reach: Math.hypot(...high.map((v, i) => v - low[i])) * .035 };
}
/** The points on their way: u = 0 the first thing, 1 the second. Written with arrays, so that a graphics card can do it. */
function travel(scene, m, u) {
  if (!m.at) { const n = m.a.length, wide = (l, f, k) => { const o = new Float32Array(n * k); l.forEach((x, i) => { for (let c = 0; c < k; c++) o[k * i + c] = f(x, c, i); }); return new NA(o, k > 1 ? [n, k] : [n], 'f4'); }, one = (l, f) => wide(l, f, 1);
    m.at = { p: wide(m.a, (x, c) => x[c], 3), q: wide(m.b, (x, c) => x[c], 3), n: wide(m.a, (x, c) => x[3 + c], 3), o: wide(m.b, (x, c, i) => { const a = m.a[i]; return a[3] * x[3] + a[4] * x[4] + a[5] * x[5] < 0 ? -x[3 + c] : x[3 + c]; }, 3), s: one(m.a, x => x[6]), e: one(m.b, x => x[6]), first: one(m.a, x => x[7]), then: one(m.b, x => x[7]), late: one(m.late, x => x), side: wide(m.a, (_, c, i) => m.side[3 * i + c] * m.reach, 3) }; }
  const { p, q, n, o, s, e, first, then, late, side } = m.at, { add, sub, mul } = $, x = np.clip(sub(u * 1.7, mul(late, .7)), 0, 1), v = mul(mul(x, x), sub(3, mul(x, 2))), w = $.get(v, $.S(), null), go = (a, b, k) => add(a, mul(sub(b, a), k));
  scene.points(f32(add(go(p, q, w), mul(side, np.sin(mul(w, Math.PI))))), unit(go(n, o, w)), f32(go(s, e, v)), null, np.where($.lt(v, .5), first, then));
}

// ---------- the piece ----------
const known = (given, allowed, where) => { for (const k of Object.keys(given)) if (!allowed.includes(k)) throw new Error(`${where}: unknown key ${q(k)}. Allowed: ${allowed.join(', ')}`); };
const typeName = v => typeof v === 'string' ? 'str' : Array.isArray(v) ? 'list' : 'dict';
function typed(v, d, where) {
  if (typeof d === 'boolean') { if (typeof v !== 'boolean') throw new Error(`${where} must be true or false, got ${q(v)}`); return v; }
  if (isNum(d)) { if (!isNum(v)) throw new Error(`${where} must be a number, got ${q(v)}`); return v; }
  if (d instanceof $.Dict) { if (!isObj(v)) throw new Error(`${where} must be a dict, got ${q(v)}`); return v; }
  if (typeName(v) !== typeName(d)) throw new Error(`${where} must be a ${typeName(d)}, got ${q(v)}`);
  if (Array.isArray(d) && d.length && v.length !== d.length) throw new Error(`${where} needs ${d.length} values, got ${v.length}`); return v;
}
const section = (raw = {}, spec, where) => { known(raw, Object.keys(spec), where); return Object.fromEntries(Object.entries(spec).map(([k, d]) => [k, structuredClone(typed(raw[k] ?? d, d, `${where}.${k}`))])); };
function colours(given, where, allowed) { known(given, allowed, where); for (const k in given) if (!Array.isArray(given[k]) || !given[k].length || !given[k].every(c => /^#[0-9a-f]{6}$/i.test(c))) throw new Error(`${where}.${k} must be a list of colours, dark to light, like ['#5a1524', '#c2706b'], got ${q(given[k])}`); return given; }
const position = (p, where) => { if (!Array.isArray(p) || ![2, 3].includes(p.length) || !p.every(isNum)) throw new Error(`${where} must be [x, y] or [x, y, z], got ${q(p)}`); return [...p, 0].slice(0, 3); };

export class Piece {
  constructor(raw, sources = {}) {
    const S = Object.fromEntries(Object.keys(SECTIONS).map(k => [k, section(raw[k], SECTIONS[k], k)])); known(raw, [...Object.keys(SECTIONS), 'look', 'caption', 'actor', 'species'], 'piece.toml');
    Object.assign(this, { piece: S.piece, glyphs: S.glyphs, camera: S.camera, opening: S.opening, ending: S.ending, W: S.piece.width, H: S.piece.height, seconds: S.piece.seconds, species: new Map() });
    for (const [name, { based_on: from, ...shape }] of Object.entries(raw.species ?? {})) { const start = this.species.get(from) ?? (SPECIES.has(from) ? SPECIES.get(from) : null); if (from !== undefined && !start) throw new Error(`species.${name}: based_on ${q(from)} is not one of ${[...SPECIES.keys(), ...this.species.keys()].join(', ')}`); this.species.set(name, $.dict(start ?? $.dict(...SHAPE.pairs().map(([k, v]) => [k, v[0]])), check_keys(shape, SHAPE, `species.${name}`))); }
    this.look = this._look(raw.look ?? {}); this.captions = (raw.caption ?? []).map((c, i) => section(c, CAPTION, `caption ${i + 1}`)); if (!raw.actor?.length) throw new Error('the piece has no [[actor]]');
    const g = this.glyphs, L = this.look.materials; known(g.materials, MATERIALS, 'glyphs.materials');
    for (const n of MATERIALS) { const m = LIKE[n]; if (m && !L[n]) L[n] = L[m] ?? L.default; if (m && !g.materials[n] && g.materials[m]) g.materials[n] = g.materials[m]; }
    this.names = [...MATERIALS];
    const c = this.camera, ends = [c.center, c.center_to.length ? c.center_to : c.center], half = 5 / max(min(...c.zoom), .05), tall = half * this.H / this.W; this.stage = new Stage(min(...ends.map(e => e[0])) - half, max(...ends.map(e => e[0])) + half, min(...ends.map(e => e[1])) - tall, max(...ends.map(e => e[1])) + tall);
    this.actors = raw.actor.flatMap((a, i) => this._cast(a, i)); this.source = raw.actor.flatMap((a, i) => Array.from({ length: max(a.places?.length ?? 0, a.each?.length ?? 0, 1) }, (_, j) => [i, j]));
    try { this.type = new Typesetter(this.W, this.H, g.cell, { default: g.set, ...g.materials }, g, S.piece.seed); } catch (e) { throw e.message === LACKING ? e : new Error(`glyphs: ${e.message}`); }
    this.behind = S.scroll.show ? new Scroll(S.scroll, this.W, this.H, this.look.text, sources) : null;
    if (this.behind) for (const c of this.captions) if (c.text) { const s = c.size, wide = max(...this._widths(c)[1]), x = c.at[0] * this.W - wide * ({ left: 0, center: .5, right: 1 }[c.align] ?? 0), y = c.at[1] * this.H; this.behind.room([x - s, y - 1.7 * s, x + wide + s, y + (c.text.split('\n').length - 1) * s * c.leading + 1.1 * s], c.enter); }
    const [R, G, B] = rgb(this.look.ground), f = this.look.finish, { W, H } = this; this.ground = new Float32Array(W * H * 3);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 3) { const u = -1 + 2 * x / (W - 1), v = -1 + 2 * y / (H - 1), k = 1 - f.vignette * clamp(u * u * .45 + v * v * .55, 0, 1.2); this.ground[i] = R * k; this.ground[i + 1] = G * k; this.ground[i + 2] = B * k; }
  }
  /** The grain of the paper. Two million numbers, so it waits until a frame needs it. */
  get grain() { const k = `${this.W}x${this.H}`; if (Piece.kept?.k !== k) { const n = (this.H + 97) * (this.W + 89), a = new Float32Array(n), r = new Generator(2); for (let i = 0; i < n; i++) a[i] = r.gauss(); Piece.kept = { k, a }; } return Piece.kept.a; }
  _look(raw) {
    known(raw, ['name', 'ground', 'text', 'mode', 'materials', 'light', 'finish'], 'look'); const n = raw.name ?? 'nocturne'; if (!LOOKS[n]) throw new Error(`unknown look ${q(n)}: use one of ${Object.keys(LOOKS).join(', ')}`);
    const l = structuredClone(LOOKS[n]); for (const k of ['ground', 'text', 'mode']) l[k] = raw[k] ?? l[k]; for (const k of ['light', 'finish']) { known(raw[k] ?? {}, Object.keys(l[k]), `look.${k}`); Object.assign(l[k], raw[k]); }
    Object.assign(l.materials, colours(raw.materials ?? {}, 'look.materials', [...MATERIALS, 'default'])); return l;
  }
  _fields(raw, doc, where) {
    known(raw, [...doc.keys(), ...Object.keys(REPEAT)], where); const out = {};
    for (let [k, v] of Object.entries(raw)) {
      const at = `${where}.${k}`; if (k in REPEAT) { out[k] = typed(v, REPEAT[k], at); continue; } const d = doc.get(k); if (['at', 'root', 'tie'].includes(k) && Array.isArray(v) && v.length === 2) v = [...v, 0];
      out[k] = typed(v, d.default, at); if (['at', 'root', 'tie'].includes(k) && v.length) position(v, at);
      if (d.choices) { const can = d.choices instanceof Map ? [...d.choices.keys()] : d.choices; if (!can.includes(v) && !(k === 'species' && this.species.has(v))) throw new Error(`${at}: ${q(v)} is not one of ${can.join(', ')}`); }
      if (d.limits && !(v >= d.limits[0] && v <= d.limits[1])) throw new Error(`${at} must be between ${d.limits[0]} and ${d.limits[1]}, got ${q(v)}`); if (d.keys) out[k] = check_keys(v, d.keys, at);
    }
    colours(out.colors ?? {}, `${where}.colors`, MATERIALS); known(out.glyphs ?? {}, MATERIALS, `${where}.glyphs`); return out;
  }
  _cast({ type: kind, ...raw }, i) {
    if (!ACTORS[kind]) throw new Error(`actor ${i + 1}: type ${q(kind)} is not one of ${Object.keys(ACTORS).join(', ')}`);
    const where = `actor ${i + 1} (${kind})`, doc = describe(kind), all = { ...structuredClone(REPEAT), ...this._fields(raw, doc, where) }, { places: given, each, stagger, vary, ...base } = all, places = given.map((p, j) => position(p, `${where}.places ${j + 1}`));
    if (places.length && each.length && places.length !== each.length) throw new Error(`${where}: ${places.length} places but ${each.length} [[actor.each]] tables. Use one of them, or equal numbers`);
    const copies = Array.from({ length: max(places.length, each.length, 1) }, (_, j) => {
      const own = each.length ? this._fields(each[j], doc, `${where}.each ${j + 1}`) : {}; for (const k of ['places', 'each', 'stagger', 'vary']) if (k in own) throw new Error(`${where}.each ${j + 1}: ${k} belongs to the actor itself`); if (places.length) own.at ??= places[j];
      const f = { ...base, ...own }; for (const k in own) if (k in base) { if (own[k] instanceof $.Dict) f[k] = $.dict(base[k], own[k]); else if (isObj(own[k])) f[k] = { ...base[k], ...own[k] }; }
      if (!('then' in own)) f.then = f.then.map(e => { const dt = stagger * j; return dt && e.time ? { ...e, time: Array.isArray(e.time) ? e.time.map(x => x + dt) : e.time + dt } : e; }); return { j, f, own };
    }), group = copies.map(c => c.f.at ?? doc.get('at').default);
    return copies.map(({ j, f, own }) => this._actor(kind, doc, j ? this._differ(f, own, doc, j, stagger, vary) : f, group, j, where));
  }
  _differ(f, own, doc, j, stagger, vary) {
    f = { ...f }; const get = k => f[k] ?? doc.get(k).default, r = new Generator([get('seed'), j]);
    for (const [k, d] of doc) if (d.vary) { const v = get(k), u = (Array.isArray(v) ? Array.from(v, () => 0) : [0]).map(() => r.uniform(-1, 1) * d.vary * vary); if (!(k in own)) f[k] = Array.isArray(v) ? v.map((a, i) => a + u[i]) : v * (1 + u[0]); }
    if (!('seed' in own)) f.seed = get('seed') + j; if (!('enter' in own)) f.enter = get('enter').map(e => e + stagger * j); return f;
  }
  _actor(kind, doc, given, group, j, where) {
    const { colors, glyphs: chars, then: tables, ...f } = given, skin = {}, g = this.glyphs.materials, [then, change, later] = split(tables, where), L = this.look.materials;
    if (this.species.has(f.species)) { f.shape = $.dict(this.species.get(f.species), f.shape ?? new $.Dict()); f.species = doc.get('species').default; }
    const stops = m => colors[m] ?? L[m] ?? L.default, events = readEvents(then, f, doc, stops, where), changing = [...new Set(events.flatMap(e => e.to.filter(([p]) => p[0] === 'colors').map(([p]) => p[1])))].sort();
    for (const m of new Set([...Object.keys(colors), ...Object.keys(chars), ...changing])) { const spec = chars[m] ?? g[m] ?? this.glyphs.set, name = `${m} ${stops(m).join('/')} ${spec}` + (changing.includes(m) ? ` ${where} ${j}` : ''); if (!this.names.includes(name)) this.names.push(name); L[name] = stops(m); g[name] = spec; skin[m] = name; }
    const build = params => { const a = new ACTORS[kind](); for (const [k, d] of doc) a[k] = deep(params[k] ?? d.default); a.stage = this.stage; a.group = group; a.index = j; a.skin = skin; a.settle(); try { a.prepare(this.piece.wind); } catch (e) { throw new Error(`${where}: ${e.message}`); } return a; }, a = build(f);
    a.change = null; if (events.length) { a.now = t => valuesAt(events, f, doc, stops, t); a.pose = now => { const p = build(applied(f, now)); p.change = a.change; return p; }; } if (change) a.change = this._change(a, change, later, doc, f, group, j, where); return a;
  }
  _change(a, { time: [start, end], ease: how, into: { type: kind, ...into } }, later, doc, f, group, j, where) {
    if (!EASES[how]) throw new Error(`${where}: ease ${q(how)} is not one of ${Object.keys(EASES).join(', ')}`); where = `${where} into ${kind}`; if (!ACTORS[kind]) throw new Error(`${where}: type is not one of ${Object.keys(ACTORS).join(', ')}`);
    for (const k of ['places', 'each', 'stagger', 'vary', 'then']) if (k in into) throw new Error(`${where}: ${k} does not belong inside into. Later events are [[actor.then]] blocks of their own`);
    for (const e of later) if ('into' in e && Array.isArray(e.time) && e.time[0] < end) throw new Error(`${where}: the next change starts at ${e.time[0]} s, before this one has ended at ${end} s`);
    const own = describe(kind), g = { colors: {}, glyphs: {}, ...this._fields(into, own, where) }, now = a.now?.(start); g.at ??= [...now?.get('at')?.value ?? f.at ?? doc.get('at').default]; g.seed ??= f.seed ?? 1; g.entrance ??= 'still'; g.enter ??= [start - 1, start];
    return { start, end, ease: EASES[how], then: this._actor(kind, own, { ...g, then: later }, group, j, where), seed: [this.piece.seed, g.seed, j] };
  }
  stageOf(a, t) { let n = 0; while (a.change && t >= a.change.end) { a = a.change.then; n++; } return [a, n]; }
  /** Does something turn into something else at t whose points have no partners yet? Finding them takes a while */
  unpaired(t) { return this.actors.some(a => { const c = this.stageOf(a, t)[0].change; return c && t > c.start && c.pairs === undefined; }); }
  _show(scene, a, t, palette) {
    [a] = this.stageOf(a, t); const c = a.change && t > a.change.start ? a.change : null; if (!c) { a = this._at(a, t, palette); scene.skin = a.skin; return a.show(scene, t); }
    const ends = [[a, c.start], [c.then, c.end]]; if (c.pairs === undefined) { const before = record(null), drawn = ends.map(([x, when]) => { x = this._at(x, when, palette); const s = this.view(when); s.patch = scene.patch; s.skin = x.skin; x.show(s, when); return s; }); c.pairs = pair(...drawn, c.seed); record(before); }
    for (const [x, when] of ends) this._at(x, when, palette); if (c.pairs) travel(scene, c.pairs, c.ease((t - c.start) / (c.end - c.start)));
  }
  _at(a, t, palette) {
    if (!a.now) return a; const now = a.now(t); let id = ''; for (const [k, { path, value: v }] of now) if (path[0] === 'colors') { palette[a.skin[path[1]]] = v; now.delete(k); } else id += k + '=' + v + ';'; if (!now.size) return a;
    if (a.posed?.[0] !== id) a.posed = [id, a.pose(now)]; return a.posed[1];
  }
  moment(t) { return floor(t * this.piece.cadence + 1e-6) / this.piece.cadence; }
  view(t, Kind = Scene) {
    const u = t / this.seconds, k = ease(u) * .5 + .5 * u, c = this.camera, go = ([a, b]) => a + (b - a) * k, ctr = c.center_to.length ? c.center.map((a, i) => a + (c.center_to[i] - a) * k) : c.center;
    const s = new Kind(E, ...this.type.sub, rad(go(c.yaw)), rad(go(c.tilt)), go(c.zoom), [...ctr, 0], this.names); s.ink = this.look.mode === 'ink'; return s;
  }
  /** -> RGBA pixels of the drawing that is on screen at t */
  frame(t, stats) {
    t = this.moment(t); const scene = this.view(t), { W, H, type } = this, { w, h } = scene, f = this.look.finish, palette = { ...this.look.materials }; scene.patch = [type.cw / 2 / w * 10, type.ch / 2 / w * 10];
    for (const a of this.actors) this._show(scene, a, t, palette);
    if (stats) stats.scene = scene;
    const b = scene.resolve(this.look.light), { density, colour } = this._tone(b, palette), amount = this._presence(t), img = Float32Array.from(this.ground), out = new Uint8ClampedArray(W * H * 4), undo = this.ending.mode === 'undevelop' ? span(t, this.seconds - this.ending.seconds, this.seconds - .1) : 0;
    if (this.behind) this.behind.draw(img, t, b.cover, w, amount, 1 - undo);
    if (f.wash > 0 && type.edge === 'drawn') { const a = new Float32Array(w * h * 4); for (let i = 0; i < w * h; i++) { const d = density[i]; a[4 * i] = colour[3 * i] * d; a[4 * i + 1] = colour[3 * i + 1] * d; a[4 * i + 2] = colour[3 * i + 2] * d; a[4 * i + 3] = d; } const s = blur(a, h, w, 4, 1), k = f.wash * amount; for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p += 3) { const i = 4 * ((y >> 1) * w + (x >> 1)), v = 1 - s[i + 3] * k; img[p] = img[p] * v + s[i] * k; img[p + 1] = img[p + 1] * v + s[i + 1] * k; img[p + 2] = img[p + 2] * v + s[i + 2] * k; } }
    const { ink, paint, characters } = type.set(density, colour, b, this.names, amount); if (stats) Object.assign(stats, b, { density, colour, ink, characters });
    for (let i = 0, p = 0; i < ink.length; i++, p += 3) { const v = min(ink[i] * 1.28, 1); if (v) { img[p] += (paint[p] - img[p]) * v; img[p + 1] += (paint[p + 1] - img[p + 1]) * v; img[p + 2] += (paint[p + 2] - img[p + 2]) * v; } }
    if (f.halation > 0) { const h8 = floor(H / 8), w8 = floor(W / 8); let a = new Float32Array(h8 * w8 * 3); for (let y = 0; y < h8 * 8; y++) for (let x = 0; x < w8 * 8; x++) { const i = y * W + x, v = ink[i] / 64; if (v) { const p = 3 * ((y >> 3) * w8 + (x >> 3)); a[p] += paint[3 * i] * v; a[p + 1] += paint[3 * i + 1] * v; a[p + 2] += paint[3 * i + 2] * v; } } a = blur(a, h8, w8, 3, 3); const k = f.halation * 2.5; for (let y = 0, p = 0; y < H; y++) { const r = min(y >> 3, h8 - 1) * w8; for (let x = 0; x < W; x++, p += 3) { const q = 3 * (r + min(x >> 3, w8 - 1)); img[p] += a[q] * k; img[p + 1] += a[q + 1] * k; img[p + 2] += a[q + 2] * k; } } }
    for (const c of this.captions) this._caption(img, c, t, amount);
    const left = this.ending.mode === 'fade' ? span(t, this.seconds - this.ending.seconds, this.seconds - .1) : 0, n = Math.trunc(t * 1000), dy = n * 31 % 97, dx = n * 17 % 89, grain = f.grain > 0 ? this.grain : null, G = W + 89;
    for (let y = 0, i = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4, p += 3) { const g = grain ? grain[(dy + y) * G + dx + x] * f.grain : 0; for (let c = 0; c < 3; c++) { let v = img[p + c]; if (left) v += (this.ground[p + c] - v) * left; out[i + c] = floor(clamp(v + g, 0, 1) * 255); } out[i + 3] = 255; }
    return out;
  }
  _tone(b, palette) {
    const f = this.look.finish, N = b.cover.length, density = new Float32Array(N), colour = new Float32Array(3 * N), [lo, hi] = f.levels, paper = this.look.mode === 'ink', type = this.type.edge === 'type', inks = this.names.map(n => (palette[n] ?? palette.default).map(rgb));
    for (let i = 0; i < N; i++) {
      if (!b.cover[i]) continue; const tone = b.tone[i], shown = clamp(b.light[i], 0, 1.4) * (.38 + .74 * tone); let v = clamp((shown - lo) / (hi - lo), 0, 1); v = v * v * (3 - 2 * v) * .5 + v * .5; const line = type ? b.line[i] : max(b.line[i], b.rim[i]);
      density[i] = clamp(f.floor + (paper ? .95 * (1 - v) ** 1.15 : v) + f.line * line, 0, 1); let x = clamp(.72 * v + .28 * tone, 0, 1); if (this.look.mode === 'light') x = max(x, line * f.line);
      const c = inks[b.mat[i]], u = clamp(x, 0, 1) * (c.length - 1), k = min(u | 0, max(c.length - 2, 0)), a = c[k], z = c[min(k + 1, c.length - 1)], w = u - k; colour[3 * i] = a[0] + (z[0] - a[0]) * w; colour[3 * i + 1] = a[1] + (z[1] - a[1]) * w; colour[3 * i + 2] = a[2] + (z[2] - a[2]) * w;
    }
    return { density, colour };
  }
  _presence(t) { let a = this.opening.mode === 'develop' ? span(t, ...this.opening.span) : 1; if (this.ending.mode === 'undevelop') a = min(a, 1 - span(t, this.seconds - this.ending.seconds, this.seconds - .1)); return a; }
  _widths(c) { const f = font(c.font, c.size), lines = c.text.split('\n'); return [lines, lines.map(l => [...l].reduce((n, ch) => n + f.getlength(ch) + c.track * c.size, 0))]; }
  /** What a caption looks like at t: how far each letter is and how strong all of it. null = not to be seen */
  _said(c, t, amount) {
    const g = clamp((t - c.enter[0]) / max(c.enter[1] - c.enter[0], .01), 0, 1); if (g <= 0 || !c.text) return null; const gone = c.leave.length ? span(t, ...c.leave) : 0; if (gone >= 1) return null;
    return { g, k: c.opacity * (1 - gone) * (t > this.seconds / 2 ? amount : 1) / 255 };
  }
  _letters(c, { g, k }) {
    const f = font(c.font, c.size), [lines, widths] = this._widths(c), { W, H } = this, a = new Float32Array(W * H), total = max(1, lines.reduce((n, l) => n + [...l].length, 0)); let seen = 0, top = H, low = 0;
    lines.forEach((l, i) => { let x = c.at[0] * W - widths[i] * { left: 0, center: .5, right: 1 }[c.align]; const y = c.at[1] * H + i * c.size * c.leading; top = min(top, y - 2 * c.size); low = max(low, y + 2 * c.size); for (const ch of l) { letters(a, W, H, ch, x, y, f, Math.trunc(255 * ease(g * 1.6 - .6 * seen / total))); x += f.getlength(ch) + c.track * c.size; seen++; } });
    return { a, k, from: max(0, floor(top)) * W, to: min(H, Math.ceil(low)) * W };
  }
  _caption(img, c, t, amount) {
    const now = this._said(c, t, amount); if (!now) return; const { a, k, from, to } = this._letters(c, now), ink = rgb(this.look.text);
    for (let i = from; i < to; i++) if (a[i]) for (let j = 0; j < 3; j++) img[3 * i + j] += (ink[j] - img[3 * i + j]) * a[i] * k;
  }
  /** Where things are on the picture, for the editor: see handles() in bridge.py */
  handles(t) {
    t = this.moment(t); const view = this.view(t), out = [], { w, h } = view, spot = p => { const [x, y] = view.spots(Float32Array.from(p.flat())); return Array.from(x, (v, i) => [v / w, y[i] / h]); };
    this.actors.forEach((a, n) => {
      const [i, j] = this.source[n]; let stage, when = t; [a, stage] = this.stageOf(a, t); const c = a.change; if (c && t > c.start) { if (2 * t > c.start + c.end) { a = c.then; stage++; when = c.end; } else when = c.start; } a = this._at(a, when, {});
      const points = { at: a.at }; if (a.tie?.length) points.tie = a.tie;
      for (const name in points) {
        const at = [...points[name], 0].slice(0, 3), [o, p, r] = spot([at, [at[0] + 1, at[1], at[2]], [at[0], at[1] + 1, at[2]]]), A = p[0] - o[0], B = r[0] - o[0], C = p[1] - o[1], D = r[1] - o[1], det = A * D - B * C, back = Math.abs(det) > 1e-9 ? [D / det, -B / det, -C / det, A / det] : [0, 0, 0, 0]; let middle = at;
        if (name === 'at' && a.kind === 'flower') { const face = arr(a.gaze()).data, l = max(Math.hypot(...face), 1e-6), open = a.shape.get('open') || SPECIES.get(a.species).get('open'), lift = .55 * a.size * max(0, Math.cos(max(...open))); middle = at.map((v, k) => v + face[k] / l * lift); }
        const [mid] = spot([middle]), bones = {}; if (name === 'at' && a.joints) for (const [bone, [foot, tip, sign]] of a.joints(when).pairs()) bones[bone] = [...spot([[...foot.data], [...tip.data]]).flat(), sign];
        out.push({ i, j, stage, bones, point: name, cx: mid[0], cy: mid[1], at, x: o[0], y: o[1], size: +a.size, angle: +a.angle, unit: Math.hypot(A, C * h / w), back });
      }
    });
    return out;
  }
}
const open = new Map();
export function load(json, width, sources) {
  const k = `${width} ${json}`; let p = open.get(k); if (!p) { const s = smaller(clean(JSON.parse(json)), width); p = new Piece(s, { ...sources, piece: s.scroll?.text === 'piece' ? dumps(s).trim() : '' }); while (open.size > 2) open.delete(open.keys().next().value); } open.delete(k); open.set(k, p); return p;
}
export const internals = { E, COLLECTIONS, describe, HOME };
