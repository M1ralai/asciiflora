// The editor. Words come from say(), so that the same file is the Turkish one too: editor-tr.js brings its sentences along.
import { did } from './did.js';
import D from './data.js';
import { Engine, Player, DRAFT, info, show, save, filename } from './engine.js';
import { pack, titled, unpack } from './share.js';
import { api, door, drafts, el, say, tongue } from './account.js';
import { SAYS, doorOf, gift, inks, noted } from './gift.js';
import { button, carry, desk, post, small as links, way } from './send.js';
import { showQR } from './qr.js';
import { PALETTES, build, conform, legibility, refit, surprise } from './palettes.js';

const $ = id => document.getElementById(id), ROOT = new URL('../', import.meta.url).href;       // where the site begins: the Turkish editor stands one folder deeper than the English one
const copy = x => structuredClone(x);
const round = (v, n = 2) => +(+v).toFixed(n);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** What the engine calls something, for people to read. One English word can have two meanings, as the heart of a flower and the one on a card have: place says where it stands, and a table may answer to 'shape/heart' too. */
const words = (k, place = '') => { const [one, there] = [k, `${place}/${k}`].map(x => x.replaceAll('_', ' ')), w = say(there); return w === there ? say(one) : w; };
const LANG = document.documentElement.lang, up = t => t && t[0].toLocaleUpperCase(LANG) + t.slice(1);
/** Numbers as this language writes them. read() takes both kinds. */
const DOT = LANG === 'tr' ? ',' : '.', print = (v, n = 2) => String(round(v, n)).replace('.', DOT), read = t => parseFloat(t.replace(',', '.'));
const narrow = matchMedia('(max-width: 980px)');                      // a phone: the settings stand in five tabs under the picture
/* The examples speak the language of the page. raw: as they were written, and as they come along from the English editor. */
for (const p of D.presets) p.raw = p.state, p.title = say(p.title), p.state = JSON.parse(JSON.stringify(p.state), (k, v) => typeof v !== 'string' ? v : v.startsWith('text:') ? `text:${say(v.slice(5).trim())} ` : k === 'title' || k === 'text' ? say(v) : v);
/** And so does what stands on a card, a boat or a compass before anybody has written on it. The engine's own words are English. */
function inscribe(make, type = make.type) {
  for (const k of ['title', 'words', 'letters']) { const v = make[k] ?? D.actors[type][k]?.default; if (typeof v === 'string' && v && say(v) !== v) make[k] = say(v); }
}
for (const { make } of D.collections.flatMap(c => c.things)) if (make.type !== 'card' || make.deck === 'theme') inscribe(make);

// ---------- the piece ----------
let S = copy(D.presets[0].state), sel = null, all = false, handles = [], past = [], future = [], committed = '';

const actor = s => S.actor[s.i];
const count = a => Math.max(a.places?.length || 0, a.each?.length || 0, 1);
const grouped = a => !!(a.places || a.each);
const own = s => actor(s).each?.[s.j] || {};
/* A selection is { i, j }: member j of actor i. With n it means what that thing has become: event n of its list, the one with `into`. */
const become = s => s.n == null ? null : thenOf(s)[s.n]?.into;
const table = s => become(s) || actor(s);
const from = e => [].concat(e.time)[0];
const spanOf = e => Array.isArray(e.time) ? e.time : [e.time, e.time + (e.into ? 1.5 : 1)];
const changesOf = s => thenOf(s).map((e, n) => ({ e, n })).filter(x => x.e.into).sort((a, b) => from(a.e) - from(b.e));
/** The events of this form alone, and the changes before and after it. */
function stageOf(s) {
  const c = changesOf(s), at = s.n == null ? -1 : c.findIndex(x => x.n === s.n), before = c[at], after = c[at + 1];
  const lo = before ? from(before.e) : -Infinity, hi = after ? from(after.e) : Infinity;
  return { before, after, events: thenOf(s).map((e, n) => ({ e, n })).filter(x => !x.e.into && from(x.e) >= lo && from(x.e) < hi) };
}
/** Which form of a thing is on the picture at time t. */
const formAt = (s, t) => { const c = changesOf(s).filter(x => { const [a, b] = spanOf(x.e); return 2 * t > a + b; }).at(-1); return { i: s.i, j: s.j, ...(c ? { n: c.n } : {}) }; };
const kindDoc = a => D.actors[a.type];
const fallback = (a, k) => kindDoc(a)[k]?.default ?? D.every_actor[k]?.default;
function get(s, k) {
  if (become(s)) {
    const v = become(s)[k];
    if (v !== undefined) return v;
    if (k !== 'at') return fallback(become(s), k);
    const t = from(thenOf(s)[s.n]), last = thenOf(s).filter(e => from(e) < t && !e.back && (e.at || e.into?.at)).sort((a, b) => from(a) - from(b)).at(-1);
    return last ? last.at || last.into.at : get({ i: s.i, j: s.j }, 'at');                    // it starts where the thing before it was
  }
  const a = actor(s), v = own(s)[k] ?? (k === 'at' ? a.places?.[s.j] : undefined) ?? a[k];
  if (v !== undefined) return v;
  if (k === 'enter' || k === 'size') return fallback(a, k);
  return fallback(a, k);
}
/** Where a change is written: the actor, or one member of a group. */
function home(s) {
  if (become(s)) return thenOf(s, true)[s.n].into;
  const a = actor(s);
  if (!grouped(a) || all) return a;
  if (!a.each) a.each = Array.from({ length: count(a) }, () => ({}));
  return a.each[s.j];
}
function set(s, k, v) {
  const a = actor(s), h = home(s);
  if (become(s)) { v === undefined ? delete h[k] : h[k] = v; return; }
  if (k === 'at' && a.places) { a.places[s.j] = v[2] ? v : v.slice(0, 2); return; }
  if (all && a.each) a.each.forEach(e => delete e[k]);
  v === undefined ? delete h[k] : h[k] = v;
}
function setIn(s, k, key, v) {
  const h = home(s), box = { ...(h[k] || {}) };
  if (all && !become(s) && actor(s).each) actor(s).each.forEach(e => { if (e[k]) delete e[k][key]; });
  v === undefined ? delete box[key] : box[key] = v;
  Object.keys(box).length ? h[k] = box : delete h[k];
}
const inside = (s, k) => become(s) ? { ...(become(s)[k] || {}) } : ({ ...(actor(s)[k] || {}), ...(own(s)[k] || {}) });
function enterOf(s) {
  const a = actor(s), mine = own(s).enter;
  return mine || (a.enter || fallback(a, 'enter')).map(v => v + (a.stagger ?? .6) * (grouped(a) ? s.j : 0));
}
function thenOf(s, write) {
  const a = actor(s);
  if (!grouped(a) || all) return write ? (a.then ||= []) : a.then || [];
  if (own(s).then) return own(s).then;
  const shared = (a.then || []).map(e => ({ ...copy(e), time: [].concat(e.time).map(v => round(v + (a.stagger ?? .6) * s.j)) }));
  return write ? (home(s).then = shared) : shared;
}
/** The event that has already changed k by the moment on screen: moving or resizing by hand then means changing its target. */
function eventFor(s, k) {
  const n = stageOf(s).events.filter(x => k in x.e && !x.e.back && from(x.e) < now).sort((a, b) => from(a.e) - from(b.e)).at(-1)?.n ?? -1;
  return n < 0 ? null : { get: () => thenOf(s)[n][k], set: v => { const keep = all; all = false; thenOf(s, true)[n][k] = v; all = keep; } };
}
/** The item on the menu a thing resembles most. */
const FREE = ['type', 'at', 'size', 'enter', 'colors', 'yaw', 'pitch', 'angle', 'each', 'places'];
function itemOf(a) {
  const value = (x, k) => JSON.stringify(x[k] ?? fallback(a, k));
  let best = null, most = -Infinity;
  for (const x of D.collections.flatMap(c => c.things)) {
    const { make } = x;
    if (make.type !== a.type || make.each && !a.each) continue;
    const keys = [...new Set([...Object.keys(make), ...Object.keys(a)])].filter(k => !FREE.includes(k) && k in kindDoc(a)), score = -keys.filter(k => value(make, k) !== value(a, k)).length;
    if (score > most) { most = score; best = x; }
  }
  return best;
}
function called(a) {
  if (a.type === 'flower') return a.species || fallback(a, 'species');
  if (a.type === 'card') { const deck = a.deck || 'tarot'; return deck === 'tarot' ? a.arcana || fallback(a, 'arcana') : deck === 'playing' ? a.face || fallback(a, 'face') : a.title || 'theme card'; }
  return itemOf(a)?.label || a.type;
}
const name = s => words(called(become(s) || { ...actor(s), ...own(s) }));
const things = () => S.actor.flatMap((a, i) => Array.from({ length: count(a) }, (_, j) => ({ i, j })));
const forms = () => things().flatMap(s => [s, ...changesOf(s).map(c => ({ ...s, n: c.n }))]);
const same = (a, b) => a && b && a.i === b.i && a.j === b.j && a.n === b.n && a.caption === b.caption && a.scroll === b.scroll;
const section = k => (S[k] ||= {});
const option = (k, o) => S[k]?.[o] ?? D.sections[k][o].default;
const look = () => D.looks[S.look?.name || 'nocturne'];
const stopsOf = m => S.look?.materials?.[m] || (D.like[m] ? stopsOf(D.like[m]) : look().materials[m] || S.look?.materials?.default || look().materials.default);

// ---------- palettes ----------
const SHELVES = Object.fromEntries([...Object.entries(PALETTES).map(([k, l]) => [k, l.map(p => { let made; return { title: p.title, note: `${p.harmony} harmony`, ground: p.ground, get look() { return made ||= build(p); } }; })]),        // calculated when somebody looks at them
  ['Originals', Object.entries(D.looks).map(([k, l]) => ({ title: k, note: l.note, ground: l.ground, look: { name: k, materials: whole(l) } }))]]);
/** The looks of the engine leave some materials to a relative. Written out, they count as a palette too. */
function whole(l) { const m = l.materials, wing = m.wing || m.default; return { ...copy(m), petal: m.petal || m.default, petal_alt: m.petal_alt || m.default, core: m.core || m.default, stem: m.stem || m.default, leaf: m.leaf || m.default, body: m.body || m.default, mote: m.mote || m.default, wing, wing_alt: m.wing_alt || m.petal_alt || m.default }; }
let shelfOpen = null;
/** The palette of the scene, once one was chosen: everything added later follows it. */
const palette = () => S.look?.materials?.wing_alt && S.look.materials.petal ? S.look : null;
const inScene = p => (S.look?.ground || look().ground) === p.ground && (S.look?.name || 'nocturne') === p.look.name && ['petal', 'petal_alt', 'leaf'].every(m => String(stopsOf(m)) === String(p.look.materials[m]));
function wear(l) {
  const { light, finish } = look().mode === D.looks[l.name].mode && S.look || {};      // light set by hand stays, unless it was meant for the other kind of ground
  S.look = { ...copy(l), ...(light ? { light } : {}), ...(finish ? { finish } : {}) };
  conform(S, S.look);
  changed({ panel: true }); fit();
}
/** New things leave the colours they came with at the door, and new flowers say what the others say. */
function dress(make) {
  if (palette()) make = conform({ actor: [make] }, S.look).actor[0];
  const text = sentence(), m = make.type === 'flower' ? make.material || 'petal' : D.paints[make.type][0];
  return text && m.startsWith('petal') && spoken(letters(S, m)) !== text ? { ...make, glyphs: { ...make.glyphs, [m]: `text:${text} ` } } : make;
}
function palettes() {
  const all_ = Object.entries(SHELVES), mine = all_.find(([, l]) => l.some(inScene))?.[0], open_ = shelfOpen || mine || 'Night';
  const now_ = { ground: S.look?.ground || look().ground, text: S.look?.text || look().text, materials: Object.fromEntries(['default', 'petal', 'petal_alt', 'stem', 'leaf'].map(m => [m, stopsOf(m)])) }, seen = legibility(now_), weak = seen.words < 4.5 || seen.flowers < 3;
  const swatch = p => { const g = p.ground, m = p.look.materials, ink = D.looks[p.look.name].mode === 'ink', shade = k => m[k].at(ink ? Math.min(1, m[k].length - 1) : -1 - (m[k].length > 2));
    return el('button', { title: `${say(p.title)}: ${say(p.note)}`, 'aria-label': say(p.title), 'aria-pressed': String(inScene(p)), style: `background:${g}`, onclick: () => { shelfOpen = open_; wear(p.look); } }, ['petal', 'petal_alt', 'wing', 'leaf'].map(k => el('i', { style: `background:${shade(k)}` }))); };
  const here = all_.flatMap(([, l]) => l).find(inScene), refitted = () => wear(refit(Object.fromEntries(Object.keys(whole(look())).map(m => [m, stopsOf(m)])), now_.ground));
  return ask('colour', 'What colour',
    el('div', { class: 'chips' }, all_.map(([k]) => chip(say(k), k === open_, () => { shelfOpen = k; inspector(); }))),
    el('div', { class: 'looks' }, SHELVES[open_].map(swatch)),
    el('p', { class: 'hint' }, here ? `${say(here.title)}. ${sentenceOf(say(here.note))}` : say('Your own colours.')),
    el('div', {}, el('button', { class: 'b', title: say('New colours by the same rules of harmony and contrast'), onclick: () => { shelfOpen = open_; wear(build(surprise())); } }, say('Surprise me'))),
    field(say('ground'), say('The colour everything stands on'), el('div', { class: 'colours' }, el('input', { type: 'color', 'aria-label': say('ground'), value: now_.ground, oninput: e => { section('look').ground = e.target.value; fit(); after(false); }, onchange: () => { remember(); inspector(); } }))),
    weak ? el('p', { class: 'wrong' }, say('These colours are hard to see on this ground.'), ' ', link(say('Fit the colours to the ground'), refitted)) : null);
}
const sentenceOf = t => up(t) + (t.endsWith('.') ? '' : '.');

// ---------- drawing ----------
const engine = new Engine({
  step: s => { $('boot').hidden = !s; if (s) $('boot').firstElementChild.textContent = say(s); else paint(); },
  broken: why => { $('boot').hidden = true; tell(say('The engine could not start: #. Reload the page to try again.', why), true, { stay: 0 }); },
});
const canvas = $('canvas'), player = new Player(engine, canvas, { time: () => clock() });
let need = false, busy = false, stuck = false, sharp = 0, held = false, dragging = false, posing = false, now = 6;      // held: a finger or the mouse is on something. dragging: and has moved it

