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

function mux(chunks, avcC, w, h, fps, ranged) {
  const n = chunks.length, scale = fps * 1000, length = n * 1000;
  const keys = chunks.flatMap((c, i) => c.key ? [i + 1] : []);
  const entry = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
    box('avcC', avcC), box('colr', text('nclx'), u16(1, 1, 1), new Uint8Array([ranged ? 128 : 0])));
  const moov = offset => box('moov',
    full('mvhd', 0, u32(0, 0, scale, length, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, new Uint8Array(24), u32(2)),
    box('trak', full('tkhd', 3, u32(0, 0, 1, 0, length, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(w * 65536, h * 65536)),
      box('mdia', full('mdhd', 0, u32(0, 0, scale, length), u16(0x55c4, 0)), full('hdlr', 0, u32(0), text('vide'), new Uint8Array(12), text('video\0')),
        box('minf', full('vmhd', 1, new Uint8Array(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl', full('stsd', 0, u32(1), entry), full('stts', 0, u32(1, n, 1000)), full('stss', 0, u32(keys.length, ...keys)),
            full('stsc', 0, u32(1, 1, n, 1)), full('stsz', 0, u32(0, n, ...chunks.map(c => c.data.length))), full('stco', 0, u32(1, offset)))))));
  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41')), size = chunks.reduce((s, c) => s + c.data.length, 0);
  const head = moov(ftyp.length + moov(0).length + 8);
  return new Blob([ftyp, head, u32(size + 8), text('mdat'), ...chunks.map(c => c.data)], { type: 'video/mp4' });
}

export async function canEncode(w, h) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const config = { codec, width: w, height: h, framerate: 30, bitrate: 9e6, latencyMode: 'quality', avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return config; } catch { /* next one */ }
  }
  return null;
}

/** next(k) -> {rgba, w, h} for drawing k. Every drawing stays for 30 / cadence frames. */
export async function record({ w, h, seconds, cadence, next, progress, signal }) {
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
      const frame = new VideoFrame(yuv(picture.rgba, w, h), { format: 'I420', colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }, codedWidth: w, codedHeight: h, timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % 60 === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6 && !failed) await new Promise(r => setTimeout(r, 5));
      if (failed) throw failed;
      progress?.((i + 1) / total);
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (failed) throw failed;
  if (chunks.some((c, i) => i && c.at <= chunks[i - 1].at)) throw new Error('The browser delivered the video out of order.');
  return mux(chunks, avcC, w, h, fps, ranged);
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
