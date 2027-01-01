// One copy of the engine, on its own thread. The engine is written in Python; site/js/compile.py turns it into the files in ./engine/.
import { fetchFont } from './engine/font.js';
import { load, prepare, roles_, toml } from './engine/piece.js';
import { drawing, ready as card, trust } from './engine/raster.js';

const base = new URL('../', import.meta.url), here = import.meta.url, coming = new Map(), sources = {}, slow = /slow/.test(self.name);
const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${url.pathname.split('/').pop()} is missing (${r.status})`); return r; };
const once = (k, f) => { if (!coming.has(k)) coming.set(k, f().catch(e => { coming.delete(k); throw e; })); return coming.get(k); };

let last = '';
/** Whatever a piece needs beyond the basics: fonts, figures, cards, the text that runs behind it. */
async function ready(json) {
  if (json === last) return;
  const s = JSON.parse(json);
  await Promise.all([prepare(s), ...roles_(s).map(r => fetchFont(r, base, json)), s.scroll?.show && (s.scroll.text ?? 'engine') === 'engine' && once('text', async () => { sources.engine = await (await get(new URL('./engine/engine.txt', here))).text(); })]);
  last = json;
}

const SMALL = { type: 'image/jpeg', quality: .92 };                      // as close to the drawing as WebP at .86 and packed ten times faster. Safari has no WebP here and would make PNGs three times as heavy
const plain = e => String(e?.message || e);
postMessage({ step: 'casting type', card: !slow && card() });
fetchFont('mono', base).then(() => postMessage({ ready: true }), e => postMessage({ broken: plain(e) }));

onmessage = async ({ data: job }) => {
  try {
    if (job.kind === 'sure') return trust();
    if (job.kind === 'toml') return postMessage({ id: job.id, toml: toml(JSON.parse(job.state)) });
    await ready(job.state);
    const p = load(job.state, job.width, sources), extra = job.handles ? { handles: p.handles(job.t) } : {}, small = job.kind === 'small';      // small ones are compressed: a whole video of them fits in memory
    const r = await drawing(p, job.t, small ? 'blob' : job.film ? 'yuv' : 'rgba', { film: job.film, row: small, how: SMALL, slow, check: () => load(job.state, 540, sources) }), bytes = r.rgba || r.yuv;
    postMessage({ id: job.id, ...r, w: p.W, h: p.H, ...extra }, bytes ? [bytes.buffer] : []);
  } catch (e) {
    postMessage({ id: job.id, error: plain(e) });
  }
};
