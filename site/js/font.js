// Reads TrueType files and draws their characters with exact edges. The same code on every computer, so a shared link looks alike everywhere.
const ROLES = { mono: 'DejaVuSansMono', 'mono-bold': 'DejaVuSansMono-Bold', sans: 'DejaVuSansMono', serif: 'InstrumentSerif-Regular', italic: 'InstrumentSerif-Italic' };
const FILES = new Map(), SIZED = new Map();
export const roles = Object.keys(ROLES), fontFiles = [...new Set(Object.values(ROLES))];
export const fileOf = role => ROLES[role], hasFont = name => FILES.has(name);
/** index: which font of a collection (.ttc) */
export function addFont(name, buffer, index = 0) { FILES.set(name, new Face(buffer, index)); for (const k of SIZED.keys()) if (k.startsWith(name + '/')) SIZED.delete(k); }
/** What the small font files hold: Latin with Turkish, and the signs the engine and the pages use. The build cuts them by this line (site/cut.py). The first two are never drawn: a phone puts them behind a heart to make it red */
export const COMMON = /^[\ufe0e\ufe0f -~\u00a0-\u017f\u018f\u0218-\u021b\u0259\u2010-\u2015\u2018-\u2022\u2026\u2030\u2032\u2033\u2039\u203a\u20ac\u20ba\u2122←-↓∞─│┌┐└┘├┤┬┴┼╱╲╳█░▒▓■□◆◇○●★☆☺♀♂♠-♧♪♫✓✿❀❤]*$/;
const CUT = ['DejaVuSansMono', 'DejaVuSansMono-Bold'], FEW = new Set(), coming = new Map();
/** Fetches the font of a role from a folder, once. text: what is going to be set in it. Nearly every text gets by with the small file, a seventh of the whole one */
export async function fetchFont(role, folder, text = '') {
  const name = ROLES[role], small = CUT.includes(name) && COMMON.test(text), file = name + (small ? '-latin' : ''); if (FILES.has(name) && (small || !FEW.has(name))) return;
  if (!coming.has(file)) coming.set(file, fetch(new URL(`fonts/${file}.ttf`, folder)).then(async r => { if (!r.ok) throw new Error(`${file}.ttf is missing (${r.status})`); addFont(name, await r.arrayBuffer()); FEW[small ? 'add' : 'delete'](name); }).finally(() => coming.delete(file)));
  return coming.get(file);
}
/** Another font for a role: the command line draws with the fonts of the computer */
export function setRole(role, name) { ROLES[role] = name; }
export function font(role, size) {
  const name = ROLES[role], k = `${name}/${size}`;
  if (!name) throw new Error(`unknown font '${role}': use one of ${roles.join(', ')}`);
  if (!FILES.has(name)) throw new Error(`the font ${name} is not loaded`);
  if (!SIZED.has(k)) SIZED.set(k, new Sized(FILES.get(name), size));
  return SIZED.get(k);
}

