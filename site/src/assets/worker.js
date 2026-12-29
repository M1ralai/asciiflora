// One copy of the engine, on its own thread. The engine is written in Python; site/js/compile.py turns it into the files in ./engine/.
import { addFont, fileOf, hasFont } from './engine/font.js';
import { load, prepare, roles_, toml } from './engine/piece.js';

const base = new URL('../', import.meta.url), here = import.meta.url, coming = new Map(), sources = {};
const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${url.pathname.split('/').pop()} is missing (${r.status})`); return r; };
const once = (k, f) => { if (!coming.has(k)) coming.set(k, f().catch(e => { coming.delete(k); throw e; })); return coming.get(k); };
const type = role => { const name = fileOf(role); return hasFont(name) ? null : once(name, async () => addFont(name, await (await get(new URL(`fonts/${name}.ttf`, base))).arrayBuffer())); };

let last = '';
/** Whatever a piece needs beyond the basics: fonts, figures, cards, the text that runs behind it. */
async function ready(json) {
  if (json === last) return;
  const s = JSON.parse(json);
  await Promise.all([prepare(s), ...roles_(s).map(type), s.scroll?.show && (s.scroll.text ?? 'engine') === 'engine' && once('text', async () => { sources.engine = await (await get(new URL('./engine/engine.txt', here))).text(); })]);
  last = json;
}

const plain = e => String(e?.message || e);
postMessage({ step: 'casting type' });
type('mono').then(() => postMessage({ ready: true }), e => postMessage({ broken: plain(e) }));

onmessage = async ({ data: job }) => {
  try {
    if (job.kind === 'toml') return postMessage({ id: job.id, toml: toml(JSON.parse(job.state)) });
    await ready(job.state);
    const p = load(job.state, job.width, sources), rgba = p.frame(job.t), w = p.W, h = p.H, extra = job.handles ? { handles: p.handles(job.t) } : {};
    if (job.kind === 'small') {                                // compressed: a whole video of these fits in memory
      const c = new OffscreenCanvas(w, h);
      c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
      return postMessage({ id: job.id, blob: await c.convertToBlob({ type: 'image/webp', quality: .86 }), w, h, ...extra });
    }
    postMessage({ id: job.id, rgba, w, h, ...extra }, [rgba.buffer]);
  } catch (e) {
    postMessage({ id: job.id, error: plain(e) });
  }
};
