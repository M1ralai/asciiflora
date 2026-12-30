// The built site in a real Chrome: the editor opens, everything on the menu can be drawn, a video is written, shared links play.
//     python site/build.py, then node tests/browser.mjs            node tests/browser.mjs https://asciiflora.com/    the live site
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', sleep = ms => new Promise(r => setTimeout(r, ms));
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', mp4: 'video/mp4', jpg: 'image/jpeg', txt: 'text/plain' };
const server = createServer((q, r) => { let p = normalize(decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; try { const b = readFileSync(join(ROOT, 'site', 'dist', p)); r.writeHead(200, { 'content-type': TYPE[p.split('.').pop()] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const B = process.argv[2] || `http://127.0.0.1:${server.address().port}/`;

const dir = mkdtempSync(join(tmpdir(), 'chrome-')), chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--window-size=1200,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const port = await new Promise((ok, no) => { let s = ''; chrome.stderr.on('data', d => { s += d; const m = /127\.0\.0\.1:(\d+)/.exec(s); if (m) ok(m[1]); }); setTimeout(() => no(new Error('Chrome did not start')), 20000); });
let tab; while (!tab) { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); if (!tab) await sleep(100); }
const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = new Map(); let id = 0; await new Promise(r => { ws.onopen = r; });
ws.onmessage = e => { const m = JSON.parse(e.data), w = wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } };
const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
const js = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const until = async (x, s = 60) => { for (let i = 0; i < s * 10; i++) { if (await js(x).catch(() => false)) return true; await sleep(100); } return false; };
let failed = 0; const say = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', name, more); failed += !good; };
const piece = n => readFileSync(join(ROOT, 'site', 'pieces', n + '.json'), 'utf8'), HOME = `[...document.querySelectorAll('script[src]')].map(s => s.src).find(s => /editor\\.js/.test(s)).replace('editor.js', '')`;

try {
  await send('Page.enable'); await send('Page.navigate', { url: B + 'editor/' });
  say('the editor opens', await until(`document.getElementById('boot').hidden`, 120), await js(`Math.round(performance.now()) + ' ms, from ' + [...new Set(performance.getEntriesByType('resource').map(r => new URL(r.name).host))].join(', ')`));
  await js(`(async () => { const home = ${HOME}, { Engine, info } = await import(home + 'engine.js'); window.D = (await import(home + 'data.js')).default; window.pack = (await import(home + 'share.js')).pack; window.engine = new Engine({ broken: w => { window.broken = w; } }); window.info = info; engine.more(); })()`);
  const all = await js(`Promise.all([...D.collections.flatMap(c => c.things.map(x => [c.name + ': ' + x.label, { piece: { title: x.label }, actor: [x.make] }])), ...D.presets.map(p => ['preset ' + p.name, p.state])].map(async ([n, s]) => { try { const r = await engine.run({ kind: 'full', state: JSON.stringify(s), t: 6, width: 540, handles: true }); let v = 0; for (let i = 0; i < r.rgba.length; i += 20) v += Math.abs(r.rgba[i] - r.rgba[0]) > 30; return [n, v]; } catch (e) { return [n, e.message]; } }))`);
  const empty = all.filter(([, v]) => !(v > 5)); say(`${all.length} things from the menu`, !empty.length, empty.length ? JSON.stringify(empty) : '');
  // the graphics card against the processor: the same picture, everything from the menu and pieces with captions, running text, dissolves and one thing turning into another
  const two = await js(`(async () => { const home = ${HOME}, at = f => import(home + 'engine/' + f + '.js'), [F, P, R] = await Promise.all(['font', 'piece', 'raster'].map(at)); if (!R.ready()) return null;
    for (const f of F.fontFiles) F.addFont(f, await (await fetch(new URL('../fonts/' + f + '.ttf', home))).arrayBuffer()); const engine = await (await fetch(home + 'engine/engine.txt')).text(), off = [];
    const list = [...D.collections.flatMap(c => c.things.map(x => [c.name + ': ' + x.label, { piece: { title: x.label }, actor: [x.make] }])), ...D.presets.map(p => [p.name, p.state]), ...${JSON.stringify(['two-tulips', 'queen', 'same-moon'].map(n => [n, JSON.parse(piece(n))]))}, ['words and light', { piece: { seconds: 8 }, look: { name: 'herbarium' }, glyphs: { set: 'text:only you ', edge: 'drawn' }, scroll: { show: true }, ending: { mode: 'fade' }, caption: [{ text: 'hello', enter: [1, 3] }], actor: [{ type: 'flower', species: 'rose', size: 2.5, entrance: 'appear', enter: [1, 5], motion: { sway: .3, jiggle: .1 }, then: [{ time: [5, 7], into: { type: 'butterfly', size: 3 } }] }] }, [2.6, 6.1, 7.4]]];
    for (const [n, s, times = [Math.min(7, (s.piece?.seconds ?? 10) - 2.5)]] of list) { await P.prepare(s); const p = P.load(JSON.stringify(s), 540, { engine }); for (const t of times) { const a = p.frame(t), b = R.pixels(R.paint(p, t)); let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); d /= a.length * .75; if (!(d < 1)) off.push(n + ' ' + t + ': ' + d.toFixed(2)); } }
    return [list.length, off]; })()`); say('the graphics card draws the same', !two || !two[1].length, two ? `${two[0]} pieces ${two[1].join(', ')}` : 'there is none here');
  // the editor's way: a fresh thread, first pictures that do not wait for shaders, then the film. It has to arrive at the card and stay there
  const way = await js(`(async () => { const w = new Worker(${HOME} + 'worker.js', { type: 'module' }), heard = []; let ok, has; await new Promise(r => { w.onmessage = e => { if ('card' in e.data) has = e.data.card; if (e.data.ready) r(); }; }); w.onmessage = e => ok(e.data);
    const s = JSON.stringify({ piece: { seconds: 4 }, actor: [{ type: 'figure', stance: 'pray', at: [0, -1, 0], size: 7, enter: [0, 1] }] }), ask = film => new Promise(r => { ok = r; w.postMessage({ id: 1, kind: 'full', state: s, t: 2.5, width: 540, film }); });
    for (let i = 0; i < 20 && !heard.at(-1); i++) { const r = await ask(false); heard.push(!!r.rgba && !!r.card); await new Promise(r => setTimeout(r, 200)); } const film = await ask(true); w.terminate(); return { has, soon: heard.length, still: heard.at(-1), film: !!film.card && !!film.yuv }; })()`); say('a new thread arrives at the graphics card', !way.has || way.still && way.film, JSON.stringify(way));
  const film = await js(`(async () => { const s = ${piece('two-tulips')}, a = performance.now(), b = await engine.video(s, info(s), {}); return [b.size, performance.now() - a]; })()`); say('a whole video', film[0] > 1e5, `${(film[0] / 1e6).toFixed(1)} MB in ${(film[1] / 1000).toFixed(1)} s`);
  say('mistakes are explained', /must be a number/.test(await js(`engine.run({ kind: 'full', state: '{"actor":[{"type":"flower","open":"x"}]}', t: 1, width: 540 }).then(() => '', e => e.message)`)));
  const links = []; for (const n of ['two-tulips', 'queen', 'same-moon']) links.push([n, await js(`pack(${piece(n)})`)]);
  for (const [n, link] of links) { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: `${B}v/#${link}` }); const a = Date.now(), good = await until(`document.getElementById('play')?.hidden === false && document.getElementById('note').hidden`, 120); say(`shared link ${n}`, good, `plays after ${((Date.now() - a) / 1000).toFixed(1)} s`); }
  // a white bar walks across a dark film in three seconds. It has to be in the same place in the converted one
  for (const way of ['', '?slow']) {
    await send('Page.navigate', { url: B + 'video-to-ascii/' + way }); await until(`document.getElementById('palettes')?.children.length`);
    await js(`(async () => { const home = [...document.querySelectorAll('script[src]')].map(s => s.src).find(s => /video\\.js/.test(s)).replace('video.js', ''), { record } = await import(home + 'mp4.js'), w = 640, h = 360, click = new Float32Array(144000), blob = (click.fill(.8, 72000, 72400), await record({ w, h, seconds: 3, cadence: 30, sound: [click, click.slice()], next: async k => { const rgba = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) rgba.fill(Math.abs(i % w - (60 + k * 5.8)) < 40 ? 235 : 20, 4 * i, 4 * i + 3); return { rgba, w, h }; } })), box = new DataTransfer(); box.items.add(new File([blob], 'bar.mp4', { type: 'video/mp4' })); const f = document.getElementById('file'); f.files = box.files; f.dispatchEvent(new Event('change')); })()`);
    const six = await until(`document.getElementById('strip').children.length === 6 && document.getElementById('canvas').width > 100`), done = await until(`!document.getElementById('result').hidden && document.getElementById('result').readyState > 1`, 60); say(`video to ASCII ${way ? 'with a thread per core' : 'on the graphics card'}`, six && done, await js(`document.getElementById('say').textContent`));
    const beat = await js(`(async () => { const a = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch(document.getElementById('result').src)).arrayBuffer()).catch(() => null); return a ? a.getChannelData(0).findIndex(v => Math.abs(v) > .3) / 48 : -1; })()`); say('  its sound stays with the picture', Math.abs(beat - 1500) < 40, `${Math.round(beat - 1500)} ms off`);
    const off = await js(`(async () => { const v = document.getElementById('result'), c = document.createElement('canvas'); v.pause(); c.width = 640; c.height = 360; const g = c.getContext('2d'), out = []; for (const t of [.51, 1.51, 2.51]) { await new Promise(r => { v.onseeked = r; v.currentTime = t; }); g.drawImage(v, 0, 0, 640, 360); const d = g.getImageData(0, 0, 640, 360).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const l = Math.max(0, d[i] + d[i + 1] + d[i + 2] - 150); s += l * (i / 4 % 640); n += l; } out.push(Math.round(s / n - (60 + Math.floor(t * 30) * 5.8))); } return out; })()`); say('  it keeps its time', off.every(v => Math.abs(v) < 22), `${off.join(', ')} pixels off`);
  }
} catch (e) { say('no surprises', false, e.message); }
ws.close(); chrome.kill(); server.close(); await sleep(400); rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
process.exit(failed ? 1 : 0);
