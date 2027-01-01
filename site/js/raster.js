// Scene, light, characters and paper on the graphics card: what core.js and piece.js do with loops, for all points and all pixels at once.
// The two have to look the same; a change to resolve(), set(), _tone() or frame() there belongs here too. Tested picture against picture in tests/browser.mjs.
import { NA, arr, binary, broadcast, f32, matmul, np, record, unit } from './nd.js';
import { PASS, close, open } from './card.js';
import { LEVELS, Scene, dice, ease, rgb, span } from './core.js';
import { Press, recorder, trace, LATER } from './trace.js';

const { min, max, floor } = Math, SHADE = 420;
const PICK = 'ivec2 c_ = ivec2(gl_VertexID & 2047, gl_VertexID >> 11);';
const POINT = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; uniform sampler2D P, N; uniform vec3 X, Y, Z, C; uniform vec2 size; uniform float D, f0; flat out vec4 place, turned; flat out float mat;
void main() { ${PICK} vec4 p = texelFetch(P, c_, 0); gl_PointSize = 2.; gl_Position = vec4(9, 9, 9, 1); vec3 a = p.xyz - C; float q = D - dot(a, Z), f = f0 / max(q, .5), x = size.x / 2. + dot(a, X) * f, y = size.y / 2. - dot(a, Y) * f;
  if (p.w < .5 || !(x > 0. && x < size.x - 2. && y > 0. && y < size.y - 2. && q > .6)) return; place = vec4(p.xyz, q); turned = texelFetch(N, c_, 0); mat = p.w; gl_Position = vec4((floor(vec2(x, y)) + 1.) / size * 2. - 1., min(q / 200., 1.) * 2. - 1., 1); }`;
const LAMP = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; uniform sampler2D P; uniform vec3 A, B, K, C; uniform float s;
void main() { ${PICK} vec4 p = texelFetch(P, c_, 0); gl_PointSize = 1.; vec3 a = p.xyz - C; vec2 u = floor(clamp((vec2(dot(a, A), dot(a, B)) * s + .5) * ${SHADE}., 0., ${SHADE - 1}.)); gl_Position = p.w < .5 ? vec4(9, 9, 9, 1) : vec4((u + .5) / ${SHADE}. * 2. - 1., clamp((dot(a, K) + 100.) / 200., 0., 1.) * 2. - 1., 1); }`;
const TILE = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; uniform sampler2D spots, tiles, inks; uniform ivec2 cell; uniform vec2 size; flat out ivec2 from, at; flat out float press; flat out vec3 ink; uniform int across;
void main() { ivec2 c = ivec2(gl_InstanceID & 255, gl_InstanceID >> 8); vec4 s = texelFetch(spots, c, 0), t = texelFetch(tiles, c, 0); int k = int(t.x + .5); from = ivec2(k % across, k / across) * cell; at = ivec2(int(s.y), int(s.x) * cell.y); press = t.y; ink = texelFetch(inks, c, 0).rgb;
  vec2 q = vec2(gl_VertexID == 1 || gl_VertexID == 3 || gl_VertexID == 4, gl_VertexID == 2 || gl_VertexID >= 4); if (gl_VertexID == 3) q = vec2(1, 0); if (gl_VertexID == 4) q = vec2(1, 1); if (gl_VertexID == 5) q = vec2(0, 1); gl_Position = vec4((vec2(at) + q * vec2(cell)) / size * 2. - 1., 0, 1); }`;
const FRAG = {
  point: `flat in vec4 place, turned; flat in float mat; layout(location = 0) out vec4 a; layout(location = 1) out vec4 b; layout(location = 2) out vec4 c; void main() { a = place; b = turned; c = vec4(mat / 255., 0, 0, 1); }`,
  lamp: `void main() {}`,
  // light on every spot, before the folds are darkened: light, tone, distance, covered
  light: `uniform sampler2D a, b, c, dark; uniform vec3 key, fill, view, A, B, C; uniform float s, soft, shadow, ambient, diffuse, through, near, zoom; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); if (texelFetch(c, p, 0).r == 0.) { o = vec4(0); return; } vec4 g = texelFetch(a, p, 0), t = texelFetch(b, p, 0); vec3 n = t.xyz; if (dot(n, view) < 0.) n = -n; float d = dot(n, key), shade = 1.;
  if (shadow > 0.) { vec3 q = g.xyz - C; float h = dot(q, key), l = 0.; ivec2 u = ivec2(clamp((vec2(dot(q, A), dot(q, B)) * s + .5) * ${SHADE}., 0., ${SHADE - 1}.)); const ivec2 way[5] = ivec2[5](ivec2(0), ivec2(2, 1), ivec2(-1, 2), ivec2(-2, -1), ivec2(1, -2)); for (int i = 0; i < 5; i++) l += clamp(1. - (AT(dark, u + way[i]).r * 200. - 100. - h - soft) / (soft * 2.), 0., 1.); shade = 1. - shadow * (1. - l / 5.); }
  o = vec4(ambient * (.6 + .4 * (.5 + .5 * dot(n, fill))) + diffuse * clamp(d, 0., 1.) * shade + through * clamp(-d, 0., 1.) * (.4 + .6 * shade), t.w, (near - g.w) * zoom, 1); }`,
  // folds, outlines, then how dense the type is and in which colour. o: colour and density, marks: covered, material, line
  tone: `uniform sampler2D a, c, lit, r3, r10, inks; uniform float occlusion, zoom, lo, hi, floor_, strong; uniform bool paper, type, bright; layout(location = 0) out vec4 o; layout(location = 1) out vec4 marks;
