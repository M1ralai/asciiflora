// Drawings -> H.264 -> an MP4 file, all in the browser.
const text = s => Uint8Array.from(s, c => c.charCodeAt(0));
const u32 = (...v) => { const b = new Uint8Array(v.length * 4), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint32(i * 4, x)); return b; };
const u16 = (...v) => { const b = new Uint8Array(v.length * 2), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return b; };
function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const box = (name, ...parts) => { const body = join(parts); return join([u32(body.length + 8), text(name), body]); };
const full = (name, flags, ...parts) => box(name, u32(flags), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** sound: { chunks, about (the decoder's settings), rate, lead (samples the encoder puts in front) } or nothing */
function mux(chunks, avcC, w, h, fps, ranged, sound) {
  const n = chunks.length, scale = fps * 1000, length = n * 1000;
  const keys = chunks.flatMap((c, i) => c.key ? [i + 1] : []);
  const entry = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
    box('avcC', avcC), box('colr', text('nclx'), u16(1, 1, 1), new Uint8Array([ranged ? 128 : 0])));
  // picture and sound take turns, a second each, so that players need not jump about in the file
  const turns = [], pile = (list, size) => { for (let i = 0; i < list.length; i += size) (turns[i / size] ||= []).push([list, list.slice(i, i + size)]); };
  pile(chunks, sound ? fps : n || 1); if (sound) pile(sound.chunks, Math.round(sound.rate / 1024));
  const order = turns.flat(), at = new Map([[chunks, []], [sound?.chunks, []]]), runs = new Map([[chunks, []], [sound?.chunks, []]]); let size = 0;
  for (const [list, part] of order) { at.get(list).push(size); runs.get(list).push(part.length); for (const c of part) size += c.data.length; }
  const table = (list, offset) => [full('stsc', 0, u32(runs.get(list).length, ...runs.get(list).flatMap((k, i) => [i + 1, k, 1]))), full('stsz', 0, u32(0, list.length, ...list.map(c => c.data.length))), full('stco', 0, u32(at.get(list).length, ...at.get(list).map(x => x + offset)))];
  const dinf = box('dinf', full('dref', 0, u32(1), full('url ', 1))), tell = (tag, ...parts) => { const b = join(parts); return join([new Uint8Array([tag, b.length]), b]); };
  const heard = offset => box('trak', full('tkhd', 3, u32(0, 0, 2, 0, length, 0, 0), u16(0, 0, 0x100, 0), MATRIX, u32(0, 0)),
    box('edts', full('elst', 0, u32(1, length, sound.lead, 0x10000))),
    box('mdia', full('mdhd', 0, u32(0, 0, sound.rate, sound.chunks.length * 1024), u16(0x55c4, 0)), full('hdlr', 0, u32(0), text('soun'), new Uint8Array(12), text('sound\0')),
      box('minf', full('smhd', 0, u16(0, 0)), dinf, box('stbl', full('stsd', 0, u32(1), box('mp4a', new Uint8Array(6), u16(1), new Uint8Array(8), u16(2, 16, 0, 0), u32(sound.rate * 65536),
        full('esds', 0, tell(3, u16(2), new Uint8Array(1), tell(4, new Uint8Array([0x40, 0x15, 0, 0, 0]), u32(192000, 160000), tell(5, sound.about)), tell(6, new Uint8Array([2])))))),
        full('stts', 0, u32(1, sound.chunks.length, 1024)), ...table(sound.chunks, offset)))));
  const moov = offset => box('moov',
    full('mvhd', 0, u32(0, 0, scale, length, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, new Uint8Array(24), u32(3)),
    box('trak', full('tkhd', 3, u32(0, 0, 1, 0, length, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(w * 65536, h * 65536)),
      box('mdia', full('mdhd', 0, u32(0, 0, scale, length), u16(0x55c4, 0)), full('hdlr', 0, u32(0), text('vide'), new Uint8Array(12), text('video\0')),
        box('minf', full('vmhd', 1, new Uint8Array(8)), dinf,
          box('stbl', full('stsd', 0, u32(1), entry), full('stts', 0, u32(1, n, 1000)), full('stss', 0, u32(keys.length, ...keys)), ...table(chunks, offset))))), ...sound ? [heard(offset)] : []);
  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41')), head = moov(ftyp.length + moov(0).length + 8);
  return new Blob([ftyp, head, u32(size + 8), text('mdat'), ...order.flatMap(([, part]) => part.map(c => c.data))], { type: 'video/mp4' });
}

const AAC = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 };
export const canSound = async () => { try { return typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported(AAC)).supported; } catch { return false; } };
/** Two channels of samples at 48000 a second -> AAC */
async function speak(channels) {
  const chunks = [], n = channels[0].length, about = new Uint8Array([0x11, 0x90]); let failed;        // AAC LC, 48000, two channels. Browsers describe it in different ways, so it is said here
  const enc = new AudioEncoder({ output(c) { const data = new Uint8Array(c.byteLength); c.copyTo(data); chunks.push({ data }); }, error(e) { failed = e; } });
  enc.configure(AAC);
  for (let i = 0; i < n; i += 4800) { const k = Math.min(4800, n - i), d = new Float32Array(2 * k); d.set(channels[0].subarray(i, i + k)); d.set(channels[1].subarray(i, i + k), k); const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data: d }); enc.encode(a); a.close(); }
  await Promise.race([enc.flush(), late(15000)]); if (enc.state !== 'closed') enc.close(); if (failed) throw failed;
  return { chunks, about, rate: 48000, lead: Math.max(0, chunks.length * 1024 - n) > 1024 ? LEAD : 0 };
}
const LEAD = 2112;