function paint() { need = true; if (!busy) loop(); }
async function loop() {
  busy = true;
  clearTimeout(sharp);
  while (need) {
    need = false;
    if (player.playing) break;
    const state = JSON.stringify(S), t = now;
    try {
      const r = await engine.run({ kind: 'full', state, t, width: DRAFT, handles: true }, { urgent: true });
      if (player.playing) break;
      show(canvas, r);
      if (!dragging || posing) { handles = r.handles.map(h => { const n = h.stage ? changesOf(h)[h.stage - 1]?.n : undefined; return n == null ? h : { ...h, n }; }); held ? overlay() : fit(); }
      if (stuck) { stuck = false; tell(''); }
      if (!need) sharp = setTimeout(() => finer(state, t), 260);
    } catch (e) { if (e.name !== 'AbortError') { stuck = true; tell(e.message, true, { stay: 0 }); } }
  }
  busy = false;
}
async function finer(state, t) {
  if (dragging || player.playing) return;
  try {
    const r = await engine.run({ kind: 'full', state, t, width: 1080 });
    if (state === JSON.stringify(S) && t === now && !player.playing) show(canvas, r);
  } catch { /* the small picture is already there */ }
}
let told, offered = false;
/** One line under the picture. It goes by itself, unless stay is 0. act: a button next to it, [label, what it does] */
function tell(text, bad = false, { stay = bad ? 7000 : 2600, act } = {}) {
  clearTimeout(told);
  offered = !!act;
  $('note').replaceChildren(say(text), ...(act ? [link(act[0], () => { tell(''); act[1](); })] : []));
  $('note').hidden = !text; $('note').classList.toggle('bad', bad);
  if (text && stay) told = setTimeout(() => tell(''), stay);
}

/** Something changed. commit = a finished step, which undo returns to. */
function changed({ commit = true, panel = false } = {}) {
  if (player.playing) { player.load(copy(S)); player.play(); }
  paint();
  timeline();
  if (panel) inspector();
  if (commit) remember();
}
let linkTimer, owner;                                                 // owner: which piece `committed` is a state of. Whoever goes back past the start of a piece is in the one before it
function remember() {
  const s = JSON.stringify(S);
  if (s === committed) { owner = work; return; }
  if (committed) past.push([committed, owner]);
  if (past.length > 200) past.shift();
  if (offered) tell('');                                               // its Undo would take back this step now
  future = []; committed = s; owner = work;
  buttons(); keepLink();
}
function keepLink() { clearTimeout(linkTimer); linkTimer = setTimeout(store, 300); }
addEventListener('visibilitychange', () => { if (document.hidden && committed) { remember(); store(); } });      // a phone may close the page now, with a sentence nobody has finished yet
/** Writes the piece into the address and, once somebody has changed it, among the drafts of this device. -> whether it is there */
async function store(always = false) {
  clearTimeout(linkTimer);
  const mine = work, state = committed, piece = JSON.parse(state), face = cover(), code = await pack(piece);
  if (always === true || state !== mine.clean) mine.kept = drafts.keep({ key: mine.key, id: mine.id, code, title: piece.piece?.title || say('Untitled'), cover: face, at: Math.floor(Date.now() / 1000) });
  else if (mine.kept) { drafts.drop(mine.key); mine.kept = false; }      // everything taken back: nothing is left to keep
  if (mine === work && state === committed) { history.replaceState(null, '', '#' + code); saved(); }
  return mine.kept;
}

// ---------- drafts and saving ----------
/* What this window works on: key = its draft on this device, kept = whether that is there, id = the saved piece in the account, clean = how it looked when it was opened or last saved, at = the moment on screen when it was left. */
let work = { key: crypto.randomUUID(), id: null, shared: false, kept: false, clean: '' };
const dirty = () => JSON.stringify(S) !== work.clean;
/** Says where the piece is: in the account, or on this device. */
function saved() { for (const e of document.querySelectorAll('.kept')) e.textContent = work.id && !dirty() ? say('Saved in your account') : work.kept ? say('Kept on this device') : ''; }
function address() {
  const u = new URL(location.href);
  u.search = work.id ? `?p=${work.id}` : '';
  history.replaceState(null, '', u.href);
}
/** open(), and remember where it came from. */
function begin(state, from = {}) {
  clearTimeout(linkTimer);
  work.at = now;                                                       // whoever comes back to it finds the same moment
  work = { key: from.key || crypto.randomUUID(), id: from.id || null, shared: !!from.shared, kept: !!from.unsaved, clean: '' };
  open(state);
  work.clean = from.unsaved ? '' : JSON.stringify(S);
  address(); saved();
}
/** An example takes the place of what was here. That is kept first, and one line says where it is. */
async function startFrom(preset) {
  remember();
  if (D.presets.some(p => JSON.stringify(p.state) === committed)) return begin(preset.state);      // nobody has done anything yet
  const safe = work.id && !dirty() || store(true);
  begin(preset.state);
  tell(say(await safe ? 'Your last piece is in My pieces' : 'Undo brings your last piece back'), false, { stay: 12000, act: [say('Undo'), () => travel(true)] });
}
/** A small picture of what is on screen now. */
function cover(width = 200) {
  const from = $('canvas'), c = el('canvas', { width, height: Math.round(width * from.height / from.width) || 1 });
  try { c.getContext('2d').drawImage(from, 0, 0, c.width, c.height); const url = c.toDataURL('image/jpeg', .7); return url.length < 40000 ? url : width > 200 ? cover(width - 40) : ''; } catch { return ''; }
}
/** Saves to the account, after a login if need be. -> true when it is saved */
async function keep(why) {
  const box = $('box'), state = copy(S), json = JSON.stringify(state), mine = work, sent = { piece: state, cover: cover(360) };              // messengers want at least 300 across
  const put = async () => {
    if (mine.id) try { return await api('PUT', `/pieces/${mine.id}`, sent); } catch (e) { if (e.status !== 404) throw e; }        // deleted meanwhile, or not ours: a new one
    return api('POST', '/pieces', sent);
  };
  let r;
  try { r = await put(); } catch (e) {
    if (e.status !== 401) throw e;
    const name = await new Promise(done => {
      box.oncancel = () => done(null);
      door(box, done, { why, cancel: () => done(null) });
      if (!box.open) box.showModal();
    });
    box.oncancel = null; box.close();
    if (!name) return false;
    r = await put();
  }
  if (mine !== work) return true;
  Object.assign(work, { id: r.id, shared: r.shared, clean: json });
  if (!dirty()) { drafts.drop(work.key); work.kept = false; }
  address(); saved();
  return true;
}
/** One step back, or forward again. */
function travel(back) {
  remember();                                                          // on a phone a field can still be open, with words nobody has finished yet
  const from = back ? past : future, to = back ? future : past;
  if (!from.length) return;
  if (offered) tell('');
  if (from.at(-1)[1] !== work) store();                                // the piece that is left here goes to the drafts now, its timer will not
  to.push([committed, owner]);
  [committed, owner] = from.pop(); S = JSON.parse(committed);
  if (owner !== work) { work.at = now; work = owner; now = player.t = work.at; address(); }
  if (sel && !exists(sel)) sel = null;
  alone = '';
  buttons(); keepLink(); everything();
}
const exists = s => s.scroll ? S.scroll?.show : s.caption != null ? S.caption?.[s.caption] : S.actor[s.i] && s.j < count(S.actor[s.i]) && (s.n == null || become(s));
function buttons() { $('undo').disabled = !past.length; $('redo').disabled = !future.length; }
function everything() {
  $('title').value = S.piece?.title || ''; $('rows').style.minHeight = '';
  fit(); inspector(); timeline(); clock();
  if (player.playing) { player.load(copy(S)); player.play(); }
  paint();
}
function open(state) { S = copy(state); S.piece ||= {}; sel = null; all = false; alone = ''; now = round(info(S).seconds * .7, 1); player.t = now; remember(); everything(); }

let lies = { x: 0, y: 0, w: 0, h: 0 };                                  // where the picture lies in its room, and how large that is
/** The picture, as large as the room allows. On a phone the chosen thing comes closer, so that a finger can take hold of it. While somebody holds something, nothing moves away under their hand. */
function fit() {
  if (held) return;
  const { w, h } = info(S), sheet = $('sheet'), room = $('stage').getBoundingClientRect(), pad = narrow.matches ? 16 : 32, whole = Math.min((room.width - pad) / w, (room.height - pad) / h);
  const at = narrow.matches && !['add', 'time'].includes(tab) && !player.playing && sel?.i != null && handles.find(x => x.point === 'at' && same(sel, idOf(x)));
  const k = at ? clamp(.3 * room.height / (at.size * at.unit * w), whole, Math.max(whole, room.width / w)) : whole, W = w * k, H = h * k;
  const push = (size, all_, c) => { const spare = Math.max(0, (size - all_) / 2); return clamp((.5 - c) * size, -spare, spare); }, x = at ? push(W, room.width, at.cx) : 0, y = at ? push(H, room.height, at.cy) : 0;
  const a = sheet.getBoundingClientRect();
  lies = { x: (room.width - W) / 2 + x, y: (room.height - H) / 2 + y, w: room.width, h: room.height };
  Object.assign(sheet.style, { width: `${W}px`, height: `${H}px`, transform: x || y ? `translate(${x}px, ${y}px)` : '', background: S.look?.ground || look().ground });
  const b = sheet.getBoundingClientRect(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (narrow.matches && !calm && a.width && Math.abs(a.width - b.width) + Math.hypot(a.x - b.x, a.y - b.y) > 4) sheet.animate([{ transform: `translate(${x + (a.x + a.right - b.x - b.right) / 2}px, ${y + (a.y + a.bottom - b.y - b.bottom) / 2}px) scale(${a.width / b.width})` }, {}], { duration: 240, easing: 'ease-out' });
  overlay();
}
new ResizeObserver(fit).observe($('stage'));

// ---------- things on the picture ----------
const CLOUDS = ['petals', 'motes', 'feathers', 'snow', 'rain', 'fireflies', 'stars', 'water'];                  // nothing to turn
const svg = (tag, props) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in props) e.setAttribute(k, props[k]); return e; };
function captionBox(c) {
  const { w, h } = info(S), size = c.size ?? 34, lines = (c.text || ' ').split('\n'), wide = Math.max(...lines.map(l => l.length)) * size * .44 + 20;
  const at = c.at || [.08, .93], x = at[0] * w - wide * { left: 0, center: .5, right: 1 }[c.align || 'left'];
  return { x: (x - 6) / w, y: (at[1] * h - size) / h, w: wide / w, h: (lines.length - 1) * size * (c.leading ?? 1.45) / h + size * 1.4 / h };
}
let grips = [];                                                        // what a finger can take hold of: { x, y, reach, start }. Without start it is the chosen thing itself
const finger = matchMedia('(pointer: coarse)').matches;
function overlay() {
  const o = $('over'), W = $('sheet').clientWidth, H = $('sheet').clientHeight;
  const grip = (node, x, y, reach, start) => { node.onpointerdown = start; grips.push({ x, y, reach, start }); o.append(node); };
  o.replaceChildren(); grips = [];
  o.setAttribute('viewBox', `0 0 ${W || 1} ${H || 1}`);
  o.style.display = player.playing ? 'none' : '';
  (S.caption || []).forEach((c, n) => {
    const b = captionBox(c), s = { caption: n };
    const p = { x: b.x * W, y: b.y * H, width: b.w * W, height: b.h * H }, more = finger ? Math.max(0, 36 - p.height) : 0;
    const hit = svg('rect', { ...p, y: p.y - more / 2, height: p.height + more, class: 'hit' });
    hit.onpointerdown = e => dragCaption(e, n); hit.pick = () => choose(s);
    o.append(hit, svg('rect', { ...p, class: 'ring' + (same(sel, s) ? ' on' : '') }));
  });
  const radius = h => clamp(h.size * h.unit * W, 15, W * .9);
  const spots = handles.filter(h => h.point === 'at' && S.actor[h.i]).sort((a, b) => b.size - a.size);
  for (const h of spots) {
    const on = same(sel, { i: h.i, j: h.j, n: h.n }), r = radius(h);
    const hit = svg('circle', { cx: h.cx * W, cy: h.cy * H, r, class: 'hit' });
    hit.onpointerdown = e => dragThing(e, h); hit.pick = () => choose(idOf(h));
    o.append(hit, svg('circle', { cx: h.cx * W, cy: h.cy * H, r, class: 'ring' + (on ? ' on' : all && sel?.i === h.i ? ' with' : '') }));
  }
  for (const h of handles) {
    if (!sel || sel.i !== h.i || !S.actor[h.i]) continue;
    if (h.point === 'at' && sel.j === h.j && sel.n === h.n) {
      const r = radius(h) * .7071, X = h.cx * W, Y = h.cy * H;
      grips.push({ x: X, y: Y, reach: Infinity });
      grip(svg('rect', { x: X + r - 6, y: Y + r - 6, width: 12, height: 12, class: 'knob' }), X + r, Y + r, 22, e => resize(e, h));
      if (!CLOUDS.includes(table(h).type)) {
        const far = radius(h) + 24, d = h.angle * Math.PI / 180, spot = s => [h.cx * W + s * far * Math.sin(d), h.cy * H - s * far * Math.cos(d)];
        if (!dragging) { const [x, y] = spot(1), X = lies.x + x, Y = lies.y + y; h.side = X > 8 && X < lies.w - 8 && Y > 8 && Y < lies.h - 8 ? 1 : -1; }      // on the other side when it would be out of reach
        const [x, y] = spot(h.side), [ex, ey] = [h.cx * W + (x - h.cx * W) * (far - 24) / far, h.cy * H + (y - h.cy * H) * (far - 24) / far];
        const turner = svg('circle', { cx: x, cy: y, r: 7, class: 'knob turn' });
        turner.append(svg('title', {})); turner.firstChild.textContent = say('Drag to turn. Hold Shift for steps of 15 degrees.');
        o.append(svg('line', { x1: ex, y1: ey, x2: x, y2: y, class: 'ring on' }));
        grip(turner, x, y, 22, e => rotate(e, h));
      }
    }
    if (h.point === 'at' && sel.j === h.j && sel.n === h.n) {
      for (const [bone, b] of Object.entries(h.bones || {})) {
        const joint = svg('circle', { cx: b[2] * W, cy: b[3] * H, r: 5, class: 'knob joint' });
        joint.append(svg('title', {})); joint.firstChild.textContent = say('Drag to move: #', words(bone, 'joint'));
        o.append(svg('line', { x1: b[0] * W, y1: b[1] * H, x2: b[2] * W, y2: b[3] * H, class: 'bone' }));
        grip(joint, b[2] * W, b[3] * H, 14, e => pull(e, h, bone));                                    // a body has a dozen of them, with 44 there would be no place left to move all of it
      }
    }
    if (h.point === 'tie' && h.j === 0) {
      const k = svg('circle', { cx: h.x * W, cy: h.y * H, r: 6, class: 'knob tie' });
      k.append(svg('title', {})); k.firstChild.textContent = say('Where the stems meet');
      grip(k, h.x * W, h.y * H, 22, e => dragThing(e, h));
    }
  }
  invite();
}
/* A handle is 12 px wide and a finger 44. So a finger near one takes hold of it, of the nearest if there are several, unless it is nearer to the middle of the thing itself.
   If it does not move, it meant what lies underneath. */