void main() { ivec2 p = ivec2(gl_FragCoord.xy), n = textureSize(a, 0); vec4 l = texelFetch(lit, p, 0); if (l.w == 0.) { o = vec4(0); marks = vec4(0); return; } float light = l.x, z = l.z; vec2 b;
  b = texelFetch(r3, p, 0).zw; light *= 1. - clamp((b.x / max(b.y, 1e-3) - z) * 1.3, 0., .7) * occlusion; b = texelFetch(r10, p, 0).zw; light *= 1. - clamp((b.x / max(b.y, 1e-3) - z) * .5, 0., .7) * occlusion;
  float s = 0., on = 0.; const ivec2 way[4] = ivec2[4](ivec2(0, -1), ivec2(0, 1), ivec2(-1, 0), ivec2(1, 0)); for (int i = 0; i < 4; i++) { vec4 q = texelFetch(lit, (p + way[i] + n) % n, 0); if (q.w > 0.) { on++; s = max(s, z - q.z); } } float line = clamp(s * 5. - .35, 0., 1.), rim = on < 3.5 ? 1. : 0.;
  float v = clamp((clamp(light, 0., 1.4) * (.38 + .74 * l.y) - lo) / (hi - lo), 0., 1.); v = v * v * (3. - 2. * v) * .5 + v * .5; float ln = type ? line : max(line, rim); int m = int(texelFetch(c, p, 0).r * 255. + .5) - 1;
  float x = clamp(.72 * v + .28 * l.y, 0., 1.); if (bright) x = max(x, ln * strong); int k = int(texelFetch(inks, ivec2(0, m), 0).r); float u = clamp(x, 0., 1.) * float(k - 1); int i = min(int(u), max(k - 2, 0)); vec3 e = texelFetch(inks, ivec2(1 + i, m), 0).rgb;
  o = vec4(e + (texelFetch(inks, ivec2(1 + min(i + 1, k - 1), m), 0).rgb - e) * (u - float(i)), clamp(floor_ + (paper ? .95 * pow(max(1. - v, 0.), 1.15) : v) + strong * ln, 0., 1.)); marks = vec4(1, float(m) / 255., line, 1); }`,
  // the best character for every place. spots: row, x, line of a text or -1, dice; more: set, place, veil
  pick: `uniform sampler2D spots, more, tone, marks, flat_, facts, luck; uniform vec4 sets[SETS]; uniform float peaks[SETS]; uniform float structure, mixed, presence; uniform bool whole; layout(location = 0) out vec4 o; layout(location = 1) out vec4 ink;
