// The converter of ascii.js on the graphics card: the same measuring of light and the same choice of characters, for all of them at once.
// Characters stand on a fixed grid here, which is calmer in a moving picture than lines that start at every outline.
const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0, 1); }`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define AT(t, p) texelFetch(t, clamp(p, ivec2(0), textureSize(t, 0) - 1), 0)
`;
const HUE = `vec2 hue(vec3 c) { float hi = max(c.r, max(c.g, c.b)), d = hi - min(c.r, min(c.g, c.b)); if (d < 1e-4) return vec2(0); float h = hi == c.r ? (c.g - c.b) / d : hi == c.g ? 2. + (c.b - c.r) / d : 4. + (c.r - c.g) / d; return vec2(mod(h * 60. + 360., 360.), d); }
`;
const PASS = {
  // how light every spot is, between the darkest and the brightest tone of the film; a little of the picture before stays
  tone: `uniform sampler2D film, last; uniform float lo, hi, gamma, own, keep; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec3 c = AT(film, p).rgb; float g = dot(c, vec3(.2126, .7152, .0722)), v = mix(g, .5 * g + .5 * max(c.r, max(c.g, c.b)), own);
  v = pow(clamp((v - lo) / (hi - lo), 0., 1.), gamma); float b = AT(last, p).r; v += keep * (b - v) * max(0., .45 - 3. * abs(b - v)); o = vec4(v, 0, 0, 1); }`,
  small: `uniform sampler2D t; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 4; vec4 s = vec4(0); for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += AT(t, p + ivec2(x, y)); o = s / 16.; }`,
  blur: `uniform sampler2D t; uniform ivec2 way; uniform int r; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec4 s = vec4(0); float n = 0.; for (int i = -r; i <= r; i++) { float k = float(r + 1 - abs(i)); s += AT(t, p + way * i) * k; n += k; } o = s / n; }`,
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
  // the picture as a video wants it (BT.709, video range), four bytes in one pixel, so that little has to be fetched back
  yuv: `uniform sampler2D t; uniform ivec2 size; out vec4 o; vec3 at(int x, int y) { return texelFetch(t, min(ivec2(x, y), size - 1), 0).rgb; }
float byte_(int i) { int n = size.x * size.y; if (i < n) return (16. + 255. * dot(at(i % size.x, i / size.x), vec3(.18259, .61423, .06201))) / 255.; i -= n; bool v = i >= n / 4; if (v) i -= n / 4; int w = size.x / 2, x = 2 * (i % w), y = 2 * (i / w);
  vec3 c = (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1)) / 4.; return (128. + 255. * dot(c, v ? vec3(.43922, -.39894, -.04027) : vec3(-.10064, -.33857, .43922))) / 255.; }
void main() { ivec2 p = ivec2(gl_FragCoord.xy); int i = 4 * (p.y * (size.x / 4) + p.x); o = vec4(byte_(i), byte_(i + 1), byte_(i + 2), byte_(i + 3)); }`,
};

let gl = null, programs = {};
/** Is there a graphics card that can do it? */
export function ready() {
  if (gl && !gl.isContextLost()) return true;
  try {
    gl = new OffscreenCanvas(16, 16).getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return !!(gl = null); programs = {};
    const make = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }, vertex = make(gl.VERTEX_SHADER, VERTEX);
    for (const k in PASS) { const p = gl.createProgram(); gl.attachShader(p, vertex); gl.attachShader(p, make(gl.FRAGMENT_SHADER, HEAD + PASS[k])); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(k + ': ' + gl.getProgramInfoLog(p)); const at = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = gl.getActiveUniform(p, i), n = u.name.replace('[0]', ''); at[n] = { type: u.type, many: u.size > 1, where: gl.getUniformLocation(p, u.name) }; } programs[k] = { p, at }; }
    gl.bindVertexArray(gl.createVertexArray()); ready.fine = !!gl.getExtension('EXT_color_buffer_float'); return true;
  } catch (e) { console.warn('no graphics card:', e.message); gl = null; return false; }
}

