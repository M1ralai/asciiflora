// One copy of the engine, on its own thread. The engine is written in Python; site/js/compile.py turns it into the files in ./engine/.
import { addFont, fileOf, hasFont } from './engine/font.js';
import { load, prepare, roles_, toml } from './engine/piece.js';
import { drawing, ready as card } from './engine/raster.js';

const base = new URL('../', import.meta.url), here = import.meta.url, coming = new Map(), sources = {}, slow = /slow/.test(self.name);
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
postMessage({ step: 'casting type', card: !slow && card() });
type('mono').then(() => postMessage({ ready: true }), e => postMessage({ broken: plain(e) }));

onmessage = async ({ data: job }) => {
  try {
    if (job.kind === 'toml') return postMessage({ id: job.id, toml: toml(JSON.parse(job.state)) });
    await ready(job.state);
    const p = load(job.state, job.width, sources), extra = job.handles ? { handles: p.handles(job.t) } : {}, small = job.kind === 'small';      // small ones are compressed: a whole video of them fits in memory
    const r = await drawing(p, job.t, small ? 'blob' : job.film ? 'yuv' : 'rgba', { film: job.film, how: { type: 'image/webp', quality: .86 }, slow, check: () => load(job.state, 540, sources) }), bytes = r.rgba || r.yuv;
    postMessage({ id: job.id, ...r, w: p.W, h: p.H, ...extra }, bytes ? [bytes.buffer] : []);
  } catch (e) {
    postMessage({ id: job.id, error: plain(e) });
  }
};