void main() { ivec2 c = ivec2(gl_FragCoord.xy); vec4 s = texelFetch(spots, c, 0), e = texelFetch(more, c, 0); if (e.w == 0.) { o = vec4(0); return; } int W = textureSize(tone, 0).x, set = int(e.x), base = int(sets[set].x), count = int(sets[set].y); ivec2 p = ivec2(int(s.y) / 2, int(s.x) * PH); float d[PW * PH]; bool on[PW * PH]; float share = 0., sum = 0.; vec3 g = vec3(0);
  for (int i = 0; i < PW * PH; i++) { ivec2 q = p + ivec2(i % PW, i / PW); q.x = min(q.x, W - 1); vec4 t = texelFetch(tone, q, 0); on[i] = texelFetch(marks, q, 0).r > 0.; d[i] = t.a; sum += t.a; if (on[i]) { share++; g += t.rgb; } } share = max(share, 1e-3); g /= share; float n = float(PW * PH), mean = sum / share, tone_;
  if (whole) { tone_ = clamp(mean, 0., 1.); float a = 0.; for (int i = 0; i < PW * PH; i++) { if (!on[i]) d[i] = mean; a += d[i]; } mean = a / n; } else { mean = sum / n; tone_ = clamp(mean, 0., 1.); }
  float press = whole ? .2 + .8 * tone_ : .4 + .6 * pow(tone_, .7); if (presence < 1.) press *= clamp((presence - e.z * .75) / .25, 0., 1.);
  int level = int(clamp(roundEven((mean + (s.w - .5) * .35) * ${LEVELS - 1}.), 0., ${LEVELS - 1}.)), best = 0;
  if (s.z >= 0.) best = int(s.z); else { float peak = peaks[set], want = mean * peak * 1.05, k = peak * 2.2 * structure, stiff = n * (1. + 5. * (1. - structure)), least = 1e30; int row = int(e.y);
    for (int j = whole ? 1 : 0; j < count; j++) { vec2 f = texelFetch(facts, ivec2(base + j, 0), 0).xy; float dot_ = 0.; for (int i = 0; i < PW * PH; i++) dot_ += (d[i] - mean) * texelFetch(flat_, ivec2(i, base + j), 0).r; float cost = (want - f.x) * (want - f.x) * stiff - 2. * k * dot_ + structure * (f.y - f.x * f.x * n) * .55 + texelFetch(luck, ivec2(base + j, row), 0).r * mixed * peak; if (cost < least) { least = cost; best = j; } } }
  o = vec4(float((base + best) * ${LEVELS} + level), press, 0, 1); ink = vec4(g, 1); }`,
  tile: `flat in ivec2 from, at; flat in float press; flat in vec3 ink; uniform sampler2D atlas; out vec4 o; void main() { o = vec4(ink, texelFetch(atlas, from + ivec2(gl_FragCoord.xy) - at, 0).r * press); }`,
  thick: `uniform sampler2D t; out vec4 o; void main() { vec4 c = texelFetch(t, ivec2(gl_FragCoord.xy), 0); o = vec4(c.rgb * c.a, c.a); }`,
  small: `uniform sampler2D t; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 8; vec3 s = vec3(0); for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) { vec4 c = texelFetch(t, p + ivec2(x, y), 0); s += c.rgb * c.a; } o = vec4(s / 64., 1); }`,
  // paper, running text, a wash of colour, the characters, their glow, the captions, grain
  paper: `uniform sampler2D ink, wash, glow, words, grain, text, room, masks; uniform vec3 ground, pen, ran; uniform vec2 size; uniform float vignette, washed, halation, grainy, left, scroll, cover, fade, opacity, amount; uniform bool running; uniform ivec2 shift; uniform int top, pitch, slots, lines, side; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec2 u = -1. + 2. * vec2(p) / (size - 1.); vec3 base = ground * (1. - vignette * clamp(u.x * u.x * .45 + u.y * u.y * .55, 0., 1.2)), c = base;
  if (running) { int at = top + p.y, line = at >= 0 ? at / pitch : -((-at + pitch - 1) / pitch); float a = texelFetch(text, ivec2(p.x, ((line % slots) + slots) % slots * pitch + at - line * pitch), 0).r; float n = side < 2 ? size.y : size.x, i = side < 2 ? float(p.y) : float(p.x); if (side == 0 || side == 2) i = n - 1. - i;
    float away = i / (n - 1.) / max(cover, 1e-6), g = fade > 0. ? clamp((1. - away) / max(fade, 1e-6), 0., 1.) : away <= 1. ? 1. : 0.; g = g * g * (3. - 2. * g) * opacity; float r = max(clamp(texelFetch(room, p / 2, 0).w * 4.5, 0., 1.) * amount, texelFetch(masks, p / 2, 0).r); c = mix(c, ran, a * g * scroll * (1. - r)); }
  if (washed > 0.) { vec4 w = texelFetch(wash, p / 2, 0); c = c * (1. - w.a * washed) + w.rgb * washed; }
  vec4 k = texelFetch(ink, p, 0); c = mix(c, k.rgb, min(k.a * 1.28, 1.)); if (halation > 0.) c += AT(glow, p / 8).rgb * halation; c = mix(c, pen, texelFetch(words, p, 0).r); c = mix(c, base, left);
  if (grainy > 0.) c += texelFetch(grain, p + shift, 0).r * grainy; o = vec4(floor(clamp(c, 0., 1.) * 255.) / 255., 1); }`,
  show: `uniform sampler2D t; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy); p.y = textureSize(t, 0).y - 1 - p.y; o = vec4(texelFetch(t, p, 0).rgb, 1); }`,
};

/** A scene whose points go straight to the card instead of into a list. */
class Quick extends Scene {
  begin(brush, light) {
    const { card } = brush, { gl } = card, m = this.m.data, mT = this.m.T, k = unit(matmul(mT, unit(f32(light.key)))).data, K = new NA(k, [3], 'f4'), a = unit(np.cross(K, f32([.1, .95, .3]))), b = np.cross(K, a);
    this.lamp = { A: a.data, B: b.data, K: k, C: this.center.data, s: .5 / (9 / max(this.zoom, .6)) }; this.key = k; this.fill = unit(matmul(mT, f32([.7, -.2, .5]))).data; this.dim = light.shadow > 0; this.any = false;
    this.eye = { X: m.slice(0, 3), Y: m.slice(3, 6), Z: m.slice(6, 9), C: this.center.data, size: [this.w, this.h], D: this.distance, f0: this.zoom * this.distance * this.w / 10 };
    const { G, dark } = brush; card.aim([G.a, G.b, G.c], G.z); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); card.aim([], dark); gl.clearDepth(0); gl.clear(gl.DEPTH_BUFFER_BIT);
  }
  add(pos, nrm, material, tone, keep = null) {
    if (!this.index.has(material)) throw new Error(`unknown material '${material}'`);
    pos = f32(pos); nrm = f32(nrm); const lead = pos.shape.slice(0, -1);
    if (pos.shape.at(-1) !== 3 || nrm.shape.at(-1) !== 3) throw new Error(`scene.add needs points and normals shaped (..., 3), got (${pos.shape}) and (${nrm.shape})`);
    nrm = broadcast(nrm, pos.shape).reshape(-1, 3); pos = pos.reshape(-1, 3); tone = broadcast(f32(tone), lead).ravel(); if (!pos.shape[0]) return;
    if (keep !== null) { keep = arr(keep); if (keep.kind !== 'b1') keep = binary('ne', keep, 0); keep = broadcast(keep, keep.ndim === 1 ? tone.shape : keep.shape); keep = broadcast(keep, keep.ndim === 1 ? tone.shape : lead).ravel(); }
    if (this.move) [pos, nrm] = this.move(pos, nrm, material);
    if (this.reveal < 1) {
      const [pw, ph] = this.patch, at = (k, s) => np.clip(binary('add', np.floor(binary('div', np.take(pos, k, 1), Math.fround(s))), HALF), 0, 2 * HALF - 1), spot = binary('add', binary('mul', at(1, ph), 2 * HALF), at(0, pw)).astype('i8');
      const here = binary('lt', np.take(patches(), spot, 0), this.reveal);
      keep = keep ? binary('and_', keep, here) : here;
    }
    this.points(f32(pos), f32(nrm), tone, keep, this.index.get(this.skin[material] ?? material));
  }
  /** Small things are collected in one pair of textures and drawn together: every change of target costs a card more than the points themselves. */
  points(pos, nrm, tone, keep, mat) {
    const { press, crowd } = this.brush, n = pos.shape[0], rows = Math.ceil(n / 2048), solo = !tune.crowd || rows > CROWD; if (!solo && this.row + rows > CROWD) this.flush(); if (solo) this.flush();
    const go = () => press.points(n, pos, nrm, tone, keep, mat, solo ? undefined : crowd, solo ? 0 : this.row); let made; try { made = go(); } catch (e) { if (!/too many/.test(e.message)) throw e; for (const a of [pos, nrm, tone, keep]) a?.data; made = go(); }
    this.any = true; if (press.missing) { press.done(); return; }
    if (solo) this.splat(made, [[0, n]]); else { this.waiting.push([this.row * 2048, n]); this.row += rows; } press.done();
  }
  row = 0; waiting = [];
  flush() { if (this.waiting.length && !this.brush.press.missing) this.splat(this.brush.crowd, this.waiting); this.waiting = []; this.row = 0; }
  splat([place, turned], parts) {
    const { card, G, dark, P } = this.brush, { gl } = card;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); card.aim([G.a, G.b, G.c], G.z); card.use(P.point, { P: place, N: turned, ...this.eye }); for (const [from, n] of parts) gl.drawArrays(gl.POINTS, from, n);
    if (this.dim) { gl.depthFunc(gl.GEQUAL); card.aim([], dark); card.use(P.lamp, { P: place, ...this.lamp }); for (const [from, n] of parts) gl.drawArrays(gl.POINTS, from, n); }
    gl.disable(gl.DEPTH_TEST);
  }
}
const CROWD = 512; export const tune = { crowd: true };
/** When each patch of a dissolving thing appears. The same numbers as in core.js, looked up because a card would round them differently. */
const HALF = 256; let kept = null;
const patches = () => { if (!kept) { kept = new NA(new Float32Array(4 * HALF * HALF), [4 * HALF * HALF], 'f4'); for (let y = 0; y < 2 * HALF; y++) for (let x = 0; x < 2 * HALF; x++) { const v = Math.abs(Math.sin((x - HALF) * 12.9898 + (y - HALF) * 78.233)) * 43758.5453; kept.data[2 * HALF * y + x] = v - floor(v); } } return kept; };

/** Everything on the card that belongs to one size and one set of characters. */
class Brush {
  constructor(card, piece) {
    const { type, W, H } = piece, [w, h] = type.sub, t = (...a) => { const x = card.texture(...a); this.made.push(x); return x; }; this.made = []; this.card = card; this.press = press ||= new Press(card);
    this.G = { a: t(w, h, 'full'), b: t(w, h, 'half'), c: t(w, h, 'byte'), z: t(w, h, 'depth') }; this.dark = t(SHADE, SHADE, 'depth'); this.crowd = [t(2048, CROWD, 'full'), t(2048, CROWD, 'half')]; this.lit = t(w, h, 'full'); this.f1 = t(w, h, 'full'); this.r3 = t(w, h, 'full'); this.r10 = t(w, h, 'full'); this.room = t(w, h, 'full'); this.tone = t(w, h, 'half'); this.marks = t(w, h, 'byte'); this.w1 = t(w, h, 'half'); this.w2 = t(w, h, 'half');
    this.ink = t(W, H, 'half'); const w8 = floor(W / 8), h8 = floor(H / 8); this.s1 = t(w8, h8, 'half'); this.s2 = t(w8, h8, 'half'); this.out = t(W, H, 'byte'); this.words = t(W, H, 'gray', new Uint8Array(W * H)); this.said = ''; this.nothing = t(1, 1, 'byte', new Uint8Array(4));
    if (W % 4 === 0) this.packed = t(W / 4, H * 3 / 2, 'byte');
    // the characters: one row per character with its picture at half size, and all pictures side by side
    const { cw, ch } = type, sets = this.sets = [...new Set(Object.values(type.sets))], n = cw * ch / 4, all = sets.reduce((k, s) => k + s.chars.length, 0), across = this.across = min(floor(4096 / cw), all * LEVELS), tall = Math.ceil(all * LEVELS / across) * ch, atlas = new Uint8Array(across * cw * tall), flat = new Float32Array(n * all), facts = new Float32Array(2 * all), luck = new Float32Array(997 * all); let base = 0; this.table = []; this.peaks = [];
    for (const s of sets) {
      const C = s.chars.length; this.table.push(base, C, 0, 0); this.peaks.push(s.peak ?? 1);
      s.masks.forEach((list, level) => list.forEach((a, c) => { const k = (base + c) * LEVELS + level, x0 = k % across * cw, y0 = floor(k / across) * ch; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) atlas[(y0 + y) * across * cw + x0 + x] = Math.round(a[y * cw + x] * 255); }));
      if (!s.text) { flat.set(s.bent, base * n); const d = dice(C); for (let c = 0; c < C; c++) { facts[2 * (base + c)] = s.mean[c]; facts[2 * (base + c) + 1] = s.norm[c]; for (let r = 0; r < 997; r++) luck[r * all + base + c] = d[r * C + c]; } } base += C;
    }
    this.atlas = t(across * cw, tall, 'gray', atlas); this.flat = t(n, all, 'one', flat); this.facts = t(all, 1, 'two', facts); this.luck = t(all, 997, 'one', luck);
    const rows = this.rows = Math.ceil(type.rows * type.cols / 256) + 1; this.spots = t(256, rows, 'full'); this.more = t(256, rows, 'full'); this.tiles = t(256, rows, 'full'); this.inks = t(256, rows, 'half'); this.a = new Float32Array(1024 * rows); this.b = new Float32Array(1024 * rows);
    this.texts = { point: [FRAG.point, POINT], lamp: [FRAG.lamp, LAMP], tile: [FRAG.tile, TILE], blur: [PASS.blur], yuv: [PASS.yuv], pick: [`#define SETS ${sets.length}\n#define PW ${cw / 2}\n#define PH ${ch / 2}\n` + FRAG.pick], ...Object.fromEntries(['light', 'tone', 'thick', 'small', 'paper', 'show'].map(k => [k, [FRAG[k]]])) }; this.P = {};
    if (piece.behind) { const { pitch } = piece.behind, n = this.slots = Math.ceil(H / pitch) + 2; if (n * pitch > card.widest) throw new Error('graphics card: the running text is too tall'); this.text = t(W, n * pitch, 'gray'); this.holds = new Array(n).fill(null); this.masks = t(w, h, 'gray', new Uint8Array(w * h)); this.masked = ''; }
    this.bytes = new Uint8Array(4 * w * h); this.view = { cover: new Float32Array(w * h), mat: new Int16Array(w * h), line: new Float32Array(w * h) };
  }
  /** Are all shaders there? soon: ask again later instead of waiting */
  ready(soon) { let all = true; for (const k in this.texts) { const [f, v] = this.texts[k], p = this.P[k] ||= this.card.program(f, v, soon); if (p) p.stays = true; else all = false; } return all; }
  blur(from, by, to, r) { const { card, P } = this; card.run(P.blur, by, { t: from, way: [1, 0], r: 2 * r }); card.run(P.blur, to, { t: by, way: [0, 1], r: 2 * r }); return to; }
  free() { this.card.free(...this.made, this.palette); }
}
let press = null, brush = null, owner = null, grain = null;

