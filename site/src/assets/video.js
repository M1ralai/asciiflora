// Video to ASCII. The page asks for a film and for nothing else. Then six pictures, to see whether it works, and the whole film behind them while you look.
// Words come from say(), so that the same file is the Turkish page too: video-tr.js brings its sentences along.
import { did } from './did.js';
import { say } from './account.js';
import { PALETTES, build, surprise } from './palettes.js';
import { canEncode, canSound } from './mp4.js';
import facts from './engine/facts.js';

const $ = id => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const k in props) k in e ? e[k] = props[k] : e.setAttribute(k, props[k]); e.append(...kids); return e; };
const answers = new Map(), slowly = /[?&]slow/.test(location.search); let ids = 0, know; const card = new Promise(ok => { know = ok; });   // ?slow: as if there were no graphics card
function hire(first) {
  const w = new Worker(new URL('./video-worker.js', import.meta.url), { type: 'module', name: slowly || !first ? 'slow' : 'first' });
  w.onerror = () => tell('This browser could not start the converter. A recent Chrome, Edge, Firefox or Safari can.', true);
  w.onmessage = ({ data }) => {
    if ('card' in data) return first && know(data.card);
    const a = answers.get(data.id); if (!a) return;
    if ('want' in data) return void a.want(data.want).then(d => answers.has(data.id) && w.postMessage({ kind: 'frame', id: data.id, k: data.want, data: d }, [d.close ? d : d.buffer]), e => { answers.delete(data.id); w.postMessage({ kind: 'stop' }); a.no(e); });
    if ('progress' in data) return a.progress(data.progress);
    answers.delete(data.id); data.error ? a.no(new Error(data.error)) : a.ok(data);
  };
  return w;
}
const worker = hire(true), ask = (job, moved = [], more = {}, w = worker) => { const id = ++ids, p = new Promise((ok, no) => answers.set(id, { ok, no, ...more })); w.postMessage({ ...job, id }, moved); return p; };
/** Without a graphics card: a thread for every core of the machine, picture n goes to thread n. */
let crew = null; const cores = () => Math.max(1, Math.min(navigator.hardwareConcurrency || 2, (navigator.deviceMemory || 8) < 4 ? 3 : 16));

const S = { shelf: 'Night', pick: null, look: null, own: 0, set: 'engraving', words: '', size: 1, detail: .8, bright: 0, empty: .14, swap: false, shape: 'film', from: 0, long: 15, cadence: 15, sound: true };
const CELLS = [[6, 10], [8, 12], [10, 16], [14, 22]], SHAPES = { 'tall 9:16': [1080, 1920], 'portrait 4:5': [1080, 1350], 'square 1:1': [1080, 1080], 'wide 16:9': [1920, 1080] };
let file = null, video = null, pictures = [], measured = null, shown = 0, blob = null, filming = 0, round = 0, busy = null, wanted = false, silent = null;

