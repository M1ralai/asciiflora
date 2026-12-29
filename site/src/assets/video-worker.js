// Sets pictures in type on its own thread, one at a time for the preview, or a whole film. The page hands over the pictures, nothing leaves the device.
import { addFont, fileOf } from './engine/font.js';
import { Ascii, measure } from './ascii.js';
import { record } from './mp4.js';

const font = Promise.all(['mono-bold'].map(async r => { const f = await fetch(new URL(`../fonts/${fileOf(r)}.ttf`, import.meta.url)); if (!f.ok) throw new Error('The letters could not be loaded. Reload the page to try again.'); addFont(fileOf(r), await f.arrayBuffer()); }));
let film = null;
const plain = e => String(e?.message || e);

onmessage = async ({ data: q }) => {
  if (q.kind === 'stop') { film?.stop.abort(); film = null; return; }
  if (q.kind === 'frame') { film?.id === q.id && film.waiting.get(q.k)?.(q.data); return; }
  try {
    await font;
    if (q.kind === 'measure') return postMessage({ id: q.id, measured: measure(q.frames, q.w, q.h) });
    if (q.kind === 'still') { const rgba = new Ascii(q.look, q.measured).frame(q.data); return postMessage({ id: q.id, rgba }, [rgba.buffer]); }
    if (q.kind === 'film') {
      film?.stop.abort();
      const me = film = { id: q.id, stop: new AbortController(), waiting: new Map() }, set = new Ascii(q.look, q.measured), last = Math.ceil(q.seconds * q.cadence) - 1;
      const ask = k => { if (k > last || me.waiting.has(k)) return; const p = new Promise((ok, no) => { me.waiting.set(k, ok); me.stop.signal.addEventListener('abort', () => no(new DOMException('stopped', 'AbortError'))); }); p.catch(() => {}); me.waiting.get(k).p = p; postMessage({ id: q.id, want: k }); };
      const blob = await record({ w: q.look.W, h: q.look.H, seconds: q.seconds, cadence: q.cadence, sound: q.sound, signal: me.stop.signal, progress: p => postMessage({ id: q.id, progress: p }),
        next: async k => { ask(k); ask(k + 1); const data = await me.waiting.get(k).p; me.waiting.delete(k); return { rgba: set.frame(data, true), w: q.look.W, h: q.look.H }; } });
      if (film === me) film = null;
      postMessage({ id: q.id, blob });
    }
  } catch (e) { if (e?.name !== 'AbortError') postMessage({ id: q.id, error: plain(e) }); }
};