$('stage').addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || !sel || player.playing || e.target.matches('.knob')) return;
  const b = $('sheet').getBoundingClientRect(), far = g => Math.hypot(e.clientX - b.left - g.x, e.clientY - b.top - g.y);
  const near = grips.filter(g => far(g) <= g.reach).sort((p, q) => far(p) - far(q))[0], under = e.target;
  if (near?.start) { beneath = under; near.start(e); }
}, true);
let beneath = null;
function follow(e, move, done) {
  e.preventDefault(); e.stopPropagation();
  if (player.playing) stop();
  const box = $('sheet').getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, under = beneath;
  let moved = false;
  beneath = null; held = true;
  const go = ev => {
    if (ev.pointerId !== e.pointerId) return;
    const dx = (ev.clientX - x0) / box.width, dy = (ev.clientY - y0) / box.height;
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
    moved = dragging = true;
    document.body.classList.add('dragging');
    move(dx, dy, ev); overlay(); paint();
  };
  const end = ev => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    document.body.classList.remove('dragging');
    held = dragging = false;
    if (moved) { done?.(); changed({ panel: true }); } else if (ev.type === 'pointerup') under?.pick?.();
    fit();
  };
  addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
const idOf = h => ({ i: h.i, j: h.j, ...(h.n == null ? {} : { n: h.n }) });
const plus = (p, dx, dy) => [round(p[0] + dx), round(p[1] + dy), ...(p.length > 2 ? [p[2]] : [])];
function dragThing(e, h) {
  held = true; choose(idOf(h));
  const a = actor(h), whole = h.n == null && (h.point === 'tie' || (e.shiftKey && grouped(a))), first = copy(a);
  const mates = handles.filter(x => x.i === h.i).map(x => ({ x, from: { ...x } }));
  // `at` on the picture can differ from `at` in the piece while an event moves the thing, so steps are added to the piece
  const event = whole ? null : eventFor(h, 'at'), start = copy(event ? event.get() : get(h, 'at'));
  follow(e, (dx, dy) => {
    const wx = h.back[0] * dx + h.back[1] * dy, wy = h.back[2] * dx + h.back[3] * dy;
    for (const m of mates) if (whole ? h.point === 'at' || m.x.point === 'tie' : m.x === h) { m.x.x = m.from.x + dx; m.x.y = m.from.y + dy; m.x.cx = m.from.cx + dx; m.x.cy = m.from.cy + dy; }
    if (event) { event.set(plus(start, wx, wy)); return; }
    if (!whole) { const keep = all; all = false; set(h, 'at', plus(start, wx, wy)); all = keep; return; }
    if (h.point === 'at') {
      if (first.places) a.places = first.places.map(p => plus(p, wx, wy));
      if (first.each) a.each.forEach((x, n) => { if (first.each[n].at) x.at = plus(first.each[n].at, wx, wy); });
    }
    for (const k of ['tie', 'root']) if (first[k]?.length) a[k] = plus(first[k], wx, wy);
  });
}
function resize(e, h) {
  const W = $('sheet').clientWidth, event = eventFor(h, 'size'), first = h.size, r0 = first * h.unit * W;
  follow(e, (dx, dy) => {
    const v = round(clamp(first * Math.max(.05, (r0 * .7071 + (dx * W + dy * $('sheet').clientHeight) / 2) / (r0 * .7071)), small(table(h)) ? .01 : .2, 14));
    h.size = v; event ? event.set(v) : set(h, 'size', v);
  });
}
function rotate(e, h) {
  const box = $('sheet').getBoundingClientRect(), W = box.width, H = box.height, px = box.left + h.x * W, py = box.top + h.y * H;
  const event = eventFor(h, 'angle'), first = h.angle, from = { ...h };
  let last = Math.atan2(e.clientY - py, e.clientX - px), sum = 0;
  follow(e, (dx, dy, ev) => {
    const now = Math.atan2(ev.clientY - py, ev.clientX - px);
    sum += Math.atan2(Math.sin(now - last), Math.cos(now - last)); last = now;                            // counts on past a half turn
    let v = first + sum * 180 / Math.PI;
    v = ev.shiftKey ? Math.round(v / 15) * 15 : Math.round(v);
    if (!event) v = ((v + 180) % 360 + 360) % 360 - 180;
    const d = (v - first) * Math.PI / 180, ox = (from.cx - from.x) * W, oy = (from.cy - from.y) * H;
    h.angle = v; h.cx = h.x + (ox * Math.cos(d) - oy * Math.sin(d)) / W; h.cy = h.y + (ox * Math.sin(d) + oy * Math.cos(d)) / H;
    event ? event.set(v) : set(h, 'angle', v || undefined);
    tell(`${v}°`);
  });
}
/** A bone turns around its upper end. */
function pull(e, h, bone) {
  const box = $('sheet').getBoundingClientRect(), [x0, y0, , , sign] = h.bones[bone], px = box.left + x0 * box.width, py = box.top + y0 * box.height;
  const event = eventFor(h, 'pose'), [, , lo, hi] = kindDoc(table(h)).pose.keys[bone], first = event?.get()[bone] ?? inside(h, 'pose')[bone] ?? 0;
  let last = Math.atan2(e.clientY - py, e.clientX - px), sum = 0;
  follow(e, (dx, dy, ev) => {
    const next = Math.atan2(ev.clientY - py, ev.clientX - px);
    sum += Math.atan2(Math.sin(next - last), Math.cos(next - last)); last = next;
    const v = Math.round(clamp(first + sum * sign * 180 / Math.PI, lo, hi));
    posing = true;
    event ? event.set({ ...event.get(), [bone]: v }) : setIn(h, 'pose', bone, v || undefined);
    tell(`${words(bone, 'joint')} ${v}°`);
  }, () => { posing = false; });
}
function dragCaption(e, n) {
  held = true; choose({ caption: n });
  const c = S.caption[n], at = c.at || [.08, .93];
  follow(e, (dx, dy) => { c.at = [round(clamp(at[0] + dx, 0, 1), 3), round(clamp(at[1] + dy, 0, 1), 3)]; });
}
$('stage').addEventListener('pointerdown', e => { if (e.target === $('over') || e.target === $('stage')) choose(null); });

function choose(s) {
  if (same(s, sel)) return;
  remember(); sel = s; all = every = false; alone = ''; card = null;
  if (s) learned();
  if (s && tab === 'add') turnTo('look');                              // on a phone: what can be done with it
  inspector(); timeline(); held ? overlay() : fit();
}
/* Nothing on the picture shows that it can be touched. One line says so until somebody has done it once. */
const TOUCHED = 'asciiflora.touched';
let fresh = (() => { try { return !localStorage.getItem(TOUCHED); } catch { return true; } })();
function learned() { if (!fresh) return; fresh = false; try { localStorage.setItem(TOUCHED, '1'); } catch { /* then it is said again next time */ } }
function invite() {
  const on = fresh && !past.length && !player.playing && handles.length > 0 && things().length > 0;
  if (on === !$('tip').hidden) return;
  $('tip').hidden = !on; $('over').classList.toggle('shown', on);
  if (on) $('tip').textContent = say(finger ? 'Tap # to change it' : 'Click # to change it', things().some(s => table(s).type === 'flower') ? say('a flower') : the(speakers()[0]));
}
/** Choose a form from a list, and go to a moment that shows it. */
function visit(s) {
  choose(s);
  if (same(formAt(s, now), s)) return;
  const { before, after } = stageOf(s);
  stop(); go(before ? spanOf(before.e)[1] + .1 : from(after.e) - .05);
}

// ---------- fields ----------
function field(label, help, ...kids) { return el('div', { class: 'f' + (kids.length < 2 ? ' wide' : ''), title: help || '' }, label ? el('span', {}, label) : null, ...kids); }
/** A number that looks like text and can be typed all the same. put(number) takes it, or null when it was none. */
function number(label, v, put, shown = print) {
  const box = el('input', { type: 'text', class: 'num', inputmode: 'decimal', 'aria-label': label, value: shown(v), onfocus: () => { box.value = print(v, 3); mark(box); }, onblur: () => { box.value = shown(v); }, onchange: () => { const x = read(box.value); if (isFinite(x)) put(x); } });
  box.set = x => { v = x; box.value = document.activeElement === box ? print(x, 3) : shown(x); };
  return box;
}
/** change(v, finished). shown: how the number reads. hard: how far a number may go that is typed. Whoever types more gets the most there is, and no complaint. */
function slider(label, v, [lo, hi, step = .01, hard = [lo, hi]], change, help, shown) {
  const whole = Number.isInteger(step) && step >= 1, range = el('input', { type: 'range', min: String(lo), max: String(hi), step: String(step), 'aria-label': label });
  const num = number(say('#, value', label), v, x => { x = clamp(whole ? Math.round(x) : x, ...hard); range.value = x; num.set(x); change(x, true); }, shown);
  range.value = v;
  range.oninput = () => { num.set(+range.value); change(+range.value, false); };
  range.onchange = () => change(+range.value, true);
  return field(label, help, range, num);
}
/** choices: words of the engine, or [value, text]. place: whose words they are */
function pick(label, v, choices, change, help, place) {
  const s = el('select', { 'aria-label': label, onchange: () => change(s.value) }, choices.map(c => Array.isArray(c) ? el('option', { value: c[0] }, say(c[1])) : el('option', { value: c }, words(String(c), place))));
  s.value = v;
  return field(label, help, s);
}
function tick(label, v, change, help) { return el('label', { class: 'f wide', title: help || '' }, el('span', {}, label), el('input', { type: 'checkbox', checked: !!v, 'aria-label': label, onchange: e => change(e.target.checked) })); }
/** Two or three numbers that belong together. right(typed, before) puts them right */
function two(label, v, change, help, names = [say('start'), say('end')], right = x => x) {
  let now_ = v.map(x => round(x));
  const boxes = v.map((x, n) => number(`${label}, ${names[n] || n + 1}`, x, y => { now_ = right(now_.map((z, k) => k === n ? y : z), now_); boxes.forEach((b, k) => b.set(now_[k])); change([...now_]); }));
  return field(label, help, el('div', { class: 'pair' }, boxes));
}
const within = (lo, hi) => v => v.map(x => clamp(x, lo, hi));
/** From one second to another. When the end is typed before the start, or the start after the end, the other one comes along. */
const span = (label, v, change, help) => two(label, v, change, help, undefined, ([a, b], [a0, b0]) => {
  a = Math.max(0, a); b = Math.max(.2, b); const long = Math.max(.2, b0 - a0);
  return b > a ? [a, b] : a === a0 ? [round(Math.max(0, b - long)), b] : [a, round(a + long)];
});
function colours(label, stops, change, reset) {
  const boxes = stops.map((c, n) => el('input', { type: 'color', value: c, 'aria-label': `${label || say('What colour')}, ${say(stops.length === 1 ? 'colour' : n === 0 ? 'dark' : n === stops.length - 1 ? 'light' : 'middle')}`, oninput: () => change(boxes.map(b => b.value), false), onchange: () => change(boxes.map(b => b.value), true) }));
  return field(label, say('dark to light'), el('div', { class: 'colours' }, boxes, reset ? el('button', { class: 'b plain', title: say('Back to the colours of the palette'), 'aria-label': say('Back to the colours of the palette'), onclick: reset }, '×') : null));
}
const after = finished => changed({ commit: finished });

const RANGE = {
  angle: [-180, 180, 1], size: [.2, 8, .05], open: [0, 1], spin: [-180, 180, 1], bend: [-3, 3, .05], leaves: [0, 8, 1], leaf_size: [.3, 7, .05], stem_width: [.3, 3, .05], leaf_width: [.3, 3, .05],
  leaf_lift: [-1, 1.6, .05], shed: [0, 20, .1], visible: [0, 1], breeze: [0, 2, .05], lean: [-5, 5, .1], pairs: [4, 36, 1], width: [.05, 2], rest: [0, 1.4], breathe: [0, 1], tempo: [0, 1],
  yaw: [-180, 180, 1], pitch: [-90, 90, 1], count: [1, 40, 1], fall: [0, 2], drift: [0, 1], tail: [0, 3, .05], look: [-90, 90, 1], tilt: [-40, 40, 1], rings: [0, 8, 1], thickness: [.03, .4], seed: [1, 99, 1],
};
const MOTION = { sway: [0, 2, .05], jiggle: [0, .4, .01], nod: [0, 40, 1], turn: [0, 60, 1], float: [0, 1.5, .05], breathe: [0, .3, .01], speed: [.1, 4, .05] };
const moves = m => [...MOTION[m], kindDoc({ type: 'flower' }).motion.keys[m].slice(2)];                 // the last pair: what the engine allows
const HOW = { grow: 'grows', appear: 'surfaces, letter by letter', still: 'is simply there' }, EASE = ['soft', 'linear', 'snap', 'spring'];