/** A number as this language writes it. */
const plain = v => String(v).replace('.', document.documentElement.lang === 'tr' ? ',' : '.'), print = v => plain(v.toFixed(1)), percent = v => say('# %', Math.round(v * 100));
const ASK = $('ask').textContent, working = () => $('studio').classList.contains('on'), wide = matchMedia('(min-width: 761px)'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** What is going on, and what went wrong. Before there is a film, the field that asks for one says it. The sentences of the threads come in English and are translated here. */
const tell = (text, bad) => {
  const on = working(); text = say(text); $('say').textContent = on ? text : ''; $('say').className = bad ? 'wrong' : 'hint';
  $('ask').textContent = !on && !bad && text || ASK; $('why').textContent = !on && bad ? text : '';
};
/** The first picture is there: the page that asked for a film becomes the place to work on it. */
function enter() { if (working()) return; $('studio').classList.add('on'); scrollTo(0, 0); if (wide.matches) leaf('letters', true); }
const size = () => { const [w, h] = [video?.videoWidth || pictures[0].width, video?.videoHeight || pictures[0].height]; if (S.shape !== 'film') return SHAPES[S.shape]; const k = Math.min(1080 / Math.min(w, h), 1920 / Math.max(w, h)), even = v => 4 * Math.round(v * k / 4); return [even(w), even(h)]; };
/** The picture at half size, filled to the edges, as the converter wants it. */
function pixels(source, w0, h0) {
  const [W, H] = size(), [cw, ch] = CELLS[S.size], w = Math.ceil(W / cw) * cw / 2, h = Math.ceil(H / ch) * ch / 2, k = Math.max(w / w0, h / h0), c = pixels.c ||= document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(source, (w - w0 * k) / 2, (h - h0 * k) / 2, w0 * k, h0 * k); return { data: g.getImageData(0, 0, w, h).data, w, h };
}
/** The picture the film shows now, for the graphics card or as numbers. */
let onCard = false;
function grab() {
  if (!onCard) return pixels(video, video.videoWidth, video.videoHeight).data;
  const [W, H] = size(), [cw, ch] = CELLS[S.size], w = Math.ceil(W / cw) * cw / 2, h = Math.ceil(H / ch) * ch / 2, c = grab.c && grab.c.width === w && grab.c.height === h ? grab.c : grab.c = new OffscreenCanvas(w, h), a = video.videoWidth, b = video.videoHeight, k = Math.max(w / a, h / b);
  c.getContext('2d').drawImage(video, (w - a * k) / 2, (h - b * k) / 2, a * k, b * k); return c.transferToImageBitmap();
}
const seek = t => new Promise((ok, no) => { if (Math.abs(video.currentTime - t) < 1e-4 && video.readyState >= 2) return ok(); const done = () => { clearTimeout(end); video.removeEventListener('seeked', done); ok(); }, end = setTimeout(() => { video.removeEventListener('seeked', done); no(new Error('This film cannot be read picture by picture.')); }, 6000); video.addEventListener('seeked', done); video.currentTime = t; });
let line = Promise.resolve();                                                            // one jump at a time
const jump = (t, then) => { const p = line.then(async () => { await seek(Math.min(Math.max(t, 0), Math.max(video.duration - .04, 0))); return then(); }); line = p.catch(() => {}); return p; };
let slow = 0, reel = null;                                                              // how long one jump takes, in ms
/** Heavy films (4K from a phone) jump slowly but play well: let them run and catch the pictures as they pass. */
class Reel {
  constructor() { this.next = 0; this.kept = new Map(); this.waiting = new Map(); this.total = Math.ceil(seconds() * S.cadence); this.on = true; this.go(); }
  async go() {
    await line; await seek(S.from); if (!this.on) return; video.playbackRate = slow > 250 ? 1 : S.cadence > 20 ? 1.5 : onCard ? 3 : 2;
    const see = (_, { mediaTime }) => { if (!this.on) return; this.take(Math.floor((mediaTime - S.from) * S.cadence + .01)); if (this.next < this.total) video.requestVideoFrameCallback(see); else video.pause(); };
    video.requestVideoFrameCallback(see); video.onended = () => this.on && this.take(this.total - 1); await video.play().catch(() => {});
  }
  take(k) {
    if (this.next > k) return;
    for (; this.next <= Math.min(k, this.total - 1); this.next++) { const w = this.waiting.get(this.next), d = grab(); if (w) { this.waiting.delete(this.next); w(d); } else this.kept.set(this.next, d); }
    if (this.kept.size > 10) video.pause();
  }
  get(k) { const d = this.kept.get(k); if (d) this.kept.delete(k); if (this.kept.size < 4 && video.paused && !video.ended && this.next < this.total) video.play().catch(() => {}); return d || new Promise(ok => this.waiting.set(k, ok)); }
  stop() { this.on = false; video?.pause(); if (video) { video.onended = null; video.playbackRate = 1; } }
}
let missed = 0, play = true;
const soon = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(no, ms, new Error('late')))]);
/** Picture k of the film. It never waits for ever: when playing stands still (a tab in the background, a phone saving power) it jumps, and when a jump fails the last picture stays. */
async function picture(k) {
  let d = null; const mine = round;
  if (play && slow > 70 && video.requestVideoFrameCallback) try { d = await soon((reel ||= new Reel()).get(k), 3000); } catch { if (mine === round) { play = false; reel?.stop(); reel = null; } }
  if (mine !== round) return new Promise(() => {});                                      // nobody waits for it any more
  $('bar').dataset.way = play && slow > 70 ? 'plays' : 'jumps';
  if (!d) try { d = await jump(S.from + (k + .5) / S.cadence, grab); missed = 0; } catch (e) { if (++missed > 12) throw e; d = grab(); }
  return d;
}