class Face {
  constructor(buffer, index) {
    const v = this.v = new DataView(buffer), t = this.t = {}, o = v.getUint32(0) === 0x74746366 ? v.getUint32(12 + 4 * index) : 0;
    for (let i = 0, n = v.getUint16(o + 4); i < n; i++) t[String.fromCharCode(...new Uint8Array(buffer, o + 12 + 16 * i, 4))] = v.getUint32(o + 20 + 16 * i);
    if (!t.glyf) throw new Error('a font without TrueType outlines');
    this.em = v.getUint16(t.head + 18); this.long = v.getInt16(t.head + 50); this.count = v.getUint16(t.maxp + 4);
    this.up = v.getInt16(t.hhea + 4); this.down = v.getInt16(t.hhea + 6); this.wide = v.getUint16(t.hhea + 34);
    this.shapes = new Map(); this.ids = new Map();
    let best = -1;
    for (let i = 0, n = v.getUint16(t.cmap + 2); i < n; i++) { const at = t.cmap + v.getUint32(t.cmap + 8 + 8 * i), f = v.getUint16(at); if (f === 12 && best !== 12 || f === 4 && best < 0) { best = f; this.map = at; } }
    this.format = best;
  }
  id(code) {
    if (this.ids.has(code)) return this.ids.get(code);
    const { v, map } = this; let id = 0;
    if (this.format === 12) for (let i = 0, n = v.getUint32(map + 12); i < n; i++) { const at = map + 16 + 12 * i, a = v.getUint32(at); if (code >= a && code <= v.getUint32(at + 4)) { id = v.getUint32(at + 8) + code - a; break; } }
    else if (code < 65536) {
      const n = v.getUint16(map + 6), end = map + 14, start = end + n + 2;
      for (let i = 0; i < n; i += 2) if (code <= v.getUint16(end + i)) {
        const a = v.getUint16(start + i); if (code < a) break;
        const at = start + 2 * n + i, off = v.getUint16(at), shift = v.getInt16(start + n + i);
        id = off ? v.getUint16(at + off + 2 * (code - a)) : code; if (id || !off) id = id + shift & 65535;
        break;
      }
    }
    this.ids.set(code, id);
    return id;
  }
  advance(id) { return this.v.getUint16(this.t.hmtx + 4 * Math.min(id, this.wide - 1)); }
  /** Outline as closed curves of [x, y, on the line?] in font units. */
  shape(id) {
    if (this.shapes.has(id)) return this.shapes.get(id);
    const { v, t } = this, at = k => this.long ? v.getUint32(t.loca + 4 * k) : 2 * v.getUint16(t.loca + 2 * k), out = [];
    this.shapes.set(id, out);
    let p = t.glyf + at(id);
    if (at(id + 1) === at(id)) return out;
    const n = v.getInt16(p); p += 10;
    if (n < 0) {
      for (let flags = 32; flags & 32;) {
        flags = v.getUint16(p); const part = v.getUint16(p + 2); p += 4;
        let dx, dy, a = 1, b = 0, c = 0, d = 1; const f = () => { const x = v.getInt16(p) / 16384; p += 2; return x; };
        if (flags & 1) { dx = v.getInt16(p); dy = v.getInt16(p + 2); p += 4; } else { dx = v.getInt8(p); dy = v.getInt8(p + 1); p += 2; }
        if (flags & 8) a = d = f(); else if (flags & 64) { a = f(); d = f(); } else if (flags & 128) { a = f(); b = f(); c = f(); d = f(); }
        for (const ring of this.shape(part)) out.push(ring.map(([x, y, on]) => [a * x + c * y + dx, b * x + d * y + dy, on]));
      }
      return out;
    }
    const ends = Array.from({ length: n }, (_, i) => v.getUint16(p + 2 * i)); p += 2 * n; p += 2 + v.getUint16(p);
    const total = n ? ends[n - 1] + 1 : 0, flags = [];
    while (flags.length < total) { const f = v.getUint8(p++); flags.push(f); if (f & 8) for (let r = v.getUint8(p++); r > 0; r--) flags.push(f); }
    const line = (short, same) => { let c = 0; return flags.map(f => { if (f & short) { const d = v.getUint8(p++); c += f & same ? d : -d; } else if (!(f & same)) { c += v.getInt16(p); p += 2; } return c; }); };
    const xs = line(2, 16), ys = line(4, 32);
    let k = 0; for (const e of ends) { const ring = []; for (; k <= e; k++) ring.push([xs[k], ys[k], flags[k] & 1]); if (ring.length > 1) out.push(ring); }
    return out;
  }
}