// settings that change nothing at the moment
const USELESS = {
  card: v => ({ tarot: ['face', 'title', 'words', 'emblem', 'number'], playing: ['arcana', 'title', 'words', 'emblem', 'number'], theme: ['arcana', 'face'] })[v('deck')],
  cards: v => [...(v('arrange') === 'falling' ? [] : ['fall']), ...(v('arrange') === 'fan' ? [] : ['open']), ...(['falling', 'circle', 'wall'].includes(v('arrange')) ? [] : ['tumble']), ...(v('arrange') === 'wall' ? ['count'] : [])],
  figure: v => v('wings') === 'none' ? ['wing_size', 'spread', 'flap', 'lost'] : [],
};
const small = a => (a.size ?? 2) < .5;
/** From where to where the slider of a number goes. */
function rangeOf(a, k, v) {
  const d = kindDoc(a)[k], far = ([lo, hi, step = .01]) => [lo, hi, step, d?.limits || [Math.min(lo, lo * 3), hi * 3]];
  if (k === 'size') return far(small(a) ? [.01, 1] : RANGE.size);
  if (RANGE[k] && (k === 'yaw' || k === 'pitch' || k === 'angle' || !d?.limits)) return far(RANGE[k]);
  let [lo, hi] = d?.limits || [Math.min(0, v * 2), Math.max(1, v * 3)];
  if (hi - lo > 1000) [lo, hi] = [-360, 360];
  return far([lo, hi, d?.whole || hi - lo > 100 ? 1 : hi - lo > 10 ? .1 : .01]);
}
/** The lines of a theme card: a name with a bar of ten dots, a name with words, or one line of text. */
function lines(s) {
  const all_ = String(get(s, 'words')).split('\n').filter(x => x.trim()).slice(0, 5).map(x => {
    const [, name, value] = x.match(/^([^:]*):\s*(.+)$/) || [];
    return name === undefined ? { kind: 'line', name: x.trim() } : { kind: /^(\d|10)$/.test(value.trim()) ? 'bar' : 'words', name: name.trim(), value: value.trim() };
  });
  const save = () => set(s, 'words', all_.map(r => r.kind === 'line' ? r.name : `${r.name.replaceAll(':', '') || ' '}: ${r.value}`).join('\n'));
  const redo = () => { save(); changed({ panel: true }); };
  const box = (label, v, max, put) => el('input', { type: 'text', value: v, maxlength: String(max), 'aria-label': label, oninput: e => { put(e.target.value); save(); after(false); }, onchange: () => { save(); after(true); } });
  const out = all_.map((r, i) => {
    const at = say('line #', i + 1), kind = el('select', { 'aria-label': `${at}, ${say('kind')}`, onchange: e => { r.kind = e.target.value; r.value = r.kind === 'bar' ? '5' : r.kind === 'words' ? say('always') : undefined; redo(); } },
      [['bar', 'bar'], ['words', 'words'], ['line', 'one line']].map(([v, t]) => el('option', { value: v }, say(t))));
    kind.value = r.kind;
    const n = el('output', {}, r.value ?? '');
    const range = r.kind === 'bar' ? el('input', { type: 'range', min: '0', max: '10', step: '1', 'aria-label': `${at}, ${say('bar')}`, oninput: e => { r.value = n.textContent = e.target.value; save(); after(false); }, onchange: () => { save(); after(true); } }) : null;
    if (range) range.value = r.value;
    return el('div', { class: 'line' }, box(`${at}, ${say('name')}`, r.name, 40, v => { r.name = v; }), kind,
      el('button', { class: 'b', 'aria-label': say('Remove #', at), onclick: () => { all_.splice(i, 1); redo(); } }, '×'),
      r.kind === 'bar' ? el('div', { class: 'val' }, range, n) : r.kind === 'words' ? el('div', { class: 'val' }, box(`${at}, ${say('words')}`, r.value, 40, v => { r.value = v.trim() || '-'; })) : null);
  });
  if (all_.length < 5) out.push(el('button', { class: 'b', onclick: () => { all_.push({ kind: 'bar', name: say('our song'), value: '10' }); redo(); } }, say('Add a line')));
  return [el('div', { class: 'lines' }, el('span', {}, say('lines')), ...out)];
}
/** Rank and suit of a playing card. The engine reads them as words: queen of hearts. */
const RANKS = ['ace', 'king', 'queen', 'jack', 'ten', 'nine', 'eight', 'seven', 'six', 'five', 'four', 'three', 'two'], SUITS = ['hearts', 'diamonds', 'spades', 'clubs'];
function faces(v, change) {
  const [rank, suit] = String(v).toLowerCase().split(' of ');
  return [pick(say('rank'), rank, RANKS.map((r, n) => [r, n > 3 ? String(14 - n) : r]), r => change(`${r} of ${suit}`)), pick(say('suit'), suit, SUITS, x => change(`${rank} of ${x}`))];
}
/** The colours a kind of butterfly has in nature. */
const coat = kind => copy(D.collections.flatMap(c => c.things).find(x => x.make.kind_of === kind)?.make.colors);
const WINGS = { flap: 'flapping', beat: 'beats a second', stroke: 'swing', glide: 'gliding', bob: 'bobbing', roam: 'flies about', rest: 'folded at rest', breathe: 'breathing', tempo: 'breaths a second' };
const MANNERS = {
  'sits still': { flap: 0, roam: 0, glide: 0, breathe: 0 }, breathes: { flap: 0, roam: 0, glide: 0, breathe: .5, tempo: .22 }, flutters: { flap: .35, roam: 0, glide: .5, beat: 4, stroke: 70 },
  'flaps on the spot': { flap: 1, roam: 0, glide: 0, stroke: 110 }, 'flies about': { flap: 1, roam: 2, glide: .25, stroke: 100 }, 'glides like a big one': { flap: 1, roam: 1.5, glide: .65, beat: 1.6, stroke: 120 },
};
/** How some numbers read. */
const SHOWN = { open: v => v >= .995 ? say('fully') : v <= .005 ? say('closed') : say('#%', Math.round(v * 100)) };
/** Fields for these settings of the engine, as far as this kind of thing has them and they do something. */
function rest(s, keys) {
  const out = [], doc = kindDoc(table(s));
  for (const k of keys) {
    const d = doc[k];
    if (!d || k === 'habit' || d.keys || USELESS[table(s).type]?.(x => get(s, x)).includes(k)) continue;
    const v = get(s, k), go = x => { set(s, k, x); changed({ panel: k === 'alive' }); }, label = table(s).type === 'butterfly' && WINGS[k] ? say(WINGS[k]) : words(k, table(s).type), help = say(d.help);
    if (d.choices) out.push(pick(label, v, d.choices, x => { set(s, k, x); if (x === 'theme') inscribe(own(s).deck ? own(s) : table(s), table(s).type); changed({ panel: true }); }, help, k));
    else if (typeof d.default === 'boolean') out.push(tick(label, v, go, help));
    else if (typeof d.default === 'number') out.push(slider(label, v, rangeOf(table(s), k, v), (x, f) => { set(s, k, x); after(f); }, help, SHOWN[k]));
    else if (k === 'words' && table(s).type === 'card') out.push(...lines(s));
    else if (k === 'face' && table(s).type === 'card') out.push(...faces(v, x => { set(s, k, x); changed({ panel: true }); }));
    else if (typeof d.default === 'string') {
      const type = f => e => { set(s, k, e.target.value); after(f); }, tag = k === 'words' ? 'textarea' : 'input';
      out.push(field(label, help, el(tag, { ...(tag === 'input' ? { type: 'text', value: v } : {}), maxlength: '240', 'aria-label': label, oninput: type(false), onchange: type(true) }, ...(tag === 'textarea' ? [v] : []))));
    } else if (Array.isArray(d.default) && d.default.every(x => typeof x === 'number')) {
      const box = el('input', { type: 'text', value: v.join(', '), placeholder: say('automatic'), 'aria-label': label, onchange: () => {
        const n = box.value.split(/[ ,;]+/).filter(Boolean).map(Number);
        if (n.every(isFinite)) { set(s, k, n.length ? n : undefined); changed(); }
      } });
      out.push(field(label, help, box));
    }
  }
  return out;
}

// ---------- events ----------
const EVENTS = {
  flower: {
    closes: () => ({ open: .1 }), wilts: s => ({ open: .5, face: [.4, -.5, .7], colors: { [paintOf(s)]: palette() ? [palette().materials.body[0], palette().materials.body.at(-1)] : ['#4a4038', '#b8a898'] } }), 'loses petals': () => ({ shed: 5, ease: 'linear' }),
    'changes colour': s => ({ colors: { [paintOf(s)]: palette() ? [...palette().materials.petal_alt] : ['#1c3f8f', '#8fb0ff'] } }), 'looks away': () => ({ face: [.8, .2, .5] }),
  },
  butterfly: { 'starts to flap': () => ({ flap: 1 }), 'flies about': () => ({ roam: 2 }), settles: () => ({ flap: 0, roam: 0 }), 'closes its wings': () => ({ rest: 1.35, breathe: .05 }), 'opens its wings': () => ({ rest: .1, breathe: .1 }),
    'flies away': s => ({ at: [round(get(s, 'at')[0] + 3), 14, 2], flap: 1 }) },
  figure: {
    'raises an arm': s => ({ pose: { ...inside(s, 'pose'), arm_right: 110, elbow_right: 20 } }), 'looks up': () => ({ pose: { head_fwd: -35 } }), 'spreads its wings': () => ({ spread: 1.15, ease: 'spring' }), 'folds its wings': () => ({ spread: .1 }),
    'loses feathers': () => ({ lost: .7 }), 'falls down': s => ({ at: [get(s, 'at')[0], round(get(s, 'at')[1] - 9), get(s, 'at')[2] || 0], angle: 150 }),
  },
  card: { 'turns over': () => ({ flipped: 1 }), 'spins round': () => ({ flipped: 2 }) },
  cards: { 'closes': () => ({ open: .05 }) },
  moon: { wanes: () => ({ phase: .08 }), 'grows full': () => ({ phase: 1 }) },
  heartbeat: { 'beats harder': s => ({ amplitude: Math.min(3, round(get(s, 'amplitude') * 1.7)) }), 'goes flat': () => ({ amplitude: 0 }) },
  yinyang: { 'comes apart': () => ({ apart: 1.2, back: true }) },
  hourglass: { 'runs out': () => ({ run: 1, ease: 'linear' }), 'is turned over': s => ({ angle: get(s, 'angle') + 180 }) },
  compass: { 'needle swings': s => ({ needle: get(s, 'needle') + 140, ease: 'spring' }), 'goes round lost': s => ({ needle: get(s, 'needle') + 720 }), 'tips over': () => ({ pitch: -60, yaw: 30 }) },
  swan: { 'opens its wings': () => ({ wings: 1 }), bows: () => ({ neck: .3, bow: .9 }) },
  water: { 'gets rough': () => ({ waves: .8 }), 'calms down': () => ({ waves: .04 }) },
  snow: { 'stays on the ground': () => ({ settled: 2.4, ease: 'linear' }) },
  any: { shivers: () => ({ motion: { jiggle: .12 }, back: true }), grows: s => ({ size: round(get(s, 'size') * 1.3), ease: 'spring' }), 'moves over': s => { const p = get(s, 'at'); return { at: [round(p[0] + (p[0] > 0 ? -2 : 2)), p[1], p[2] || 0] }; }, 'turns round': s => 'yaw' in kindDoc(table(s)) ? { yaw: get(s, 'yaw') + 360 } : { angle: get(s, 'angle') + 360 }, dissolves: () => ({ visible: 0 }) },
};
const OWN = ['time', 'back', 'ease'];
function saying(e) {
  if (e.into) return say('turns into #', words(called(e.into)));
  const k = Object.keys(e).filter(x => !OWN.includes(x));
  if (k.includes('face') && k.includes('open')) return say('wilts');
  const one = { open: v => v < .5 ? 'closes' : 'opens', shed: () => 'loses petals', visible: v => v < .5 ? 'dissolves' : 'comes back', size: () => 'changes size', angle: v => Math.abs(v) > 180 ? 'turns round' : 'leans over', at: () => 'moves over', colors: () => 'changes colour', face: () => 'turns', look: () => 'turns its head', motion: v => v.jiggle ? 'shivers' : 'moves differently', pose: () => 'strikes a pose', flipped: () => 'turns over', needle: () => 'its needle swings', yaw: () => 'turns', apart: () => 'comes apart', phase: () => 'changes phase', amplitude: () => 'beats differently' };
  return k.map(x => say(one[x]?.(e[x]) || x.replaceAll('_', ' '))).slice(0, 2).join(', ') || say('nothing yet');
}
/** The first quiet moment after everything that happens to this form. */
function freeFrom(s) {
  const { before, events } = stageOf(s);
  return round(Math.max(0, before ? spanOf(before.e)[1] : enterOf(s)[1], ...events.map(x => spanOf(x.e)[1])) + .8, 1);
}
/** Puts an event into the list. What comes after this form moves back to make room. */
function insert(s, e) {
  const { after } = stageOf(s), list = thenOf(s, true);
  if (after) later(list, from(after.e), e.time[1] + .6 - from(after.e));
  list.push(e);
  makeRoom(list);
}
const later = (list, t, by) => { if (by > 0) for (const e of list) if (from(e) >= t) e.time = Array.isArray(e.time) ? e.time.map(v => round(v + by, 2)) : round(e.time + by, 2); };
function makeRoom(list) {
  const end = Math.max(...list.map(e => spanOf(e)[1])) + 1.8;
  if (end > info(S).seconds) section('piece').seconds = Math.min(30, Math.ceil(end));
  if (end > 31.8) tell(say('This is longer than the 30 seconds a piece can last. Shorten some events.'), true);
}
/** Moves or stretches event n. An event stays with its form, and a change pushes what follows it. */
function retime(s, n, [a, b]) {
  const list = thenOf(s, true), e = list[n], t = from(e), long = Math.max(.2, b - a);
  if (e.into) {
    const others = list.filter(x => x !== e), before = others.filter(x => from(x) < t), after = others.filter(x => from(x) >= t);
    a = Math.max(a, 0, ...before.map(x => x.into ? spanOf(x)[1] : from(x) + .1)); b = a + long;
    if (after.length) { const first = Math.min(...after.map(from)); later(after, first, b - first); }
  } else {
    const c = changesOf(s), prev = c.filter(x => from(x.e) <= t).at(-1), next = c.find(x => from(x.e) > t);
    a = Math.max(a, prev ? spanOf(prev.e)[1] : 0); if (next) a = Math.min(a, from(next.e) - .1); b = a + long;
  }
  e.time = [round(a), round(b)];
  makeRoom(list);
}
// things that fill the frame or stand on the ground keep their own place, everything else appears where the old thing was
const PLACED = ['fern', 'branch', 'vase', 'water', 'snow', 'rain', 'stars', 'cards'];
const target = make => { const { enter, at, ...into } = dress(copy(make)); return at && (PLACED.includes(make.type) || make.size >= 3.2) ? { ...into, at } : into; };
function addChange(s, make) {
  const start = freeFrom(s);
  insert(s, { time: [start, round(start + 2, 1)], into: target(make) });
  const n = thenOf(s).length - 1;
  sel = { i: s.i, j: s.j, n };
  now = round(Math.min(start + 2.1, info(S).seconds - .2), 2);
  changed({ panel: true }); clock();
}
/** Takes a change back, and with it what happened to the new thing. */
function undoChange(s) {
  const gone = new Set([s.n, ...stageOf(s).events.map(x => x.n)]), list = thenOf(s, true), stay = list.filter((_, n) => !gone.has(n));
  list.splice(0, list.length, ...stay);
  sel = { i: s.i, j: s.j }; handles = []; changed({ panel: true });
}
/** Every collection as a bar that opens and closes. */
const shelf = (act, first, can = () => true) => D.collections.map(c => {
  const list = c.things.filter(x => can(x.make));
  return el('details', { name: first, open: c === D.collections[0] }, el('summary', { title: say(c.note) }, say(c.title), el('small', {}, String(list.length))), tiles(list, x => act(x.make)));
});
const thumb = x => x.file ? el('img', { src: `${ROOT}media/things/${x.file}.webp`, alt: '', loading: 'lazy' }) : el('i', {});
const tiles = (list, act, now_) => el('div', { class: 'things' }, list.map(x => el('button', { type: 'button', title: say(x.label), ...(now_ ? { 'aria-pressed': String(x === now_) } : {}), onclick: () => act(x) }, thumb(x), say(x.label))));
/** A window with things to choose from. */
function choice(title, ...content) {
  const box = $('box');
  box.className = ''; box.replaceChildren(el('h2', {}, title), ...content, el('button', { class: 'b', onclick: () => box.close() }, say('Close')));
  box.showModal();
}
const chooseForm = (title, act) => choice(title, el('div', { class: 'shelf' }, shelf(make => { $('box').close(); act(make); }, 'forms', m => !m.each)));
let card = null, every = false;                                       // the event that lies open, and whether all kinds of events are shown
function addEvent(s, make) {
  const start = freeFrom(s), e = { time: [start, round(start + 1.6, 1)], ...make(s) };
  if (e.shed) e.time[1] = round(start + 4, 1);
  insert(s, e); card = thenOf(s).length - 1;
  now = round(Math.min(e.time[1] - (e.back ? .8 : 0), info(S).seconds - 1.5), 2);
  changed({ panel: true }); clock();
}
/** What happens to it afterwards. Four of the things that can happen are there at once. */
function story(s, stage) {
  const can = Object.entries({ ...(EVENTS[table(s).type] || {}), ...EVENTS.any }), next = stage.after;
  return ask('time', 'And then', stage.events.map(x => eventCard(s, x.n)),
    el('div', { class: 'chips' }, (every ? can : can.slice(0, 4)).map(([label, make]) => chip(`+ ${say(label)}`, null, () => addEvent(s, make))), every ? null : chip(say('more'), null, () => { every = true; inspector(); })),
    next ? el('div', {}, link(say('# at # s', up(saying(next.e)), print(from(next.e))), () => visit({ i: s.i, j: s.j, n: next.n }))) : null,
    el('button', { class: 'b turns', onclick: () => chooseForm(up(say('Turn # into', the(s))), make => addChange(s, make)) }, say(next ? 'Turn into something else before that' : 'Turn into something else')));
}
function eventCard(s, n) {
  const list = thenOf(s), e = list[n], doc = kindDoc(table(s));
  const edit = (f, fin) => { f(thenOf(s, true)[n]); after(fin); };
  const time = spanOf(e), rows = [];
  for (const [k, v] of Object.entries(e)) {
    if (OWN.includes(k)) continue;
    if (k === 'colors') for (const [m, stops] of Object.entries(v)) rows.push(colours(words(m), stops, (c, f) => edit(x => { x.colors[m] = c; }, f)));
    else if (k === 'motion' || k === 'shape') for (const [m, x] of Object.entries(v)) { const box = k === 'motion' ? moves(m) : shapeRange(m); if (typeof x === 'number') rows.push(slider(words(m, k), x, box, (y, f) => edit(q => { q[k][m] = y; }, f))); }
    else if (k === 'pose') for (const [m, [, help, lo, hi]] of Object.entries(doc.pose.keys)) { if (m in v) rows.push(slider(words(m, 'pose'), v[m], [lo, hi, 1], (y, f) => edit(q => { q.pose[m] = y; }, f), help && say(help))); }
    else if (typeof v === 'number') rows.push(slider(words(k, table(s).type), v, k === 'angle' || k === 'yaw' ? [-360, 360, 1] : rangeOf(table(s), k, v), (x, f) => edit(q => { q[k] = x; }, f), doc[k] && say(doc[k].help), SHOWN[k]));
    else if (Array.isArray(v)) rows.push(two(words(k, table(s).type), v, x => edit(q => { q[k] = x; }, true), doc[k] && say(doc[k].help), ['x', 'y', 'z']));
  }
  const d = el('details', { class: 'event', open: n === card }, el('summary', {}, saying(e), el('small', {}, say('# s', time.map(v => print(v, 1)).join('–')))), el('div', { class: 'body' },
    span(say('seconds'), time, v => { retime(s, n, v); changed({ panel: true }); }, say('start and end')), rows,
    pick(say('manner'), e.ease || ('shed' in e ? 'linear' : 'soft'), EASE, v => edit(q => { q.ease = v; }, true)),
    tick(say('and back'), e.back, v => edit(q => { v ? q.back = true : delete q.back; }, true), say('returns to where it was within the time')),
    el('div', {}, link(say('Remove this event'), () => { thenOf(s, true).splice(n, 1); card = null; changed({ panel: true }); }))));
  d.ontoggle = () => { if (d.open) card = n; else if (card === n) card = null; };
  return d;
}