const options = () => { const [W, H] = size(); return { W, H, cell: CELLS[S.size], set: S.set === 'own' ? `text:${S.words.trim() || say('your words')} ` : S.set, detail: S.detail, bright: S.bright, empty: S.empty, swap: S.swap, own: S.own, look: S.look }; };
const show = (rgba, W, H) => { const c = $('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(new ImageData(rgba, W, H), 0, 0); };

/** New settings: the chosen picture at once, then the other five, then the film. */
async function draw({ again = false } = {}) {
  if (!pictures.length) return;
  const mine = ++round; stop(); $('result').hidden = true; $('result').removeAttribute('src'); $('canvas').hidden = false; blob = null; $('send').hidden = true; label();
  try {
    if (again || !measured) { const f = pictures.map(p => pixels(p, p.width, p.height)); measured = (await ask({ kind: 'measure', frames: f.map(x => x.data), w: f[0].w, h: f[0].h })).measured; if (mine !== round) return; if (!byHand) { S.shelf = measured.bright ? 'Paper' : 'Night'; use(suits()[0]); } palettes(); }
    const o = options(), order = [shown, ...pictures.keys()].filter((k, i, a) => a.indexOf(k) === i);
    for (const k of order) {
      const p = pictures[k], { data } = pixels(p, p.width, p.height), { rgba } = await ask({ kind: 'still', look: o, measured, data }, [data.buffer]); if (mine !== round) return;
      p.done = rgba; if (k === shown) { show(rgba, o.W, o.H); enter(); tell(''); }
      if (pictures.length > 1) { const t = $('strip').children[k].firstChild, small = await createImageBitmap(new ImageData(rgba, o.W, o.H)); t.width = 180; t.height = Math.round(180 * o.H / o.W); t.getContext('2d').drawImage(small, 0, 0, t.width, t.height); small.close(); if (mine !== round) return; }
    }
    if (video) { clearTimeout(busy); busy = setTimeout(make, wanted ? 0 : 900); } else label();
  } catch (e) { if (mine === round) tell(e.message, true); }
}
const stop = () => { clearTimeout(busy); reel?.stop(); reel = null; if (filming) { answers.delete(filming); worker.postMessage({ kind: 'stop' }); filming = 0; } };
const seconds = () => Math.max(.5, Math.min(S.long, video.duration - S.from));
/** The whole film, in the background. */
async function make() {
  onCard = await card;
  const mine = round, [W, H] = size(); if (!await canEncode(W, H)) { $('save').disabled = true; return tell('This browser can show the pictures but cannot write a video. A recent Chrome, Edge or Safari can.', true); }
  if (mine !== round) return; label(0); const s = await heard(); if (mine !== round) return; silent = s?.why || (s ? '' : null);
  const look = options(), raw = new Map(), threads = onCard ? 0 : cores(); if (threads) crew ||= Array.from({ length: threads }, () => hire(false));
  const want = onCard ? picture : async k => {                                           // each thread gets its own picture and the one before it, nothing else
    const d = picture(k); raw.set(k, d); raw.delete(k - 3 * threads); const [data, last] = await Promise.all([d, raw.get(k - 1)]);
    return (await ask({ kind: 'still', look, measured, data, last }, [], {}, crew[k % threads])).rgba;
  };
  try { const p = ask({ kind: 'film', look, measured, seconds: seconds(), cadence: S.cadence, ahead: onCard ? 3 : 2 * threads, sound: s?.channels }, (s?.channels || []).map(c => c.buffer), { want, progress: v => { if (mine === round) label(v); } }); filming = ids; const r = await p; if (mine !== round) return; filming = 0; reel?.stop(); reel = null; blob = r.blob; } catch (e) { filming = 0; if (mine === round) { label(); tell(e.message, true); } return; }
  const v = $('result'); URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(blob); v.onloadeddata = () => { if (mine !== round) return; v.hidden = false; $('canvas').hidden = true; v.play().catch(() => {}); }; for (const b of $('strip').children) b.setAttribute('aria-pressed', false);
  $('send').hidden = !navigator.canShare?.({ files: [result()] }); label(); if (wanted) download();
}
/** The sound of the film, decoded once. null when there is none or it cannot be read. */
let sound = null;
function hear(f) {
  sound = (async () => { if (f.size > 700e6) return { why: 'the file is too large for its sound' }; try { const a = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await f.arrayBuffer()); return a.length ? { a } : {}; } catch { return {}; } })();
}
/** The chosen stretch of it, two channels at 48000 a second. */
async function heard() {
  if (!S.sound || !sound) return null; const { a, why } = await sound; if (why) return { why }; if (!a) return null; if (!await canSound()) return { why: 'this browser cannot write sound' };
  const from = Math.round(S.from * 48000), n = Math.round(seconds() * 48000); return { channels: [0, 1].map(c => { const o = new Float32Array(n); o.set(a.getChannelData(Math.min(c, a.numberOfChannels - 1)).subarray(from, from + n)); return o; }) };
}
const name = () => (file.name.replace(/\.\w+$/, '') || 'film') + '-ascii', result = () => new File([blob], name() + '.mp4', { type: 'video/mp4' });
function label(p) {
  const b = $('save'), still = !!file && !video && pictures.length === 1; b.disabled = !pictures.length || still && !pictures[0].done; $('bar').hidden = p === undefined; if (p !== undefined) $('bar').value = p;
  b.textContent = still ? say('Download picture') : wanted && !blob ? say('Coming, #', percent(p || 0)) : say('Download video');
  $('state').textContent = still || !pictures.length ? '' : !blob ? p === undefined ? say('Six pictures first, then the whole film.') : say('Making the whole film, #. You can go on.', percent(p))
    : silent === '' ? say('The whole film is ready, # MB with its sound.', print(blob.size / 1e6)) : silent ? say('The whole film is ready, # MB, but silent: #.', print(blob.size / 1e6), say(silent)) : say('The whole film is ready, # MB.', print(blob.size / 1e6));
}
function download() {
  wanted = false; const keep = (b, n) => { const a = el('a', { href: URL.createObjectURL(b), download: n }); a.click(); did('ascii'); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  if (!video) { const c = $('canvas'); return c.toBlob(b => keep(b, name() + '.png')); }
  if (blob) keep(blob, name() + '.mp4'); else { wanted = true; label($('bar').hidden ? undefined : $('bar').value); }
}

async function capture() {
  const n = 6, long = seconds(), mine = ++round; stop(); tell('looking at the film'); const got = [], begun = performance.now();
  for (let i = 0; i < n; i++) { got.push(await jump(S.from + long * (i + .5) / n, async () => { const k = Math.min(1, 1100 / Math.max(video.videoWidth, video.videoHeight)); const c = document.createElement('canvas'); c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k); c.getContext('2d').drawImage(video, 0, 0, c.width, c.height); return c; })); if (mine !== round) return; }
  slow = (performance.now() - begun) / n; pictures = got; shown = Math.min(shown, n - 1); strip(); await draw({ again: true });
}
const strip = () => { $('strip').replaceChildren(...pictures.length > 1 ? pictures.map((_, i) => el('button', { type: 'button', 'aria-label': say('picture # of #', i + 1, pictures.length), 'aria-pressed': i === shown, onclick: () => { shown = i; $('result').hidden = true; $('result').pause(); $('canvas').hidden = false; [...$('strip').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i)); const [W, H] = size(); if (pictures[i].done) show(pictures[i].done, W, H); } }, el('canvas', { width: 180, height: 100 }))) : []); };