/** Can this piece be drawn on the card? */
export function ready() { const card = open(); return !!card && card.fine && card.vectors >= 224; }
function brushFor(piece) {
  const card = open(); if (brush && (brush.card !== card || owner !== piece)) { if (brush.card === card) brush.free(); else { press = null; grain = null; } brush = null; }
  if (!brush) { brush = new Brush(card, piece); owner = piece; } return brush;
}

/** Draws the piece at time t, or gives null when soon is set and a shader is still being translated. The picture is on the card afterwards: show(), pixels() or video() fetch it. only: nothing but to ask for the shaders. -> what frame() keeps in stats */
export function paint(piece, t, stats, soon = false, only = false) {
  t = piece.moment(t); const b = brushFor(piece); b.card.late = []; const here = b.ready(soon), { card, P, G, press } = b, { gl } = card, { W, H, type } = piece, { w, h } = piece.view(t), look = piece.look, f = look.finish, palette = { ...look.materials }, scene = piece.view(t, Quick); scene.patch = [type.cw / 2 / w * 10, type.ch / 2 / w * 10];
  press.turn(); press.soon = soon; press.halted = false; press.missing = here ? 0 : 1; trace.forced = 0; const before = record(null); scene.brush = b; if (here) scene.begin(b, look.light); trace.press = press; record(recorder); try { for (const a of piece.actors) piece._show(scene, a, t, palette); scene.flush(); } catch (e) { if (e !== LATER) throw e; } finally { record(before); trace.press = null; press.done(); }
  if (press.missing || only) return null;
  const amount = piece._presence(t), late = piece.ending.mode, last = [piece.seconds - piece.ending.seconds, piece.seconds - .1], undo = late === 'undevelop' ? span(t, ...last) : 0, { light } = look, drawn = type.edge === 'drawn';
  card.run(P.light, b.lit, { a: G.a, b: G.b, c: G.c, dark: b.dark, key: scene.key, fill: scene.fill, view: scene.view.data, A: scene.lamp.A, B: scene.lamp.B, C: scene.lamp.C, s: scene.lamp.s, soft: light.softness ?? .1, shadow: light.shadow, ambient: light.ambient, diffuse: light.diffuse, through: light.through, near: scene.distance + 8, zoom: scene.zoom });
  b.blur(b.lit, b.f1, b.r3, 3); b.blur(b.lit, b.f1, b.r10, 10);
  // colours: one row per material, their number first
  const names = piece.names, deep = max(...names.map(n => (palette[n] ?? palette.default).length)) + 1, table = new Float32Array(4 * deep * names.length); names.forEach((n, i) => { const c = palette[n] ?? palette.default; table[4 * deep * i] = c.length; c.forEach((v, k) => table.set(rgb(v), 4 * (deep * i + k + 1))); });
  if (!b.palette || b.palette.w !== deep || b.palette.h !== names.length) { card.free(b.palette); b.palette = card.texture(deep, names.length, 'full', table); } else card.fill(b.palette, table);
  card.run(P.tone, [b.tone, b.marks], { a: G.a, c: G.c, lit: b.lit, r3: b.r3, r10: b.r10, inks: b.palette, occlusion: light.occlusion, zoom: scene.zoom, lo: f.levels[0], hi: f.levels[1], floor_: f.floor, strong: f.line, paper: look.mode === 'ink', type: !drawn, bright: look.mode === 'light' });
  // where characters stand is decided line by line, one after another: work for the processor, a few milliseconds
  const n = scene.any ? set(piece, b, amount) : 0; if (stats) { Object.assign(stats, b.view, { characters: n, forced: trace.forced }); }
  card.aim(b.ink); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (n) { card.use(P.tile, { spots: b.spots, tiles: b.tiles, inks: b.inks, atlas: b.atlas, cell: [type.cw, type.ch], size: [W, H], across: b.across }); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n); }
  const washed = f.wash > 0 && drawn ? f.wash * amount : 0; if (washed) { card.run(P.thick, b.w1, { t: b.tone }); b.blur(b.w1, b.w2, b.w1, 1); }
  if (f.halation > 0) { card.run(P.small, b.s1, { t: b.ink }); b.blur(b.s1, b.s2, b.s1, 3); }
  words(piece, b, t, amount); const run = piece.behind ? behind(piece, b, t, 1 - undo) : null;
  if (f.grain > 0 && (!grain || grain.w !== W + 89 || grain.h !== H + 97)) { card.free(grain); grain = card.texture(W + 89, H + 97, 'thin', piece.grain); }
  const ms = Math.trunc(t * 1000), N = b.nothing;
  card.run(P.paper, b.out, { ink: b.ink, wash: washed ? b.w1 : N, glow: f.halation > 0 ? b.s1 : N, words: b.words, grain: grain || N, text: run ? b.text : N, room: run ? b.room : N, masks: run ? b.masks : N, ground: rgb(look.ground), pen: rgb(look.text), size: [W, H], vignette: f.vignette, washed, halation: f.halation * 2.5, grainy: f.grain, left: late === 'fade' ? span(t, ...last) : 0, shift: [ms * 17 % 89, ms * 31 % 97], amount, running: !!run, ...run });
  return b;
}

