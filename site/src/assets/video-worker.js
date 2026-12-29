// Sets pictures in type on its own thread. With a graphics card one thread does a whole film. Without one the page starts a thread for every core, and
// each of them sets its own pictures without knowing of the others. The page hands over the pictures, nothing leaves the device.
import { addFont, fileOf } from './engine/font.js';
import { Ascii, measure } from './ascii.js';
import { Gpu, ready } from './ascii-gpu.js';
import { record } from './mp4.js';

const font = (async r => { const f = await fetch(new URL(`../fonts/${fileOf(r)}.ttf`, import.meta.url)); if (!f.ok) throw new Error('The letters could not be loaded. Reload the page to try again.'); addFont(fileOf(r), await f.arrayBuffer()); })('mono-bold');
let film = null, kept = {};
const plain = e => String(e?.message || e), card = !/slow/.test(self.name) && ready();
postMessage({ card });
/** The converter for these settings; the last two stay, because the next picture mostly wants the same. */
function setter(look, measured, use) { const k = JSON.stringify([look, measured, use]); if (kept.k !== k) { kept.set?.free?.(); const a = new Ascii(look, measured); kept = { k, set: card ? new Gpu(a) : a }; } return kept.set; }

onmessage = async ({ data: q }) => {
  if (q.kind === 'stop') { film?.stop.abort(); film = null; return; }
  if (q.kind === 'frame') { film?.id === q.id && film.waiting.get(q.k)?.(q.data); return; }
  try {
    await font;
    if (q.kind === 'measure') return postMessage({ id: q.id, measured: measure(q.frames, q.w, q.h) });
    if (q.kind === 'still') { const s = setter(q.look, q.measured), rgba = card ? s.still(q.data) : s.frame(q.data, q.last); return postMessage({ id: q.id, rgba }, [rgba.buffer]); }
    if (q.kind === 'film') {
      film?.stop.abort();
      const me = film = { id: q.id, stop: new AbortController(), waiting: new Map() }, last = Math.ceil(q.seconds * q.cadence) - 1, set = card ? new Gpu(new Ascii(q.look, q.measured)) : null;
      const ask = k => { if (k > last || me.waiting.has(k)) return; const p = new Promise((ok, no) => { me.waiting.set(k, ok); me.stop.signal.addEventListener('abort', () => no(new DOMException('stopped', 'AbortError'))); }); p.catch(() => {}); me.waiting.get(k).p = p; postMessage({ id: q.id, want: k }); };
      try {
        const blob = await record({ w: q.look.W, h: q.look.H, seconds: q.seconds, cadence: q.cadence, sound: q.sound, signal: me.stop.signal, progress: p => postMessage({ id: q.id, progress: p }),
          next: async k => { for (let i = 0; i <= q.ahead; i++) ask(k + i); const data = await me.waiting.get(k).p; me.waiting.delete(k); return set ? { yuv: set.video(data) } : { rgba: data }; } });
        postMessage({ id: q.id, blob });
      } finally { set?.free(); if (film === me) film = null; }
    }
  } catch (e) { if (e?.name !== 'AbortError') postMessage({ id: q.id, error: plain(e) }); }
};