class Sized {
  constructor(face, size) { this.face = face; this.size = size; this.k = size / face.em; this.kept = new Map(); this.up = Math.ceil(face.up * this.k); this.down = Math.floor(face.down * this.k); }
  has(ch) { return this.face.id(ch.codePointAt(0)) > 0; }
  step(ch) { return Math.round(this.face.advance(this.face.id(ch.codePointAt(0))) * this.k * 64) / 64; }
  getlength(text) { let n = 0; for (const ch of text) n += this.step(ch); return n; }
  /** One character: coverage 0..1 in a box whose corner is x0, y0 from the start of the character on its line. fx, fy: part of a pixel it is moved by */
  glyph(ch, fx = 0, fy = 0, stroke = 0) {
    const q = Math.round(fx * 64), r = Math.round(fy * 64), key = `${ch}/${q}/${r}/${stroke}`;
    let g = this.kept.get(key);
    if (g) return g;
    const { k } = this, lines = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const to = ([x, y]) => [x * k + q / 64, -y * k + r / 64], edge = (a, b) => lines.push([a[0], a[1], b[0], b[1]]);
    for (const ring of this.face.shape(this.face.id(ch.codePointAt(0)))) {
      const n = ring.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1];
      let s = ring.findIndex(p => p[2]), first = s < 0 ? mid(ring[n - 1], ring[0]) : ring[s]; if (s < 0) s = -1;
      let from = to(first), bend = null; const start = from;
      const curve = (c, z) => { const steps = Math.max(1, Math.ceil(Math.sqrt(Math.hypot(from[0] - 2 * c[0] + z[0], from[1] - 2 * c[1] + z[1])) * 2)); let a = from; for (let i = 1; i <= steps; i++) { const t = i / steps, u = 1 - t, b = i === steps ? z : [u * u * from[0] + 2 * u * t * c[0] + t * t * z[0], u * u * from[1] + 2 * u * t * c[1] + t * t * z[1]]; edge(a, b); a = b; } from = z; };
      for (let i = 1; i <= (s < 0 ? n : n - 1); i++) {
        const p = ring[(s + i + n) % n];
        if (p[2]) { const z = to(p); if (bend) curve(to(bend), z); else { edge(from, z); from = z; } bend = null; } else { if (bend) curve(to(bend), to(mid(bend, p))); bend = p; }
      }
      if (bend) curve(to(bend), start); else edge(from, start);
    }
    for (const [a, b, c, d] of lines) { x0 = Math.min(x0, a, c); x1 = Math.max(x1, a, c); y0 = Math.min(y0, b, d); y1 = Math.max(y1, b, d); }
    if (!lines.length) g = { x: 0, y: 0, w: 0, h: 0, a: new Float32Array(0) };
    else { x0 = Math.floor(x0) - stroke; y0 = Math.floor(y0) - stroke; const w = Math.ceil(x1) + stroke - x0 + 1, h = Math.ceil(y1) + stroke - y0 + 1; g = { x: x0, y: y0, w, h, a: cover(lines, x0, y0, w, h) }; if (stroke) g.a = thicker(g.a, w, h, stroke); }
    if (this.kept.size > 4000) this.kept.clear();
    this.kept.set(key, g);
    return g;
  }
}

/** Share of every pixel inside the outline: each edge adds its area, a running sum along the row fills the rest. */
function cover(lines, x0, y0, w, h) {
  const a = new Float64Array(w * h + 2);
  for (let [px, py, qx, qy] of lines) {
    if (py === qy) continue;
    px -= x0; qx -= x0; py -= y0; qy -= y0;
    const dir = py < qy ? 1 : -1; if (dir < 0) { [px, qx] = [qx, px]; [py, qy] = [qy, py]; }
    const slope = (qx - px) / (qy - py); let x = px;
    for (let y = Math.floor(py), end = Math.ceil(qy); y < end; y++) {
      const dy = Math.min(y + 1, qy) - Math.max(y, py), next = x + slope * dy, d = dy * dir, [l, r] = x < next ? [x, next] : [next, x], lf = Math.floor(l), rc = Math.ceil(r), at = y * w + lf;
      if (rc <= lf + 1) { const m = .5 * (l + r) - lf; a[at] += d - d * m; a[at + 1] += d * m; } else {
        const s = 1 / (r - l), f = l - lf, a0 = .5 * s * (1 - f) ** 2, e = r - rc + 1, am = .5 * s * e * e;
        a[at] += d * a0;
        if (rc === lf + 2) a[at + 1] += d * (1 - a0 - am); else { const a1 = s * (1.5 - f); a[at + 1] += d * (a1 - a0); for (let i = lf + 2; i < rc - 1; i++) a[y * w + i] += d * s; a[y * w + rc - 1] += d * (1 - (a1 + (rc - lf - 3) * s) - am); }
        a[y * w + rc] += d * am;
      }
      x = next;
    }
  }
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, v = 0, i = y * w; x < w; x++, i++) { v += a[i]; o[i] = Math.min(Math.abs(v), 1); }
  return o;
}
function thicker(a, w, h, r) {
  const o = a.slice(), near = [];
  for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const k = Math.min(1, r + .5 - Math.hypot(x, y)); if (k > 0 && (x || y)) near.push([x, y, k]); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = a[y * w + x]; for (const [dx, dy, k] of near) { const X = x + dx, Y = y + dy; if (X >= 0 && X < w && Y >= 0 && Y < h) v = Math.max(v, a[Y * w + X] * k); } o[y * w + x] = v; }
  return o;
}