/** Fetches what is covered, sets the lines of type and lets the card choose the characters. -> how many */
function set(piece, b, presence) {
  const { card, P } = b, { type } = piece, v = b.view, N = v.mat.length, bytes = card.read(b.marks, b.bytes); for (let i = 0, k = 0; i < N; i++, k += 4) { const on = bytes[k]; v.cover[i] = on ? 1 : 0; v.mat[i] = on ? bytes[k + 1] : -1; v.line[i] = bytes[k + 2] / 255; }
  const spots = type.place(v), whole = type.edge === 'type', { a, b: m, sets } = b, wide = type.cols + 2, clamp = (x, z) => x < 0 ? 0 : x > z ? z : x, own = piece.names.map(n => sets.indexOf(type.sets[n] || type.sets.default));
  spots.forEach(([row, x, run, place, kind], i) => {
    const k = own[kind], s = sets[k], o = 4 * i; a[o] = row; a[o + 1] = x; a[o + 2] = -1; a[o + 3] = type.noise[row * wide + clamp(place, type.cols)]; m[o] = k; m[o + 1] = (row * 131 + place * 17) % 997; m[o + 2] = type.veil[row * wide + clamp(floor(x / type.cw), type.cols)]; m[o + 3] = 1;
    if (s.text) a[o + 2] = s.order[((whole ? s.words[(row * 7 + run * 4) % s.words.length] : row * 97) + place) % s.order.length];
  });
  const n = spots.length, rows = Math.ceil(n / 256); if (!n) return 0; m.fill(0, 4 * n, 1024 * rows); card.fill(b.spots, a, 0, rows); card.fill(b.more, m, 0, rows);
  card.run(P.pick, [b.tiles, b.inks], { spots: b.spots, more: b.more, tone: b.tone, marks: b.marks, flat_: b.flat, facts: b.facts, luck: b.luck, sets: b.table, peaks: b.peaks, structure: type.structure, mixed: .01 + .9 * type.mix * type.mix, presence, whole }); return n;
}

