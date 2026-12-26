// One copy of the engine. It runs the same Python as the command line, compiled to WebAssembly by Pyodide.
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs';

const base = new URL('../', import.meta.url);
const get = async name => { const r = await fetch(new URL(name, base)); if (!r.ok) throw new Error(`${name} is missing (${r.status})`); return r.arrayBuffer(); };
const say = step => postMessage({ step });
let bridge;

const ready = (async () => {
  say('fetching python');
  const files = Promise.all(['engine.zip', ...['DejaVuSansMono', 'DejaVuSansMono-Bold', 'InstrumentSerif-Regular', 'InstrumentSerif-Italic'].map(f => `fonts/${f}.ttf`)].map(get));
  const py = await loadPyodide();
  say('fetching numpy');
  await py.loadPackage(['numpy', 'pillow'], { messageCallback() {}, checkIntegrity: true });
  say('casting type');
  const [zip, ...fonts] = await files;
  py.unpackArchive(zip, 'zip', { extractDir: '/engine' });
  py.FS.mkdirTree('/engine/fonts');
  ['DejaVuSansMono', 'DejaVuSansMono-Bold', 'InstrumentSerif-Regular', 'InstrumentSerif-Italic'].forEach((f, i) => py.FS.writeFile(`/engine/fonts/${f}.ttf`, new Uint8Array(fonts[i])));
  py.runPython("import sys; sys.path.insert(0, '/engine')");
  bridge = py.pyimport('bridge');
  bridge.start('/engine/fonts', '/engine/plugins');
  postMessage({ ready: true });
})();
ready.catch(e => postMessage({ broken: plain(e) }));

function plain(e) {                                            // the last line of a Python traceback is the sentence for people
  const lines = String(e.message || e).trim().split('\n');
  return lines[lines.length - 1].replace(/^[\w.]*(Error|Exception): /, '');
}

function picture({ state, t, width }) {
  const r = bridge.draw(state, t, width), pixels = r.get(0), view = pixels.getBuffer('u8clamped');
  const out = { rgba: view.data.slice(), w: r.get(1), h: r.get(2) };
  view.release(); pixels.destroy(); r.destroy();
  return out;
}

onmessage = async ({ data: job }) => {
  try {
    await ready;
    if (job.kind === 'toml') return postMessage({ id: job.id, toml: bridge.toml(job.state) });
    const p = picture(job), extra = job.handles ? { handles: JSON.parse(bridge.handles(job.state, job.t, job.width)) } : {};
    if (job.kind === 'small') {                                // compressed: a whole video of these fits in memory
      const c = new OffscreenCanvas(p.w, p.h);
      c.getContext('2d').putImageData(new ImageData(p.rgba, p.w, p.h), 0, 0);
      return postMessage({ id: job.id, blob: await c.convertToBlob({ type: 'image/webp', quality: .86 }), w: p.w, h: p.h, ...extra });
    }
    postMessage({ id: job.id, ...p, ...extra }, [p.rgba.buffer]);
  } catch (e) {
    postMessage({ id: job.id, error: plain(e) });
  }
};