/** -> the film or the picture in a file, ready to be drawn from */
async function read(f) {
  if (/^image\//.test(f.type) || /\.(heic|png|jpe?g|webp|gif)$/i.test(f.name)) return createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This browser cannot open this kind of picture. Try a JPEG or PNG.'); });
  const v = document.createElement('video'); Object.assign(v, { muted: true, playsInline: true, preload: 'auto', src: URL.createObjectURL(f) });
  try {
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('This browser cannot open this film. MP4 and MOV from a phone usually work.')); setTimeout(() => no(new Error('This film takes too long to open. Try a shorter one.')), 30000); v.load(); });
    if (!Number.isFinite(v.duration)) { v.currentTime = 1e6; await new Promise(r => v.addEventListener('durationchange', r, { once: true })); v.currentTime = 0; }
    await soon(v.play(), 1500).catch(() => {}); v.pause(); return v;
  } catch (e) { URL.revokeObjectURL(v.src); throw e; }
}
let asked = 0;
/** The film chosen last wins. What was on the page before stays until the new one can take its place. */
async function open(f) {
  if (!f) return; const mine = ++asked; let fresh; stop(); tell('opening it');
  try { fresh = await read(f); } catch (e) { if (mine === asked) { tell(e.message, true); if (video && !blob) busy = setTimeout(make, 900); } return; }
  const film = fresh instanceof HTMLVideoElement; if (mine !== asked) return film && URL.revokeObjectURL(fresh.src);
  if (video) { URL.revokeObjectURL(video.src); video.remove(); }
  round++; file = f; video = null; sound = null; measured = null; pictures = []; blob = null; shown = 0; wanted = false; S.from = 0;
  try {
    if (!film) { pictures = [fresh]; strip(); times(); return await draw({ again: true }); }
    fresh.className = 'source'; document.body.append(fresh); video = fresh; hear(f); play = true; missed = 0; S.long = Math.min(15, fresh.duration); times(); await capture();
  } catch (e) { tell(e.message, true); label(); }
}