/** Captions are drawn by the processor and only when they change. */
function words(piece, b, t, amount) {
  const { W, H } = piece, now = piece.captions.map(c => piece._said(c, t, amount)), key = JSON.stringify(now); if (key === b.said) return; b.said = key; const all = new Uint8Array(W * H);
  piece.captions.forEach((c, i) => { if (!now[i]) return; const { a, from, to, k } = piece._letters(c, now[i]); for (let p = from; p < to; p++) if (a[p]) all[p] = Math.round(255 * (1 - (1 - all[p] / 255) * (1 - a[p] * k))); }); b.card.fill(b.words, all);
}

/** The text that runs behind: lines are drawn once and stay on the card while they are on the picture. */
function behind(piece, b, t, left) {
  const s = piece.behind, { o, pitch } = s, here = span(t, ...o.enter) * left; if (here <= 0 || o.cover <= 0) return null; const { card } = b, top = s.top(t), n = s.lines.length, first = floor(top / pitch), mod = (x, m) => ((x % m) + m) % m;
  for (let i = first; i <= floor((top + piece.H - 1) / pitch); i++) { const k = mod(i, b.slots), line = mod(i, n); if (b.holds[k] !== line) { card.fill(b.text, Uint8Array.from(s.row(line)), k * pitch, pitch); b.holds[k] = line; } }
  const seen = s.captions.map(([, e]) => span(t, ...e)), key = seen.join(); if (key !== b.masked) { b.masked = key; const m = new Uint8Array(b.masks.w * b.masks.h); s.captions.forEach(([a, , w], q) => { if (seen[q]) for (let y = 0; y < b.masks.h; y++) for (let x = 0; x < b.masks.w; x++) { const v = 255 * a[y * w + x] * seen[q]; if (v > m[y * b.masks.w + x]) m[y * b.masks.w + x] = v; } }); card.fill(b.masks, m); }
  b.blur(b.lit, b.f1, b.room, 3); return { ran: s.ink, scroll: here, cover: o.cover, fade: o.fade, opacity: o.opacity, side: ['bottom', 'top', 'right', 'left'].indexOf(o.side), top, pitch, slots: b.slots };
}