// ---------- what it says ----------
/* The words of a thing are the letters its largest surface is set in: 'text:…'. They can be written down with the thing, with its group or with the whole scene, and the nearest place counts.
   Nobody should have to know that, so a sentence is followed by what it says: whoever says the same goes on saying the same. */
const spoken = v => typeof v === 'string' && v.startsWith('text:') ? v.slice(5).trim().replace(/ \.$/, '') : '';                  // the dot that stands alone only keeps one repetition from the next
const alike = (a, b) => a === b || !!spoken(a) && spoken(a) === spoken(b);
const voiceOf = s => table(s).type === 'figure' && !spoken(inside(s, 'glyphs').skin) ? 'cloth' : paintOf(s);
const letters = (h, m) => h === S ? S.glyphs?.materials?.[m] : h.glyphs?.[m];
const lettersOf = s => inside(s, 'glyphs')[voiceOf(s)] ?? letters(S, voiceOf(s)) ?? option('glyphs', 'set');
const wordsOf = s => spoken(lettersOf(s));
/** Who says the sentence of a scene: the flowers, and what else is made of petals. Without any, whatever is large enough. */
function speakers() {
  const every = forms(), petals = every.filter(s => table(s).type === 'flower' || voiceOf(s) === 'petal'), large = every.filter(s => !CLOUDS.includes(table(s).type));
  return petals.length ? petals : large.length ? large : every;
}
/** The sentence of the scene: what most of them say, or '' */
function sentence(list = speakers()) {
  const said = new Map();
  for (const t of list.map(wordsOf)) if (t) said.set(t, (said.get(t) || 0) + 1);
  return [...said].reduce((a, b) => b[1] > a[1] ? b : a, ['', 0])[0];
}
/** Where these things have their letters from: { h: who holds them, m: the material, next: who would be asked without them } */
function places(list) {
  const out = [];
  for (const s of list) {
    const m = voiceOf(s), a = actor(s), chain = s.n == null ? [own(s), a, S] : [(own(s).then || a.then)[s.n].into, S], k = chain.findIndex(h => h === S || letters(h, m) != null);
    if (!out.some(p => p.h === chain[k] && p.m === m)) out.push({ h: chain[k], m, next: chain.slice(k + 1) });
  }
  return out.sort((p, q) => p.next.length - q.next.length);              // the scene first, then nobody has to repeat it
}
function put({ h, m, next }, v) {
  const box = { ...(h === S ? S.glyphs?.materials : h.glyphs) }, below = next.map(x => letters(x, m)).find(x => x != null) ?? option('glyphs', 'set');
  alike(v, below) ? delete box[m] : box[m] = v;
  const some = Object.keys(box).length;
  if (h !== S) some ? h.glyphs = box : delete h.glyphs;
  else if (some) section('glyphs').materials = box;
  else if (S.glyphs) delete S.glyphs.materials;
}
/** Titles, lines and sentences that came with an example or with a piece from a form. They leave together, unless somebody has changed one by hand. */
const GIVEN = (() => {
  const all_ = [...D.presets.flatMap(p => [p.state, p.raw]).map(s => ({ title: s.piece.title, caption: s.caption || [], says: s.glyphs?.materials?.petal || s.actor[0].glyphs?.petal })), ...D.given];
  return { titles: new Set(all_.map(g => g.title)), lines: new Set(all_.flatMap(g => g.caption.map(c => JSON.stringify(c)))), words: new Set(all_.map(g => spoken(g.says))) };
})();
const NUMBERS = 'no one two three four five six seven eight nine ten eleven twelve'.split(' '), num = n => say(NUMBERS[n] || String(n));
const allOf = n => n === 2 ? say('both') : n < NUMBERS.length ? say(`all ${NUMBERS[n]}`) : say('all #', n), the = s => /^(an?|the) /.test(name(s)) ? name(s) : say('the #', name(s));
let alone = '';                                                        // 'one' or 'group': the chosen thing, or its whole group, is getting words of its own
/** Gives new letters to one thing, or to its group. */
function tellOne(s, v) {
  const keep = all, m = voiceOf(s);
  all = alone === 'group'; setIn(s, 'glyphs', m, undefined); if (!alike(lettersOf(s), v)) setIn(s, 'glyphs', m, v); all = keep;
}
const sayToo = (list, text) => places(list.filter(x => wordsOf(x) !== text)).forEach(p => put(p, `text:${text} `));
/** All of them say the same again: what the others say or, when they say nothing, what this one says. */
function together(s) {
  const mine = wordsOf(s), theirs = sentence(speakers().filter(x => x.i !== s.i || x.n !== s.n || alone !== 'group' && x.j !== s.j));
  if (theirs && theirs !== mine) tellOne(s, `text:${theirs} `); else if (mine && !theirs) sayToo(speakers(), mine);
  alone = ''; changed({ panel: true });
}
const mark = f => f.setSelectionRange(0, f.value.length);              // select() does nothing on some iPhones
/** The first question of the panel. s: what is chosen, or null for the whole scene. */
function says(s) {
  const main = sentence(), crew = speakers(), text = s ? wordsOf(s) : main, has = (list, x) => list.some(y => same(x, y)), plain = option('glyphs', 'set');
  const choir = alone ? [s] : text ? forms().filter(x => wordsOf(x) === text) : !s || !main && has(crew, s) ? crew : [s];                 // everybody whose words change here
  const n = choir.length, total = crew.length + choir.filter(x => !has(crew, x)).length, scenes = !alone && text === main && (text || !s || has(crew, s)), one = alone || n === 1 && !scenes;
  const spots = one ? [] : places(choir), group = s && s.n == null ? count(actor(s)) : 1, others = s && choir.some(x => x.i !== s.i || x.n !== s.n || !all && x.j !== s.j);
  if (scenes && !text && !spots.some(p => p.h === S && p.m === 'petal')) spots.unshift({ h: S, m: 'petal', next: [] });                  // flowers that come later say it too
  const was = one ? [lettersOf(s)] : spots.map(p => letters(p.h, p.m)), turn = f => one ? tellOne(s, f(was[0]) ?? plain) : spots.forEach((p, k) => put(p, f(was[k]) ?? plain));      // was: the letters before anybody typed
  const write = v => turn(v ? () => v : w => spoken(w) ? plain : w), restore = () => turn(w => w);
  const title = S.piece?.title, follows = scenes && (!title || GIVEN.titles.has(title) || title === titled(text)), lines = S.caption || [], lent = scenes ? lines.filter(c => GIVEN.lines.has(JSON.stringify(c))) : [];
  const who = el('p', { class: 'hint' }), gone = el('p', { class: 'hint' }), clean = () => field.value.replace(/\s+/g, ' ').trim();
  let whole = false;                                                   // the sentence of an example is there to be written over, so it is selected. At once: a moment later that would swallow the first letters
  const field = el('textarea', { 'aria-label': say('What it says'), rows: 2, maxlength: '600', placeholder: say('your own words'), onchange: remember, onfocus: () => { whole = GIVEN.words.has(clean()); if (whole) mark(field); }, onclick: () => { if (whole && field.selectionStart === field.selectionEnd) mark(field); whole = false; }, oninput: () => {
    whole = false;
    const t = clean(), other = !!t && t !== text;
    t === text ? restore() : write(t && `text:${t} `);
    if (follows) { section('piece').title = other ? titled(t) : title; $('title').value = S.piece.title || ''; }
    if (lent.length) {                                                 // as in the forms: the line on the picture belonged to the old sentence
      $('rows').style.minHeight ||= `${$('rows').offsetHeight}px`;     // the timeline loses a row. The picture stays where it is while somebody types
      const stay = other ? lines.filter(c => !lent.includes(c)) : lines;
      S.caption = stay.length ? stay : undefined;                      // not delete: taken back, the piece shall be the same to the letter
      gone.replaceChildren(...(other ? [say('# left with the old words.', lent.map(c => `“${c.text.split('\n')[0]}”`).join(` ${say('and')} `)), ' ', link(say('Put it back'), () => { lent.forEach(c => GIVEN.lines.delete(JSON.stringify(c))); S.caption = lines; changed({ panel: true }); })] : []));
      document.querySelector('.panel .onit')?.replaceWith(onPicture());
    }
    hear(t); after(false);
  } }, text);
  const write_ = () => { const f = $('panel').querySelector('.says textarea'); f.focus(); mark(f); }, own_ = () => { alone = all && group > 1 ? 'group' : 'one'; inspector(); write_(); };
  const how = s ? pick(say('drawn with'), text ? 'text' : lettersOf(s), [['text', 'words'], ...sets([plain, lettersOf(s)])], v => {
    if (v !== 'text') { write(v); alone = ''; changed({ panel: true }); } else if (main && !text) together(s); else { inspector(); write_(); }
  }, say('words, or a set of characters')) : null;
  /** Says whose words these are, before anybody has to find out. */
  function hear(t) {
    if (how) how.querySelector('select').value = t ? 'text' : lettersOf(s);
    const some = n < total ? say('# of #', num(n), num(total)) : n > 1 ? allOf(n) : the(choir[0]), these = alone === 'group' ? group : 1, crowd = main ? these + forms().filter(x => wordsOf(x) === main && !(x.i === s?.i && x.n === s.n && (these > 1 || x.j === s.j))).length : total;
    who.replaceChildren(...(
      !s ? [say(!t ? '# will be made of it, and so will every flower you add.' : n > 1 ? '# say this, and so does every flower you add.' : '# says this, and so does every flower you add.', up(some)), ' ', t && n < total ? link(say('Let all say it'), () => { sayToo(crew, t); changed({ panel: true }); }) : '']
      : n > 1 ? [say(t ? '# say this.' : '# will be made of it.', up(some)), ' ', others ? link(all && group > 1 ? say('Only these #', num(group)) : say('Only this one'), own_) : '']
      : alone || t && total > 1 ? [these > 1 ? say(t ? 'Only these # say this.' : 'Only these # will say it.', num(group)) : say(t ? 'Only this one says this.' : 'Only this one will say it.'), ' ', link(up(allOf(Math.max(2, crowd))), () => together(s))]
      : !t && main ? [link(say('Say what the others say'), () => together(s))] : []));
  }
  hear(text);
  return el('section', { class: 'q says', 'data-tab': 'words' }, el('h2', {}, say('What it says')), field, who, gone, how, s ? null : onPicture());
}