// ---------- settings ----------
const later = (f, ms = 160) => { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; }, redraw = later(() => draw()), recapture = later(() => capture(), 350);
const range = (words, key, [min, max, step], after = redraw, read = plain) => { const o = el('output', {}, read(S[key])), i = el('input', { type: 'range', min, max, step, value: S[key], 'aria-label': words, oninput: () => { S[key] = +i.value; o.textContent = read(S[key]); after(); } }); return el('div', { className: 'f' }, el('span', {}, words), i, o); };
const choose = (words, key, list, after = redraw) => { const i = el('select', { 'aria-label': words, onchange: () => { S[key] = isNaN(i.value) || i.value === '' ? i.value : +i.value; after(); } }, ...list.map(([v, t]) => el('option', { value: v, selected: v === S[key] }, t))); return el('div', { className: 'f wide' }, el('span', {}, words), i); };
/** A palette as the converter wants it: ground, two rows of colours, light on dark or not. */
const look = p => { if (p.look) return p.look; const b = build(p); return { ground: p.ground, dark: facts.looks[b.name].mode === 'light', main: b.materials.petal, other: b.materials.petal_alt }; };
const use = p => { S.pick = p; S.look = look(p); };
const SHELVES = { ...PALETTES, Originals: Object.entries(facts.looks).map(([k, l]) => ({ title: k, look: { ground: l.ground, dark: l.mode === 'light', main: l.materials.petal || l.materials.default, other: l.materials.petal_alt || l.materials.petal || l.materials.default } })) };
const FIRST = { Night: ['Candlelight', 'Midnight rose', 'Lagoon', 'Ember'], Paper: ['Tulip market', 'Blue china', 'Forest floor', 'Pencil'] };
/** Four palettes that go with the light of this film and are far from each other. The first is the one it gets. */
const suits = () => { const k = measured?.bright ? 'Paper' : 'Night'; return FIRST[k].map(t => PALETTES[k].find(p => p.title === t)); };
let byHand = false, all = false;                                                      // whether the palette was chosen by hand, whether every one shows
/** The colours: what the film has itself, then the palettes. Four of them, with the chosen one, until somebody wants more. */
function palettes() {
  const list = all ? SHELVES[S.shelf] : suits(), stray = S.pick && !list.includes(S.pick) && (!all || !Object.values(SHELVES).flat().includes(S.pick)), pressed = f => () => { f(); palettes(); draw(); };
  const button = (title, on, act, ...inside) => el('button', { type: 'button', title, 'aria-label': title, 'aria-pressed': on, onclick: pressed(act) }, ...inside);
  const swatch = p => { const l = look(p), b = button(say(p.title), !S.own && p === S.pick, () => { S.own = 0; byHand = true; use(p); }, ...[...l.main.slice(-3), l.other.at(-1)].map(c => { const i = el('i'); i.style.background = c; return i; })); b.style.background = l.ground; return b; };
  const itself = el('canvas', { width: 120, height: 84 }), p = pictures[shown]; if (p) { const k = Math.max(120 / p.width, 84 / p.height); itself.getContext('2d').drawImage(p, (120 - p.width * k) / 2, (84 - p.height * k) / 2, p.width * k, p.height * k); }
  $('which').textContent = S.own ? say('as filmed') : say(S.pick?.title || ''); $('more').textContent = all ? say('fewer') : say('more'); $('more').setAttribute('aria-expanded', all);
  $('palettes').replaceChildren(...all ? [el('div', { className: 'chips' }, ...Object.keys(SHELVES).map(k => el('button', { type: 'button', 'aria-pressed': k === S.shelf, onclick: () => { S.shelf = k; palettes(); } }, say(k))), el('button', { type: 'button', onclick: pressed(() => { S.own = 0; byHand = true; use({ ...surprise(), title: 'a surprise' }); }) }, say('Surprise me')))] : [],
    el('div', { className: 'looks' }, button(say('as filmed'), !!S.own, () => { S.own = 1; }, itself), ...[...stray ? [S.pick] : [], ...list].slice(0, all ? 99 : 4).map(swatch)));
}
$('more').onclick = () => { all = !all; palettes(); if (all) bring($('more').closest('section')); };