/** The picture as RGBA bytes */
export function pixels(b) { const { W, H } = owner, a = new Uint8ClampedArray(W * H * 4); b.card.read(b.out, new Uint8Array(a.buffer)); return a; }
/** ... the way a video wants it (I420), or null when the width does not allow it */
export function video(b) { if (!b.packed) return null; const { W, H } = owner; b.card.run(b.P.yuv, b.packed, { t: b.out, size: [W, H] }); return b.card.read(b.packed, new Uint8Array(W * H * 3 / 2)); }
/** ... or as a compressed picture */
export function picture(b, how) { const { W, H } = owner, c = b.card.gl.canvas; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } b.card.run(b.P.show, null, { t: b.out }); return c.convertToBlob(how); }

/** When everything in a piece has arrived */
const complete = p => { const all = p.actors.map(a => a.arrival?.[1] ?? 0), end = p.seconds - (p.ending.mode === 'none' ? 0 : p.ending.seconds) - .2; return max(0, min(end, max(...all, p.opening.mode === 'develop' ? p.opening.span[1] : 0) + .3)); };
/** Does the card draw what the processor draws? Asked once, at a moment when everything has arrived: a first picture is often still empty, and two empty ones
    always agree. Only what the thing itself covers counts, otherwise the paper around it would hide a mistake. seen: what the processor has drawn of it. -> true, false, or null when there is too little to see */