// ---------- the panel ----------
/* It asks five questions: what it says, how it looks, what colour, how it moves, and then. Everything else the engine offers waits under one fold, nothing is left out.
   On a phone the same parts are spread over tabs: each knows its own (tab). */
const paintOf = s => ['flower', 'petals'].includes(table(s).type) ? get(s, 'material') : D.paints[table(s).type][0];
const shapeRange = m => { const d = D.shape[m]; return [d.low ?? 0, d.high ?? 1, Number.isInteger(d.default) && m !== 'heart' ? 1 : .01]; };
const link = (text, onclick) => el('button', { type: 'button', class: 'link', onclick }, text);
const ask = (tab, title, ...kids) => el('section', { class: 'q', 'data-tab': tab }, title ? el('h2', {}, say(title)) : null, kids);

/** Fills a box anew. Whoever uses the keyboard stays where they were. */
function anew(box, kids) {
  const on = box.contains(document.activeElement) && document.activeElement, key = e => e.getAttribute('aria-label') || e.textContent, like = k => [...box.querySelectorAll(on.tagName)].filter(e => key(e) === k), k = on && key(on), n = on && like(k).indexOf(on);
  box.replaceChildren(...kids);
  if (on) like(k)[n]?.focus({ preventScroll: true });
}
function inspector() {
  const p = $('panel'), y = p.parentElement.scrollTop;
  anew(p, !sel ? scenePanel() : sel.caption != null ? captionPanel(sel.caption) : sel.scroll ? scrollPanel() : thingPanel(sel));
  p.parentElement.scrollTop = y;
}
/** Name of what is chosen, what one can do with it, and the way back to the whole picture. */
const top = (title, ...kids) => el('header', { 'data-tab': 'look colour time' }, el('div', {}, el('h2', {}, up(title)), kids, el('button', { type: 'button', class: 'shut', title: say('Back to the whole picture'), 'aria-label': say('Back to the whole picture'), onclick: () => choose(null) }, '×')));

const OPENED = 'asciiflora.open', opened = new Set((() => { try { return JSON.parse(localStorage.getItem(OPENED)) || []; } catch { return []; } })());
/** Something that is closed at first. This device remembers what somebody has opened. */
function fold(title, ...kids) {
  const d = el('details', { open: opened.has(title) }, el('summary', {}, say(title)), el('div', { class: 'body' }, kids));
  d.ontoggle = () => { d.open ? opened.add(title) : opened.delete(title); try { localStorage.setItem(OPENED, JSON.stringify([...opened])); } catch { /* then it is closed again next time */ } };
  return d;
}
/** All that is not one of the questions, under one fold. parts: [tab, title, settings]. A phone has one such fold in every tab that needs it. */
function fine(parts) {
  parts = parts.filter(([, , kids]) => kids.flat(9).some(Boolean));
  const tabs = narrow.matches ? ['look', 'colour', 'time'].map(t => [t, parts.filter(p => p[0] === t)]).filter(([, l]) => l.length) : [['', parts]];
  return tabs.map(([t, l]) => { const d = fold('Fine tuning', l.length === 1 ? l[0][2] : l.map(([, title, kids]) => fold(title, kids))); d.classList.add('fine'); d.dataset.tab = t; return d; });
}

/* What one sees first of every kind of thing, besides its size. The rest is under the fold. */
const FIRST = {
  flower: ['open'], butterfly: ['rest'], fern: ['lean'], leaf: ['width'], branch: ['leaves'], vase: ['form'], petals: ['count'], motes: ['count'], feathers: ['count'], stars: ['count'], fireflies: ['count', 'flash'], snow: ['count', 'settled'], rain: ['count'],
  card: ['face', 'title', 'words', 'emblem', 'number'], cards: ['count', 'open'], figure: ['wings', 'spread', 'clothes'], moon: ['phase'], sun: ['rays'], heartbeat: ['rate', 'amplitude'], yinyang: ['apart'], hourglass: ['run'], compass: ['needle', 'letters'], water: ['glitter'], boat: ['words'], swan: ['wings', 'bow'],
};
/* How clouds move is a number of their own. Everything else has a word for it; the numbers are those of the table in AGENTS.md. */
const DRIFTS = ['fall', 'slant', 'drift', 'tumble', 'wander', 'twinkle', 'waves'];
const MOODS = { still: { alive: false }, calm: {}, lively: { motion: { jiggle: .08, speed: 1.3 } }, nervous: { motion: { jiggle: .12, speed: 2 } }, dreamy: { motion: { float: .25, turn: 8, speed: .5 } } };
const RIGID = { ...MOODS, still: {}, calm: { motion: { sway: .3, breathe: .02, speed: .6 } } };      // no wind moves these by itself
const moods = s => ['vase', 'moon', 'card'].includes(table(s).type) ? RIGID : MOODS;
/** Which word fits what it does now, or undefined when somebody has set the numbers by hand. */
function moodOf(s) {
  if (table(s).type === 'butterfly') { const v = k => get(s, k); return !v('flap') ? v('breathe') || v('roam') ? 'breathes' : 'sits still' : v('roam') ? v('glide') >= .5 ? 'glides like a big one' : 'flies about' : v('flap') < .6 ? 'flutters' : 'flaps on the spot'; }
  const now_ = inside(s, 'motion'), eq = m => Object.keys({ ...m, ...now_ }).every(k => (m[k] ?? (k === 'speed' ? 1 : 0)) === (now_[k] ?? (k === 'speed' ? 1 : 0)));
  return Object.entries(moods(s)).find(([, m]) => (m.alive ?? true) === get(s, 'alive') && eq(m.motion || {}))?.[0];
}
function feel(s, word) {
  if (table(s).type === 'butterfly') for (const [k, v] of Object.entries(MANNERS[word])) set(s, k, v);
  else { const m = moods(s)[word]; set(s, 'alive', m.alive ?? (get({ ...s }, 'alive') ? undefined : true)); set(s, 'motion', m.motion ? { ...m.motion } : Object.keys(inside(s, 'motion')).length ? {} : undefined); }
  changed({ panel: true });
}
const chip = (label, on, act, title = '') => el('button', { type: 'button', ...(on == null ? {} : { 'aria-pressed': String(on) }), title, onclick: act }, label);

/** What it is, with its picture. A tap shows the others of its kind. */
function kind(s) {
  const a = become(s) || { ...actor(s), ...own(s) }, now_ = itemOf(a), known = now_ && (a.type !== 'flower' || now_.make.species === called(a)), one = grouped(actor(s)) && !all && !become(s);
  const others = [...D.collections.flatMap(c => c.things).filter(x => x.make.type === a.type && !x.make.each), ...Object.keys(a.type === 'flower' && S.species || {}).map(k => ({ label: words(k), make: { type: 'flower', species: k } }))];
  const take = ({ make }) => {
    $('box').close();
    for (const k of new Set([...Object.keys(now_?.make || {}), ...Object.keys(make)])) if (!FREE.includes(k)) set(s, k, copy(make[k]) ?? (one ? fallback(a, k) : undefined));
    if (a.type === 'butterfly' && !palette()) set(s, 'colors', coat(make.kind_of));
    changed({ panel: true });
  };
  const face = [thumb(known ? now_ : {}), el('span', {}, name(s))];
  return others.length < 2 ? el('div', { class: 'kind' }, face) : el('button', { type: 'button', class: 'kind', onclick: () => choice(say('Choose another'), tiles(others, take, known && now_)) }, face, el('small', {}, say('change')));
}

function thingPanel(s) {
  const a = table(s), doc = kindDoc(a), form = become(s), n = form ? 1 : count(a), flower = a.type === 'flower', main = paintOf(s), size = (eventFor(s, 'size') ? null : handles.find(h => h.i === s.i && h.j === s.j && h.n === s.n && h.point === 'at')?.size) ?? get(s, 'size');
  const paint = (m, label) => { const mine = inside(s, 'colors')[m]; return colours(label ?? words(m === main ? (flower ? 'petals' : m) : m), mine || stopsOf(m), (c, f) => { setIn(s, 'colors', m, c); after(f); }, mine ? () => { setIn(s, 'colors', m, undefined); changed({ panel: true }); } : null); };
  const used = new Set(['at', 'size', 'enter', 'entrance', 'habit', 'motion', 'pose', 'shape', 'species', 'kind_of']), some = (...keys) => { keys = keys.flat().filter(k => k in doc && !used.has(k)); keys.forEach(k => used.add(k)); return rest(s, keys); };      // what has been asked for once does not come again
  const motion = inside(s, 'motion'), entrance = get(s, 'entrance'), mode = entrance === 'auto' ? doc.habit.default : entrance, face = flower ? get(s, 'face') : null, stage = stageOf(s), poses = doc.pose?.keys, many = all && n > 1, cloud = CLOUDS.includes(a.type), stem = flower && get(s, 'stem') !== 'none';
  const bar = top(name(s), form ? null : link(say('Duplicate'), () => duplicate(s)), link(say(form ? 'Undo the change' : 'Delete'), () => remove(s)));
  if (n > 1) bar.append(el('div', { class: 'either', role: 'group', 'aria-label': say('What the settings below change') }, [say('Only this one'), up(allOf(n))].map((t, k) => el('button', { type: 'button', 'aria-pressed': String(all === !!k), onclick: () => { all = !!k; inspector(); overlay(); } }, t))));
  const nature = a.type === 'butterfly' && palette() && coat(get(s, 'kind_of')), others = (flower ? ['core', 'stem', 'leaf'] : D.paints[a.type].slice(1)).filter(m => m !== main);
  const looks_ = [kind(s), slider(say('size'), size, rangeOf(a, 'size'), (v, f) => { set(s, 'size', v); after(f); }), some(FIRST[a.type] || [])], drifts = cloud ? some(DRIFTS) : [];
  return [
    says(s), bar,
    form ? becoming(s) : null,
    ask('look', many ? 'How they look' : 'How it looks', looks_),
    ask('colour', 'What colour', paint(main, ''), nature ? el('div', {}, link(say('Colours from nature'), () => { set(s, 'colors', nature); changed({ panel: true }); })) : null),
    cloud && !drifts.length ? null : ask('time', many ? 'How they move' : 'How it moves', cloud ? drifts : el('div', { class: 'chips' }, Object.keys(a.type === 'butterfly' ? MANNERS : moods(s)).map(w => chip(say(w), moodOf(s) === w, () => feel(s, w))))),
    story(s, stage),
    ...fine([
      ['look', 'Place and shape', [cloud ? null : some('angle'), face ? field(say('looks to'), say('Drag the dot. The middle looks straight at you.'), facePad(face, (v, f) => { set(s, 'face', v); after(f); })) : null, used.add('face') && null,
        slider(say('nearer'), get(s, 'at')[2] || 0, [-5, 5, .1], (v, f) => { const q = get(s, 'at'); set(s, 'at', [q[0], q[1], v]); after(f); }, say('towards you, or behind the others')),
        flower ? tick(say('stem'), stem, v => { set(s, 'stem', v ? 'auto' : 'none'); changed({ panel: true }); }, say('finds its own way up from below the picture')) : null, used.add('stem') && null, stem ? some('leaves', 'leaf_size', 'bend') : null,
        flower ? null : some(Object.keys(doc).filter(k => !D.common.includes(k) && !Array.isArray(doc[k].default) && k !== 'material' && !(a.type === 'butterfly' && k in WINGS)))]],
      ['look', 'Pose', poses ? [el('p', { class: 'hint' }, say('You can also drag the joints on the picture.')), Object.entries(poses).map(([k, [d, help, lo, hi]]) => slider(words(k, 'pose'), inside(s, 'pose')[k] ?? d, [lo, hi, 1], (v, f) => { setIn(s, 'pose', k, v || undefined); after(f); }, help && say(help))),
        el('button', { class: 'b', onclick: () => { set(s, 'pose', undefined); changed({ panel: true }); } }, say('Back to the stance'))] : []],
      ['time', 'Arrival', form ? [] : [pick(say('it'), mode, Object.entries(HOW), v => { set(s, 'entrance', v); changed({ panel: true }); }),
        mode === 'still' ? null : span(say('seconds'), enterOf(s), v => { set(s, 'enter', v); changed(); }, say('start and end'))]],
      ['time', 'Wings', a.type === 'butterfly' ? some(Object.keys(WINGS)) : []],
      ['colour', 'More colours', others.map(m => paint(m))],
      ['time', 'Movement', [Object.keys(MOTION).map(k => slider(words(k), motion[k] ?? (k === 'speed' ? 1 : 0), moves(k), (v, f) => { setIn(s, 'motion', k, v === (k === 'speed' ? 1 : 0) ? undefined : v); after(f); }, say(doc.motion.keys[k][1]))), some('breeze', 'alive')]],
      ['look', 'Petals in detail', !flower ? [] : Object.entries(D.shape).filter(([k]) => k !== 'open').map(([k, d]) => {
        const base = { ...(D.species[get(s, 'species')] || S.species?.[get(s, 'species')] || {}), ...inside(s, 'shape') }, v = base[k] ?? d.default;
        if (typeof v === 'boolean') return tick(words(k, 'shape'), v, x => { setIn(s, 'shape', k, x); changed(); }, say(d.help));
        if (Array.isArray(v)) return two(words(k, 'shape'), v, x => { setIn(s, 'shape', k, x); changed(); }, `${say(d.help)} (${say('heart, rim')})`, [words('heart', 'shape'), say('rim')], within(...shapeRange(k)));
        return slider(words(k, 'shape'), v, shapeRange(k), (x, f) => { setIn(s, 'shape', k, x); after(f); }, say(d.help));
      })],
      ['look', 'Everything else', some(Object.keys(doc).filter(k => !doc[k].keys))],
    ]),
  ].filter(Boolean);
}
/** How one thing turns into the next: a change that has its own place among the forms. */
function becoming(s) {
  const e = thenOf(s)[s.n], [t0, t1] = spanOf(e), again = v => { retime(s, s.n, v); changed({ panel: true }); };
  return ask('time', 'How it changes', slider(say('takes'), round(t1 - t0), [.3, 8, .1], (v, f) => { if (f) again([t0, t0 + v]); }, say('seconds from the one to the other')), slider(say('starts at'), round(t0), [0, 29, .1], (v, f) => { if (f) again([v, v + t1 - t0]); }, say('seconds')),
    pick(say('manner'), e.ease || 'linear', EASE, v => { thenOf(s, true)[s.n].ease = v; changed(); }),
    el('button', { class: 'b', onclick: () => chooseForm(say('Turn into something else'), make => { const old = get(s, 'at'), events = stageOf(s).events.map(x => x.n), list = thenOf(s, true), next = target(make); list[s.n].into = next.at ? next : { ...next, at: old };
      const stay = list.filter((_, k) => !events.includes(k)); sel = { ...s, n: stay.indexOf(list[s.n]) }; list.splice(0, list.length, ...stay); changed({ panel: true }); }) }, say('Something else')));
}
function facePad(face, change) {
  const dot = el('i'), pad = el('div', { class: 'pad', tabindex: '0', role: 'group', 'aria-label': say('Direction the flower looks. Use the arrow keys.') }, dot);
  let len = Math.hypot(...face) || 1, x = face[0] / len, y = face[1] / len;
  const put = () => { dot.style.left = `${50 + x * 46}%`; dot.style.top = `${50 - y * 46}%`; };
  const send = f => change([round(x), round(y), round(Math.sqrt(Math.max(.02, 1 - x * x - y * y)))], f);
  const to = e => { const b = pad.getBoundingClientRect(); x = ((e.clientX - b.left) / b.width - .5) / .46; y = (.5 - (e.clientY - b.top) / b.height) / .46; const r = Math.hypot(x, y); if (r > .98) { x *= .98 / r; y *= .98 / r; } put(); };
  pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); to(e); send(false); pad.onpointermove = m => { to(m); send(false); }; pad.onpointerup = () => { pad.onpointermove = null; send(true); }; };
  pad.onkeydown = e => { const d = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); const a = clamp(x + d[0], -.9, .9), b = clamp(y + d[1], -.9, .9); if (Math.hypot(a, b) < .98) { x = a; y = b; } put(); send(true); } };
  put();
  return pad;
}