export class Gpu {
  /** like: the Ascii of the same settings, for its characters and measurements */
  constructor(like) {
    const { o, w, h, type } = this.like = like, set = type.sets.default, [cw, ch] = o.cell, C = set.chars.length, masks = set.masks[2], atlas = new Uint8Array(16 * cw * Math.ceil(C / 16) * ch); this.made = [];
    masks.forEach((a, k) => { for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) atlas[((k >> 4) * ch + y) * 16 * cw + (k & 15) * cw + x] = Math.round(a[y * cw + x] * 255); });
    this.atlas = this.texture(16 * cw, Math.ceil(C / 16) * ch, gl.R8, gl.RED, gl.UNSIGNED_BYTE, atlas); this.count = C; const n = cw * ch / 4;
    if (set.text) { this.letters = Math.min(set.order.length, 2000); this.order = this.texture(this.letters, 1, gl.R32F, gl.RED, gl.FLOAT, Float32Array.from(set.order.slice(0, this.letters))); this.flat = this.facts = this.order; this.peak = 1; }
    else { this.letters = 0; const f = new Float32Array(n * C); set.flat.forEach((a, k) => f.set(a, k * n)); this.flat = this.texture(n, C, gl.R32F, gl.RED, gl.FLOAT, f); this.facts = this.texture(C, 1, gl.RG32F, gl.RG, gl.FLOAT, Float32Array.from(set.mean.flatMap((v, k) => [v, set.norm[k]]))); this.order = this.facts; this.peak = set.peak; }
    const fine = ready.fine ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], t = (a, b, k = fine) => this.texture(a, b, ...k), eight = [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], W4 = Math.ceil(w / 4), H4 = Math.ceil(h / 4);
    this.film = t(w, h, eight); this.now = t(w, h); this.last = t(w, h); this.s1 = t(W4, H4); this.s2 = t(W4, H4); this.n1 = t(w, h); this.n2 = t(w, h); this.d = t(w, h); this.c1 = t(w, h); this.c2 = t(w, h); this.paint = t(w, h); this.u1 = t(w, h); this.u2 = t(w, h);
    this.hues = t(type.cols, type.rows, eight); this.picks = t(type.cols, type.rows, eight); this.out = t(o.W, o.H, eight); this.packed = t(o.W / 4, o.H * 3 / 2, eight); this.frame_ = gl.createFramebuffer(); this.first = true; this.n = n;
  }
  texture(w, h, inner, format, type, data = null) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data); const soft = inner === gl.RGBA16F || inner === gl.RGBA8 ? gl.LINEAR : gl.NEAREST; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, soft], [gl.TEXTURE_MAG_FILTER, soft], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const r = { t, w, h }; this.made.push(r); return r; }
  run(name, to, values) {
    const { p, at } = programs[name]; gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame_); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.t, 0); gl.viewport(0, 0, to.w, to.h); let unit = 0;
    for (const k in values) { const u = at[k], v = values[k]; if (!u) continue; switch (u.type) { case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.t); gl.uniform1i(u.where, unit++); break; case gl.FLOAT: gl.uniform1f(u.where, v); break; case gl.INT: case gl.BOOL: gl.uniform1i(u.where, +v); break; case gl.FLOAT_VEC2: gl.uniform2fv(u.where, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(u.where, v); break; case gl.INT_VEC2: gl.uniform2iv(u.where, v); break; } }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** source: a picture of w x h, as an ImageBitmap or as RGBA bytes */
  draw(source, film) {
    const { o, m, w, h, main, other, paper, gamma } = this.like, [cw, ch] = o.cell, part = [cw / 2, ch / 2], x = [1, 0], y = [0, 1];
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.film.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); source.close ? (gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source), source.close()) : gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(source.buffer, source.byteOffset, source.length));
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
  read(from, into) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame_); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from.t, 0); gl.readPixels(0, 0, from.w, from.h, gl.RGBA, gl.UNSIGNED_BYTE, into); return into; }
  still(source) { this.draw(source, false); const { W, H } = this.like.o, a = new Uint8ClampedArray(W * H * 4); this.read(this.out, new Uint8Array(a.buffer)); return a; }
  /** -> the picture as I420 */
  video(source) { this.draw(source, true); this.run('yuv', this.packed, { t: this.out, size: [this.like.o.W, this.like.o.H] }); return this.read(this.packed, this.kept ||= new Uint8Array(this.like.o.W * this.like.o.H * 3 / 2)); }
  free() { for (const { t } of this.made) gl.deleteTexture(t); gl.deleteFramebuffer(this.frame_); this.made = []; }
}
