// The graphics card, for everything that draws: the pieces (raster.js, trace.js) and Video to ASCII (assets/ascii-gpu.js).
// It only knows textures, programs and how to run them. Without a card open() gives null, and every caller has its own way to go on with the processor.
export const FULL = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0, 1); }`;
export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define AT(t, p) texelFetch(t, clamp(p, ivec2(0), textureSize(t, 0) - 1), 0)
`;
/** Shaders that more than one drawing needs. */
export const PASS = {
  // weights fall off in a straight line: the same as a box blur of half that reach, twice
  blur: `uniform sampler2D t; uniform ivec2 way; uniform int r; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec4 s = vec4(0); float n = 0.; for (int i = -r; i <= r; i++) { float k = float(r + 1 - abs(i)); s += AT(t, p + way * i) * k; n += k; } o = s / n; }`,
  // the picture as a video wants it (BT.709, video range), four bytes in one pixel, so that little has to be fetched back
  yuv: `uniform sampler2D t; uniform ivec2 size; out vec4 o; vec3 at(int x, int y) { return texelFetch(t, min(ivec2(x, y), size - 1), 0).rgb; }
float byte_(int i) { int n = size.x * size.y; if (i < n) return (16. + 255. * dot(at(i % size.x, i / size.x), vec3(.18259, .61423, .06201))) / 255.; i -= n; bool v = i >= n / 4; if (v) i -= n / 4; int w = size.x / 2, x = 2 * (i % w), y = 2 * (i / w);
  vec3 c = (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1)) / 4.; return (128. + 255. * dot(c, v ? vec3(.43922, -.39894, -.04027) : vec3(-.10064, -.33857, .43922))) / 255.; }
void main() { ivec2 p = ivec2(gl_FragCoord.xy); int i = 4 * (p.y * (size.x / 4) + p.x); o = vec4(byte_(i), byte_(i + 1), byte_(i + 2), byte_(i + 3)); }`,
};

class Card {
  constructor(gl) {
    this.gl = gl; this.programs = new Map(); this.frame = gl.createFramebuffer(); this.asked = 0; this.fine = !!gl.getExtension('EXT_color_buffer_float'); this.beside = gl.getExtension('KHR_parallel_shader_compile'); this.widest = gl.getParameter(gl.MAX_TEXTURE_SIZE); this.vectors = gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS);
    gl.bindVertexArray(gl.createVertexArray()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.disable(gl.DITHER);
    this.kinds = { byte: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 1], half: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, 1], full: [gl.RGBA32F, gl.RGBA, gl.FLOAT], one: [gl.R32F, gl.RED, gl.FLOAT], two: [gl.RG32F, gl.RG, gl.FLOAT], gray: [gl.R8, gl.RED, gl.UNSIGNED_BYTE], thin: [gl.R16F, gl.RED, gl.FLOAT], depth: [gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT] };
  }
  get lost() { return this.gl.isContextLost(); }
  texture(w, h, kind, data = null) {
    const { gl } = this, [inner, format, type, soft] = this.kinds[kind], t = gl.createTexture(), how = soft ? gl.LINEAR : gl.NEAREST;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, how], [gl.TEXTURE_MAG_FILTER, how], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return { t, w, h, kind };
  }
  /** Rows y .. y + h of a texture get new contents. */
  fill(to, data, y = 0, h = to.h, w = to.w) { const { gl } = this, [, format, type] = this.kinds[to.kind]; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, to.t); data.close ? gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, format, type, data) : gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, h, format, type, data); }
  free(...list) { for (const x of list) if (x) this.gl.deleteTexture(x.t); }
  /** A program from its text. The same text is translated once. soon: null while the translation still runs beside us, so that nobody has to wait for it. */
  program(fragment, vertex = FULL, soon = false) {
    const key = vertex + fragment, { gl } = this; let made = this.programs.get(key); if (made?.at) { made.seen = ++this.asked; return made; }
    if (!made) {
      const p = gl.createProgram(); for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, HEAD + fragment]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); }
      gl.linkProgram(p); this.programs.set(key, made = { p, seen: ++this.asked }); if (this.programs.size > 1000) for (const [k, x] of [...this.programs].sort((a, b) => a[1].seen - b[1].seen).slice(0, 300)) if (!x.stays) { gl.deleteProgram(x.p); this.programs.delete(k); }
    }
    if (soon && this.beside && !gl.getProgramParameter(made.p, this.beside.COMPLETION_STATUS_KHR)) { this.late.push(made.p); return null; }
    const { p } = made, at = {}; if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('graphics card: ' + (gl.getAttachedShaders(p) || []).map(s => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(p));
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = gl.getActiveUniform(p, i), n = u.name.replace('[0]', ''); at[n] = { type: u.type, many: u.size > 1, where: gl.getUniformLocation(p, u.name) }; }
    made.at = at; return made;
  }
  /** The programs that were missing since somebody emptied this list, and whether one of such a list is still being translated */
  late = [];
  busy(list = this.late) { return list.some(p => !this.gl.getProgramParameter(p, this.beside.COMPLETION_STATUS_KHR)); }
  /** Where the next drawing goes: a texture, several at once, or null for the canvas itself. */
  aim(to, depth = null) {
    const { gl } = this; if (!to) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); return; }
    const list = Array.isArray(to) ? to : [to]; gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame); const n = Math.max(list.length, this.had || 0);
    for (let i = 0; i < n; i++) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, list[i]?.t ?? null, 0);
    if (depth || this.deep) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth?.t ?? null, 0);
    gl.drawBuffers(list.length ? list.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); this.had = list.length; this.deep = !!depth; const s = list[0] || depth; gl.viewport(0, 0, s.w, s.h);
  }
  use({ p, at }, values) {
    const { gl } = this; gl.useProgram(p); let unit = 0;
    for (const k in values) {
      const u = at[k], v = values[k]; if (!u) continue;
      switch (u.type) {
        case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.t); gl.uniform1i(u.where, unit++); break;
        case gl.FLOAT: u.many ? gl.uniform1fv(u.where, v) : gl.uniform1f(u.where, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(u.where, +v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.where, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(u.where, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(u.where, v); break;
        case gl.INT_VEC2: gl.uniform2iv(u.where, v); break; case gl.INT_VEC4: gl.uniform4iv(u.where, v); break; case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.where, false, v); break;
        default: throw new Error(`graphics card: ${k} has a type that is not used here`);
      }
    }
  }
  /** Works out every pixel of `to`. */
  run(program, to, values) { const { gl } = this; this.aim(to); this.use(program, values); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  /** The first h rows of a texture of large numbers, four per pixel */
  numbers(from, h) { const { gl } = this, a = new Float32Array(4 * from.w * h); this.aim(from); gl.readPixels(0, 0, from.w, h, gl.RGBA, gl.FLOAT, a); return a; }
  read(from, into) { const { gl } = this; this.aim(from); gl.readPixels(0, 0, from.w, from.h, gl.RGBA, gl.UNSIGNED_BYTE, into); return into; }
}

let card;
/** The card of this thread, or null. A card that is only imitated by the processor does not count: the engine's own way is faster. */
export function open() {
  if (card && !card.lost) return card; if (card === null) return null;
  try {
    const gl = new OffscreenCanvas(16, 16).getContext('webgl2', { antialias: false, depth: false, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    card = gl && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096 ? new Card(gl) : null;
  } catch { card = null; }
  return card;
}
/** From now on without the card: something went wrong with it. */
export function close(why) { console.warn('drawing without the graphics card:', why); card = null; }