export function agrees(p, seen = null) {
  if (!seen) { const t = complete(p), a = {}; seen = { t, rgba: p.frame(t, a), cover: a.cover }; }
  const { t, rgba: right, cover } = seen, b = {}, mine = pixels(paint(p, t, b)), { w } = p.view(t); let n = 0, only = 0, far = 0;
  for (let i = 0; i < cover.length; i++) {
    const x = 2 * (i % w), y = 2 * ((i / w) | 0), on = cover[i] > 0, too = b.cover[i] > 0; if (x >= p.W || y >= p.H) continue;      // the last characters of a row or a column may reach over the edge of the picture
    if (on !== too) only++; if (!on) continue; n++; const k = 4 * (y * p.W + x); far += (Math.abs(right[k] - mine[k]) + Math.abs(right[k + 1] - mine[k + 1]) + Math.abs(right[k + 2] - mine[k + 2])) / 3; }
  if (n < cover.length * .01) return only < cover.length * .01 ? null : false; far /= n; const good = far < 8 && only < n * .05; if (!good) console.warn(`the card is ${far.toFixed(1)} off, ${only} of ${n} places differ, at ${t.toFixed(1)} s`); return good;
}
const rest = ms => new Promise(r => setTimeout(r, ms));
let sure = false, seen = null, took = 0, plan = { left: [] };
/** Another thread has compared the two on this card */
export const trust = () => { sure = true; seen = null; };
/** Asks for the shaders of one later moment of a piece, so that they are there when it comes. A moment that hangs on numbers from the card takes its turn again when it can go on */
function ahead(piece) {
  if (plan.piece !== piece) plan = { piece, left: Array.from({ length: 8 }, (_, i) => [(i + .5) / 8 * piece.seconds, []]) };
  const { card } = brush; if (!plan.left.length || !card.beside) return; const [t, late] = plan.left.shift();
  if (card.busy(late)) plan.left.push([t, late]); else if (!piece.unpaired(piece.moment(t))) { paint(piece, t, null, true, true); if (press.halted) plan.left.push([t, card.late]); }
}
/** One drawing, by the card or by the processor, whichever can. As long as a shader is being translated the processor goes on alone.
    want: 'rgba', 'yuv' or 'blob'. film: rather wait for the card than mix the two. check: gives a small copy of the piece to compare the two with. row: one of many drawings of a piece, one after the other.
    Then the card is asked early for what the later ones need, and it gets as much time for it as the processor would take for the drawing: with water or a full vase that one would only hold things up */
export async function drawing(piece, t, want, { film = false, row = false, how, slow = false, check = () => piece } = {}) {
  const mine = !slow && ready();
  if (mine) {
    try {
      let there = paint(piece, t, null, !film);
      if (row) for (let end = performance.now() + took, { late } = brush.card; !there && performance.now() < end;) if (brush.card.busy(late)) { ahead(piece); await rest(2); } else { there = paint(piece, t, null, true); ({ late } = brush.card); }
      if (there) {
        if (!sure && !seen) await rest(0);                              // perhaps trust() is waiting at the door
        if (!sure) { const good = (seen && agrees(seen.piece, seen)) ?? agrees(check()); if (good === false) throw new Error('it draws something else'); sure = !!good; if (sure) seen = null; paint(piece, t); }
        const b = brush, r = want === 'blob' ? { blob: picture(b, how) } : want === 'yuv' && b.packed ? { yuv: video(b) } : { rgba: pixels(b) }; if (row) ahead(piece); if (r.blob) r.blob = await r.blob; if (b.card.lost) throw new Error('it was taken away'); return { ...r, card: true, sure };
      }
    } catch (e) { close(e.message); brush = press = grain = seen = null; }
  }
  const a = {}, from = performance.now(), rgba = piece.frame(t, a); took = performance.now() - from;
  if (mine && !sure && t >= complete(piece)) seen = { piece, t, rgba: rgba.slice(), cover: a.cover.slice() };      // to compare the card with, once it is ready
  if (want !== 'blob') return { rgba };
  const c = new OffscreenCanvas(piece.W, piece.H); c.getContext('2d').putImageData(new ImageData(rgba, piece.W, piece.H), 0, 0); return { blob: await c.convertToBlob(how) };
}