/** On a phone the picture and the button stay in sight and the settings pass between them. What was just opened comes there as a whole, or with its top right below the picture, never with a sliver of what was before it. */
function bring(part) {
  if (wide.matches) return; const b = part.getBoundingClientRect(), above = b.top - document.querySelector('.shown').offsetHeight - 8, below = b.bottom + 10 - Math.min(innerHeight, document.querySelector('.acts').getBoundingClientRect().top);
  let by = Math.min(Math.max(below, 0), above); if (above - by < 24) by = above; if (by) scrollBy({ top: by, behavior: calm ? 'auto' : 'smooth' });
}
/** Letters, Light, Frame: one of them is open, or none. */
function leaf(id, on) { for (const b of $('tabs').children) { const k = b.getAttribute('aria-controls'), open = on && k === id; b.setAttribute('aria-expanded', open); $(k).hidden = !open; } if (on) bring($('tabs').parentNode); }
for (const b of $('tabs').children) b.onclick = () => leaf(b.getAttribute('aria-controls'), b.getAttribute('aria-expanded') !== 'true');

let before = 'engraving';                                                                 // what it was drawn with until somebody wrote something
function letters() {
  const kind = choose(say('drawn with'), 'set', [['engraving', say('all characters')], ['own', say('your own words')], ['letters', say('letters')], ['numerals', say('numbers')], ['code', say('code')], ['strokes', say('thin strokes')], ['classic', say('classic ASCII')], ['blocks', say('blocks')], ['braille', say('braille dots')]], () => { if (S.set === 'own') words.focus(); else before = S.set; draw(); });
  const words = el('textarea', { rows: 2, maxLength: 200, placeholder: say('for you and only you'), value: S.words, oninput: () => { S.words = words.value.replace(/\s+/g, ' '); S.set = S.words.trim() ? 'own' : before; kind.lastChild.value = S.set; redraw(); } });
  $('letters').replaceChildren(el('label', { className: 'ask' }, el('span', {}, say('Your own words')), words), kind, range(say('letter size'), 'size', [0, 3, 1], redraw, v => [say('small'), say('fine'), say('large'), say('huge')][v]));
}
function tones() { $('tones').replaceChildren(range(say('detail'), 'detail', [0, 1.6, .1]), range(say('brightness'), 'bright', [-1, 1, .1]), range(say('empty ground'), 'empty', [0, .5, .02], redraw, v => percent(2 * v)), el('label', { className: 'pair' }, el('input', { type: 'checkbox', checked: S.swap, onchange: e => { S.swap = e.target.checked; draw(); } }), say('swap light and dark'))); }
function times() {
  $('frame').replaceChildren(choose(say('format'), 'shape', [['film', say('as it was filmed')], ...Object.keys(SHAPES).map(k => [k, say(k)])], () => draw({ again: true })), ...video ? [range(say('starts at'), 'from', [0, Math.max(0, Math.floor((video.duration - .5) * 10) / 10), .1], recapture, v => say('# s', print(v))), range(say('length'), 'long', [Math.min(1, video.duration), Math.min(60, video.duration), .5], recapture, v => say('# s', print(v))), choose(say('movement'), 'cadence', [[15, say('like drawn by hand')], [30, say('as smooth as filmed')]], () => draw()), el('label', { className: 'pair' }, el('input', { type: 'checkbox', checked: S.sound, onchange: e => { S.sound = e.target.checked; draw(); } }), say('keep the sound'))] : []);
}
palettes(); letters(); tones(); times(); label();