const late = ms => new Promise(ok => setTimeout(ok, ms, 'late')), found = new Map();
/** Does it really write? Safari says yes to `quality` and then never delivers a picture, unless the film ends after a few.
    So it is tried out first: pictures have to come while more are going in. */
async function writes(config) {
  const { width: w, height: h } = config, gray = new Uint8Array(w * h * 3 / 2).fill(128); let n = 0, enc;
  try {
    enc = new VideoEncoder({ output() { n++; }, error() {} }); enc.configure(config);
    for (let i = 0; i < 60 && !n; i++) { if (i < 14) { const f = new VideoFrame(gray, { format: 'I420', codedWidth: w, codedHeight: h, timestamp: i * 33333, duration: 33333 }); enc.encode(f, { keyFrame: !i }); f.close(); } await late(20); }
    return n > 0;
  } catch { return false; } finally { if (enc && enc.state !== 'closed') enc.close(); }
}
export async function canEncode(w, h) {
  if (typeof VideoEncoder === 'undefined') return null;
  const k = `${w}x${h}`; if (!found.has(k)) found.set(k, (async () => {
    for (const latencyMode of ['quality', 'realtime']) for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
      const config = { codec, width: w, height: h, framerate: 30, bitrate: 9e6, latencyMode, avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) { if (await writes(config)) return config; break; } } catch { /* next one */ }
    }
    return null;
  })());
  return found.get(k);
}

/** next(k) -> {rgba, w, h} or {yuv} for drawing k. Every drawing stays for 30 / cadence frames. */
export async function record({ w, h, seconds, cadence, next, progress, signal, sound }) {
  const config = await canEncode(w, h);
  if (!config) throw new Error('This browser cannot write video. A recent Chrome, Edge or Safari can.');
  const chunks = [], fps = 30, total = Math.round(seconds * fps);
  let avcC, failed, ranged = false;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      if (meta?.decoderConfig?.colorSpace) ranged = !!meta.decoderConfig.colorSpace.fullRange;
      if (meta?.decoderConfig?.description) { const d = meta.decoderConfig.description; avcC = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d); }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ data, key: chunk.type === 'key', at: chunk.timestamp });
    },
    error(e) { failed = e; },
  });
  encoder.configure(config);
  try {
    let have = -1, picture;
    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new DOMException('stopped', 'AbortError');
      const k = Math.floor(i / fps * cadence + 1e-6);
      if (k !== have) { picture = await next(k); have = k; }
      const frame = new VideoFrame(picture.yuv || yuv(picture.rgba, w, h), { format: 'I420', colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }, codedWidth: w, codedHeight: h, timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % 60 === 0 });
      frame.close();
      for (let had = chunks.length, since = performance.now(); encoder.encodeQueueSize > 6 && !failed;) { await new Promise(r => setTimeout(r, 5)); if (chunks.length !== had) { had = chunks.length; since = performance.now(); } else if (performance.now() - since > 20000) throw new Error('This browser stopped writing the video. Reload the page and try again, or use Chrome.'); }
      if (failed) throw failed;
      progress?.((i + 1) / total);
    }
    if (await Promise.race([encoder.flush(), late(30000)]) === 'late') throw new Error('This browser did not finish the video. Reload the page and try again, or use Chrome.');
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (failed) throw failed;
  if (chunks.some((c, i) => i && c.at <= chunks[i - 1].at)) throw new Error('The browser delivered the video out of order.');
  return mux(chunks, avcC, w, h, fps, ranged, sound && await speak(sound));
}

/** RGBA to BT.709 video range. Done here because browsers disagree on the range they pick, and players on how they read it. */
function yuv(rgba, w, h) {
  const n = w * h, out = new Uint8Array(n * 3 / 2), half = w >> 1;
  for (let i = 0, p = 0; i < n; i++, p += 4) out[i] = 16.5 + .18259 * rgba[p] + .61423 * rgba[p + 1] + .06201 * rgba[p + 2];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const a = (y * w + x) * 4, b = a + w * 4, k = n + (y >> 1) * half + (x >> 1);
    const r = rgba[a] + rgba[a + 4] + rgba[b] + rgba[b + 4], g = rgba[a + 1] + rgba[a + 5] + rgba[b + 1] + rgba[b + 5], u = rgba[a + 2] + rgba[a + 6] + rgba[b + 2] + rgba[b + 6];
    out[k] = 128.5 + (-.10064 * r - .33857 * g + .43922 * u) / 4;
    out[k + n / 4] = 128.5 + (.43922 * r - .39894 * g - .04027 * u) / 4;
  }
  return out;
}