/** A line that stands on the picture. */
function captionPanel(n) {
  const c = S.caption[n], v = k => c[k] ?? D.caption[k].default, go = (k, x, f = true) => { c[k] = x; after(f); overlay(); }, T = info(S).seconds;
  const text = ask('words', 'What it says', el('textarea', { 'aria-label': say('What it says'), maxlength: '300', rows: 2, oninput: e => go('text', e.target.value, false), onchange: remember }, v('text')));
  text.classList.add('says');
  return [
    text, top(say('A line'), link(say('Delete'), () => { S.caption.splice(n, 1); sel = null; changed({ panel: true }); })),
    ask('look', 'How it looks', slider(say('size'), v('size'), [14, 160, 1], (x, f) => go('size', x, f)), pick(say('style'), v('font'), [['italic', 'italic'], ['serif', 'serif'], ['mono', 'typewriter'], ['mono-bold', 'typewriter, bold']], x => go('font', x)),
      pick(say('lines up'), v('align'), ['left', 'center', 'right'], x => go('align', x)), slider(say('spacing'), v('track'), [0, .5], (x, f) => go('track', x, f))),
    ask('colour', 'What colour', slider(say('strength'), v('opacity'), [0, 1], (x, f) => go('opacity', x, f))),
    ask('time', 'When', span(say('surfaces'), v('enter'), x => go('enter', x), say('when the letters surface')),
      tick(say('goes again'), c.leave?.length, on => { if (on) c.leave = [round(Math.max(v('enter')[1], T - 3), 1), round(Math.max(v('enter')[1] + 1, T - 2), 1)]; else delete c.leave; changed({ panel: true }); }, say('for a second line to follow')), c.leave?.length ? span(say('seconds'), c.leave, x => go('leave', x), say('when it goes again')) : null),
  ];
}
/** Text that runs behind everything. It is added like a thing and has a row of its own in the timeline. */
function scrollPanel() {
  const o = k => option('scroll', k), num = (k, r, label = words(k)) => slider(label, o(k), r, (v, f) => { section('scroll')[k] = v; after(f); }, say(D.sections.scroll[k].help)), text = o('text'), ready = ['engine', 'piece'].includes(text);
  return [
    ask('words', 'What it says', pick(say('shows'), ready ? text : 'own', [['engine', 'the engine’s code'], ['piece', 'the recipe of this piece'], ['own', 'your own words']], v => { section('scroll').text = v === 'own' ? say('your own words') : v; changed({ panel: true }); }),
      ready ? null : el('textarea', { 'aria-label': say('Words in the background'), oninput: e => { section('scroll').text = (e.target.value.trim() || say('words')) + ' '; after(false); }, onchange: remember }, text.trimEnd())),
    top(say(CODE), link(say('Delete'), () => { delete S.scroll; sel = null; changed({ panel: true }); })),
    ask('look', 'How it looks', pick(say('from'), o('side'), ['bottom', 'top', 'left', 'right'], v => { section('scroll').side = v; changed(); }, '', 'side'), num('cover', [0, 1], say('covers')), num('fade', [0, 1], say('gradient')), num('size', [10, 60, 1])),
    ask('colour', 'What colour', num('opacity', [0, 1], say('strength'))),
    ask('time', 'How it moves', num('speed', [-200, 200, 5])),
  ];
}
const CODE = 'code in the background';

const FORMATS = { '1080x1920': 'tall 9:16', '1080x1350': 'portrait 4:5', '1080x1080': 'square', '1920x1080': 'wide 16:9' };
/** The names of the character sets, each with a few of its characters: whoever sees them does not have to try all thirteen. */
const sets = more => [...Object.keys(D.glyph_sets), ...more.filter(x => !(x in D.glyph_sets) && !spoken(x))].map(k => { const c = [...(D.glyph_sets[k] || k)].filter(x => x.trim()), n = Math.min(8, c.length); return [k, `${words(k)}  ${Array.from({ length: n }, (_, i) => c[Math.round(i * (c.length - 1) / Math.max(1, n - 1))]).join('')}`]; });
function scenePanel() {
  const { w, h, seconds } = info(S), o = option, cell = o('glyphs', 'cell');
  const num = (sec, k, r, label) => slider(label, o(sec, k), r, (v, f) => { section(sec)[k] = v; after(f); }, say(D.sections[sec][k].help));
  const camera = (k, label, help, ...far) => two(label, o('camera', k), v => { section('camera')[k] = v; changed(); }, help, undefined, within(...far));
  return [
    says(null),
    ask('look', 'How it looks', pick(say('format'), `${w}x${h}`, Object.entries(FORMATS), v => {
      const [nw, nh] = v.split('x').map(Number), k = (nh / nw) / (h / w), c = section('camera');       // keep as much of the height in view
      Object.assign(section('piece'), { width: nw, height: nh }); c.zoom = o('camera', 'zoom').map(z => round(z * k, 3));
      changed({ panel: true }); fit();
    }), slider(say('letter size'), cell[0], [4, 24, 2], (v, f) => { section('glyphs').cell = [v, 2 * Math.round(v * 1.7 / 2)]; after(f); })),
    palettes(),
    ask('time', 'How it moves', slider(say('lasts'), seconds, [4, 30, 1], (v, f) => { section('piece').seconds = v; if (now > v) { now = v - 1.5; clock(); } after(f); }, say('seconds'), v => say('# s', print(v, 1))),
      num('piece', 'wind', [0, 2, .05], say('breeze')),
      pick(say('begins'), o('opening', 'mode'), [['develop', 'letters surface'], ['none', 'at once']], v => { section('opening').mode = v; changed(); }),
      pick(say('ends'), o('ending', 'mode'), [['undevelop', 'letters dissolve'], ['fade', 'fades'], ['cut', 'cuts']], v => { section('ending').mode = v; changed(); })),
    ...fine([
      ['look', 'Letters', [pick(say(sentence() ? 'the rest' : 'drawn with'), o('glyphs', 'set'), sets([o('glyphs', 'set')]), v => { section('glyphs').set = v; changed({ panel: true }); }, say('the characters for everything that says nothing')),
        num('glyphs', 'structure', [0, 1], say('follow shape')), pick(say('weight'), o('glyphs', 'font'), [['mono', 'regular'], ['mono-bold', 'bold']], v => { section('glyphs').font = v; changed(); })]],
      ['look', 'Camera', [camera('zoom', say('zoom'), say('at the start and at the end'), .2, 8), camera('yaw', say('turn'), say('degrees around the subject, at the start and at the end'), -360, 360)]],
      ['look', 'Light and finish', [['ambient', 'diffuse', 'shadow', 'through'].map(k => slider(words(k), S.look?.light?.[k] ?? look().light[k], [0, 1.4], (v, f) => { (section('look').light ||= {})[k] = v; after(f); })),
        [['halation', .4], ['grain', .06], ['vignette', .6]].map(([k, m]) => slider(words(k), S.look?.finish?.[k] ?? look().finish[k], [0, m, .002], (v, f) => { (section('look').finish ||= {})[k] = v; after(f); }, '', v => print(v, 3)))]],
    ]),
  ];
}
/** The lines that stand on the picture, under the sentence of the scene. */
const onPicture = () => el('div', { class: 'onit loose' }, (S.caption || []).map((c, n) => link(`“${(c.text || '…').split('\n')[0].slice(0, 30)}”`, () => choose({ caption: n }))), link(say('Add a line on the picture'), addCaption));
function addCaption() {
  (S.caption ||= []).push({ text: say('a few quiet words'), at: [.08, S.caption.length ? .5 : .93], enter: [Math.max(1, round(info(S).seconds * .4, 1)), round(info(S).seconds * .55, 1)] });
  remember(); sel = null; choose({ caption: S.caption.length - 1 }); changed();
}

// ---------- adding, copying, removing ----------
function room() { if (things().length < 24) return true; tell(say('24 things are the most one picture takes.'), true); return false; }
function add(make) {
  make = dress(copy(make));
  if (!room()) return;
  const n = things().length, spot = [[1.2, 2.6], [-2.2, .4], [2.4, -1.2], [-.6, 5], [-2.8, 4], [3, 4.6]][n % 6], a = copy(make);
  if (a.type === 'flower') Object.assign(a, { at: [...spot, 0], seed: 1 + n });
  else if (a.at && !PLACED.includes(a.type) && a.size < 3.2) a.at = plus(a.at, (n % 3) * .4, 0);
  S.actor.push(a);
  sel = { i: S.actor.length - 1, j: 0 }; changed({ panel: true });
}
function duplicate(s) {
  s = { i: s.i, j: s.j };
  if (!room()) return;
  const a = actor(s), at = plus(get(s, 'at'), get(s, 'at')[0] > 1 ? -1.4 : 1.4, -.8);
  if (grouped(a)) {
    if (a.places) a.places.push(at.slice(0, at[2] ? 3 : 2));
    if (a.each) a.each.push({ ...copy(own(s)), ...(a.places ? {} : { at }) });
    sel = { i: s.i, j: count(a) - 1 };
  } else { S.actor.splice(s.i + 1, 0, { ...copy(a), at, seed: (a.seed || 1) + 1 }); sel = { i: s.i + 1, j: 0 }; }
  changed({ panel: true });
}
function remove(s) {
  if (become(s)) return undoChange(s);
  const a = actor(s);
  if (things().length < 2) return tell(say('A picture needs at least one thing. Add another before you delete this one.'), true);
  if (grouped(a) && count(a) > 1 && !all) { a.places?.splice(s.j, 1); a.each?.splice(s.j, 1); } else S.actor.splice(s.i, 1);
  sel = null; all = false; handles = []; changed({ panel: true });
}
function addCode() { section('scroll').show = true; changed(); choose({ scroll: true }); }