$('file').onchange = e => { open(e.target.files[0]); e.target.value = ''; };
if ($('file').files[0]) open($('file').files[0]);                                          // chosen before this file had arrived, on a slow connection
for (const t of ['dragover', 'drop']) addEventListener(t, e => { e.preventDefault(); if (t === 'drop') open(e.dataTransfer.files[0]); });
addEventListener('paste', e => { const f = e.clipboardData?.files[0]; if (f) open(f); });
$('save').onclick = download;
$('send').onclick = () => navigator.share({ files: [result()] }).then(() => did('ascii')).catch(() => {});
$('again').onclick = () => $('file').click();
/** For whoever has no film at hand: a flower in the wind. It is fetched when somebody wants it. */
$('try').onclick = async () => {
  const b = $('try'), words = b.textContent; b.disabled = true; b.textContent = say('One moment …');
  try { const r = await fetch(b.dataset.film); if (!r.ok) throw r; await open(new File([await r.blob()], 'poppy.mp4', { type: 'video/mp4' })); } catch { tell('No connection. Try again in a moment.', true); }
  b.disabled = false; b.textContent = words;
};
if ($('try').dataset.early) $('try').click();                                              // pressed before this file had arrived
if (calm) { const v = document.querySelector('.sample video'); v.removeAttribute('autoplay'); v.pause(); v.load(); }