// ---------- time ----------
function timeline() {
  if (timeline.held) return;
  const T = info(S).seconds, pct = v => `${clamp(v / T, 0, 1) * 100}%`, box = $('rows'), y = box.scrollTop;
  const bar = (track, time, cls, title, write, tap) => {
    const i = el('i', { class: cls, title });
    const lay = v => { i.style.left = pct(v[0]); i.style.width = `calc(${pct(v[1])} - ${pct(v[0])})`; };
    lay(time);
    i.onpointerdown = e => {
      e.preventDefault(); e.stopPropagation(); i.setPointerCapture(e.pointerId);
      const b = i.getBoundingClientRect(), k = T / track.clientWidth, x0 = e.clientX, end = e.pointerType === 'touch' ? b.right - e.clientX < Math.min(16, b.width / 3) : b.width > 18 && b.right - e.clientX < 8;
      let v = time; timeline.held = true;
      i.onpointermove = m => { const d = (m.clientX - x0) * k; v = end ? [time[0], round(Math.max(time[0] + .1, time[1] + d), 1)] : [round(Math.max(0, time[0] + d), 1), round(Math.max(0, time[0] + d) + time[1] - time[0], 1)]; lay(v); };
      i.onpointerup = () => { timeline.held = false; i.onpointermove = null; if (v !== time) { write(v); changed({ panel: true }); } else tap?.(); };
    };
    track.append(i);
  };
  const row = (s, label) => {
    const t = el('div', { class: 'track' }), go = () => s.i == null ? choose(s) : visit(s), r = el('div', { class: 'row' + (sel && sel.i === s.i && sel.j === s.j && sel.caption === s.caption && sel.scroll === s.scroll ? ' on' : '') }, el('button', { type: 'button', onclick: go }, label), t);
    t.onpointerdown = go;
    return [r, t];
  };
  const ruler = el('div', { class: 'track ruler', title: say('Drag to look at another moment') }, Array.from({ length: Math.floor(T) + 1 }, (_, n) => n % (T > 16 ? 2 : 1) ? null : el('b', { style: `left:${pct(n)}` }, String(n))));
  const seek = e => { const b = ruler.getBoundingClientRect(); go(clamp((e.clientX - b.left) / b.width, 0, 1) * T); };
  ruler.onpointerdown = e => { ruler.setPointerCapture(e.pointerId); stop(); seek(e); ruler.onpointermove = seek; ruler.onpointerup = () => { ruler.onpointermove = null; }; };
  const rows = [el('div', { class: 'row' + (sel ? '' : ' on') }, el('button', { type: 'button', title: say('the whole picture, in seconds'), onclick: () => choose(null) }, say('The scene')), ruler)];
  for (const s of things()) {
    const [r, t] = row(s, name(s)), ent = get(s, 'entrance'), mode = ent === 'auto' ? kindDoc(actor(s)).habit.default : ent;
    if (mode !== 'still') bar(t, enterOf(s), '', say('# arrives', name(s)), v => { const keep = all; all = false; set(s, 'enter', v); all = keep; });
    const moved = n => v => { const keep = all; all = false; retime(s, n, v); all = keep; };
    changesOf(s).forEach(({ e, n }, k, list) => {
      const [, end] = spanOf(e), until = list[k + 1] ? from(list[k + 1].e) : T, form = { ...s, n };
      const label = el('button', { type: 'button', class: 'form' + (same(form, sel) ? ' on' : ''), style: `left:${pct(end)};width:calc(${pct(until)} - ${pct(end)})`, onclick: () => visit(form) }, words(called(e.into)));
      label.onpointerdown = ev => ev.stopPropagation();
      t.append(label);
      bar(t, spanOf(e), 'turn' + (same(form, sel) ? ' on' : ''), `${saying(e)}: ${say('drag to move it, drag its end to make it slower')}`, moved(n), () => visit(form));
    });
    thenOf(s).forEach((e, n) => { if (!e.into) bar(t, spanOf(e), 'then', saying(e), moved(n), () => visit(formAt(s, from(e) + .01))); });
    rows.push(r);
  }
  (S.caption || []).forEach((c, n) => { const [r, t] = row({ caption: n }, `“${(c.text || '').split('\n')[0]}”`); bar(t, c.enter || [3, 5], '', say('the words surface'), v => { c.enter = v; }); rows.push(r); });
  if (option('scroll', 'show')) { const [r, t] = row({ scroll: true }, say(CODE)); bar(t, option('scroll', 'enter'), '', say('the words surface'), v => { section('scroll').enter = v; }); rows.push(r); }
  const line = el('div', { class: 'head', id: 'head' });
  anew(box, [...rows, line]);
  box.scrollTop = y;
  clock();
}
function clock() {
  const T = info(S).seconds, t = player.playing ? player.t : now, line = $('head'), track = $('rows').querySelector('.track');
  $('clock').textContent = say('# s', `${t.toFixed(1).replace('.', DOT)} / ${print(T, 1)}`);
  if (line && track) { line.style.left = `${track.offsetLeft + t / T * track.clientWidth}px`; line.style.height = `${$('rows').scrollHeight}px`; }
  if (player.failed) { const why = player.failed.message; stop(); tell(why, true); }
  $('state').textContent = player.playing && player.share < 1 ? say('setting type, #%', Math.round(player.share * 100)) : '';
}
function go(t) { now = round(clamp(t, 0, info(S).seconds - .05), 2); player.t = now; clock(); paint(); }
function start() { player.load(copy(S)); player.t = now >= info(S).seconds - 2 ? 0 : now; player.play(); $('play').textContent = say('Pause'); fit(); clock(); }
function stop() { if (!player.playing) return; player.pause(); now = round(player.t, 2); $('play').textContent = say('Play'); fit(); clock(); paint(); }
$('play').onclick = () => player.playing ? stop() : start();

// ---------- done ----------
/** A link to the piece, in this envelope or without one. The whole piece is in it. */
const linkTo = async g => { const p = { ...S, gift: g || undefined }, u = new URL(`${ROOT}${doorOf(p, LANG)}/`); u.hash = await pack(p); return u.href; };
const video = () => button('b', SAYS[LANG].video, () => out('mp4'));
/** One way out for everything that can be done with a finished piece. */
async function done() {
  const box = $('box'), says_ = SAYS[LANG], [take, told_] = carry('b', await linkTo(), LANG), up_ = work.id && !dirty();
  const save_ = async () => { try { await keep(say('Your piece is kept there, and you can open it on any device.')); done(); } catch (e) { if (box.open) box.close(); tell(e.message, true); } };
  box.className = 'post'; box.replaceChildren(el('h2', {}, say('Where should it go?')),
    way(button('b main', say('Send as a gift'), wrapped), say('In an envelope, with a name and a note.')),
    way(take, say('Straight to the flower. Nothing is uploaded, all of it is in the link.')), told_,
    way(video(), say('An MP4 for a story or a message.')),
    links(button('', says_.code, async () => showQR(box, await linkTo(gift(S)), { line: gift(S) ? SAYS[gift(S).lang].name(gift(S).to) : '', lang: LANG, file: filename(S) })), button('', say('Picture'), () => out('png')), button('', 'piece.toml', () => out('toml'))),
    el('p', { class: 'hint loose' }, el('span', {}, say(up_ ? 'Saved in your account.' : work.id ? 'The changes are on this device only.' : 'Kept on this device.')), up_ ? null : link(say(work.id ? 'Save the changes' : 'Save it to your account too'), save_),
      link(say('Short link'), e => brief(e.target)), el('a', { href: LANG === 'tr' ? '../ciceklerim/' : '../me/' }, say('My pieces'))),
    el('button', { class: 'b', onclick: () => box.close() }, say('Close')));
  if (!box.open) box.showModal();
}
$('done').onclick = () => { $('title').blur(); remember(); stop(); done(); did('done'); };
/** The envelope lies over the editor. What is written on it stays with the piece. */
function wrapped() {
  const hold = g => { S.gift = g; committed = JSON.stringify(S); keepLink(); }, away = () => { d.show(false); d.box.remove(); };
  const d = desk({
    start: gift(S) || noted(), lang: LANG, speaks: S.gift?.lang === 'tr' ? 'tr' : LANG, ink: inks(S, D.looks), address: linkTo,
    back: g => { if (g.to || g.note || g.from) hold(g); away(); done(); },
    send: (url, g) => { if (g) hold(g); post({ url, to: g ? g.to : null, lang: LANG, file: filename(S), video }); },
    look: url => window.open(url, '_blank', 'noopener'),                 // there it is as the other person will see it: this tab alone knows who made it
  });
  $('box').close(); d.show(true);
}
/** The short link shows what was saved last, so it stays right when the piece changes. */
async function brief(b) {
  const box = $('box');
  b.disabled = true;
  try {
    if ((!work.id || dirty()) && !await keep(say('A short link points to a piece in your account.'))) return done();
    if (!work.shared) { await api('POST', `/pieces/${work.id}/share`, { on: true, lang: LANG }); work.shared = true; }
    const url = new URL(`/p/${work.id}`, location.origin).href, [take, told_] = carry('b main', url, LANG);
    box.className = 'post'; box.replaceChildren(el('h2', {}, say('Your short link')), el('p', {}, say('Whoever has it sees the piece as you saved it last. When you save changes, the link shows them too. You can take it back under My pieces.')),
      el('input', { readonly: true, value: url, 'aria-label': say('Short link'), onfocus: e => e.target.select() }), take, told_,
      way(button('b', SAYS[LANG].code, () => showQR(box, url, { lang: LANG, file: filename(S) })), SAYS[LANG].print), el('button', { class: 'b', onclick: () => box.close() }, say('Close')));
    if (!box.open) box.showModal();
  } catch (e) { if (box.open) box.close(); tell(e.message, true); } finally { b.disabled = false; }
}
/** Saves the piece as a file. */
async function out(what) {
  const state = copy(S), json = JSON.stringify(state), file = filename(state);
  try {
    if (what === 'mp4') return await film(state, file);
    if (what === 'toml') save(new Blob([(await engine.run({ kind: 'toml', state: json }, { urgent: true })).toml], { type: 'text/plain' }), file + '.toml');
    else { const r = await engine.run({ kind: 'full', state: json, t: now, width: 1080 }, { urgent: true }), c = el('canvas'); show(c, r); c.toBlob(b => save(b, file + '.png')); }
    did(what); $('box').close(); tell(say('Saved #', `${file}.${what}`));
  } catch (e) { $('box').close(); tell(e.message, true); }
}
export async function film(state, file) {
  const box = $('box'), stopper = new AbortController(), bar = el('progress', { max: 1, value: 0 }), left = el('p', { class: 'hint' }, say('This takes about a minute. Keep the page open.')), t0 = performance.now();
  box.className = ''; box.replaceChildren(el('h2', {}, say('Setting every letter')), bar, left, el('button', { class: 'b', onclick: () => stopper.abort() }, say('Stop')));
  box.oncancel = () => stopper.abort();
  if (!box.open) box.showModal();
  try {
    const blob = await engine.video(state, info(state), { signal: stopper.signal, progress: p => { bar.value = p; if (p > .08) left.textContent = say('# seconds left. Keep the page open.', Math.ceil((performance.now() - t0) / p * (1 - p) / 1000)); } });
    save(blob, file + '.mp4'); did('mp4');
    tell(say('Saved #, # MB', `${file}.mp4`, print(blob.size / 1e6, 1)));
    return blob;
  } catch (e) { if (e.name !== 'AbortError') throw e; } finally { box.oncancel = null; box.close(); }
}

// ---------- start ----------
$('undo').onclick = () => travel(true);
$('redo').onclick = () => travel(false);
$('title').oninput = e => { section('piece').title = e.target.value; };
$('title').onchange = remember;
/* The same piece in the other language. An example nobody has touched speaks that language too. */
$('tongue').onclick = async e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); remember();
  const to = e.currentTarget.pathname, example = D.presets.find(p => JSON.stringify(p.state) === committed);
  if (!example) await store();
  location.href = to + (example ? `?scene=${example.name}` : location.search + location.hash);
};
addEventListener('keydown', e => {
  const typing = e.target.matches('input:not([type=range]):not([type=checkbox]), textarea, select'), cmd = e.metaKey || e.ctrlKey;
  if (cmd && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); travel(!e.shiftKey); return; }
  if (typing || document.querySelector('dialog[open]')) return;
  if (cmd && e.key.toLowerCase() === 'd' && sel?.i != null) { e.preventDefault(); duplicate(sel); }
  if (cmd) return;
  if (e.key === ' ' && !e.target.matches('button, summary, input')) { e.preventDefault(); player.playing ? stop() : start(); }
  if (e.key === 'Escape') choose(null);
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel?.i != null) { e.preventDefault(); remove(sel); }
  const d = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key];
  if (d && sel?.i != null && !e.target.matches('input, .pad')) { e.preventDefault(); const k = e.shiftKey ? 5 : 1; set(sel, 'at', plus(get(sel, 'at'), d[0] * k, d[1] * k)); changed(); }
});
$('scenes').append(...D.presets.map(p => el('button', { title: p.title, 'aria-label': say('Start from #', p.title), onclick: () => startFrom(p) }, el('img', { src: `${ROOT}media/${p.name}.webp`, alt: '', loading: 'lazy' }))));
$('things').append(...shelf(add, 'things'), el('button', { class: 'b turns', onclick: addCode }, up(say(CODE))));

// ---------- on a phone ----------
let tab = '';                                                          // which of the five tabs under the picture is open. Nothing where everything has room beside it
function turnTo(t) {
  tab = document.body.dataset.tab = t;
  for (const b of $('tabs').children) b.setAttribute('aria-current', String(b.dataset.to === t));
  for (const e of document.querySelectorAll('.side')) e.scrollTop = 0;
  fit(); clock();
}
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) { stop(); turnTo(b.dataset.to); } };
/** The timeline stands under the picture, on a phone in a tab of its own. */
const settle = () => { narrow.matches ? $('panel').before($('time')) : document.querySelector('.mid').append($('time')); turnTo(narrow.matches ? tab || 'words' : ''); };
narrow.onchange = () => { settle(); inspector(); };
settle();
/* The keyboard of a phone lies over the page. The editor becomes as tall as what is left, so that one sees the letters change while typing. */
visualViewport?.addEventListener('resize', () => {
  const typing = narrow.matches && finger && visualViewport.height < innerHeight * .8;
  document.body.classList.toggle('typing', typing); document.body.style.height = typing ? `${visualViewport.height}px` : '';
  if (typing) scrollTo(0, 0);
});


async function arrive() {
  const query = new URLSearchParams(location.search), wanted = query.get('scene'), id = query.get('p'), preset = D.presets.find(p => p.name === wanted) || D.presets[0], left = drafts.all();
  if (location.hash.length > 1) {
    const code = location.hash.slice(1), d = left.find(x => x.code === code);
    try { return begin(await unpack(code), d ? { ...d, unsaved: true } : { id }); } catch (e) { begin(preset.state); return tell(e.message, true); }
  }
  if (id) {
    try { const r = await api('GET', `/pieces/${encodeURIComponent(id)}`); return begin(r.piece, r); }
    catch (e) { begin(preset.state); return tell(e.status === 401 ? say('Log in under My pieces to open this one.') : e.message, true); }
  }
  if (!wanted && left.length) try { begin(await unpack(left[0].code), { ...left[0], unsaved: true }); return tell(say('Here is what you were working on')); } catch { drafts.drop(left[0].key); }
  begin(preset.state);
}
addEventListener('hashchange', arrive);
tongue();
arrive();
