import D from './data.js';
import { Engine, Player, DRAFT, info, show, save, filename } from './engine.js';
import { pack, unpack } from './share.js';
import { api, door, drafts } from './account.js';
import { MOST, SAYS, doorOf, gift } from './gift.js';
import { showQR } from './qr.js';
import { PALETTES, build, conform, legibility, refit, surprise } from './palettes.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && typeof v !== 'string' ? (e[k] = v) : e.setAttribute(k, v);
  e.append(...kids.flat(9).filter(k => k != null));
  return e;
};
const copy = x => structuredClone(x);
const round = (v, n = 2) => +(+v).toFixed(n);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const words = k => k.replaceAll('_', ' ');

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
/** What a thing is called: the item on the menu it resembles most. */
function called(a) {
  if (a.type === 'flower') return a.species || fallback(a, 'species');
  if (a.type === 'card') { const deck = a.deck || 'tarot'; return deck === 'tarot' ? a.arcana || fallback(a, 'arcana') : deck === 'playing' ? a.face || fallback(a, 'face') : a.title || 'theme card'; }
  const free = ['type', 'at', 'size', 'enter', 'colors', 'yaw', 'pitch', 'angle', 'each'], value = (x, k) => JSON.stringify(x[k] ?? fallback(a, k));
  let best = a.type, most = -Infinity;
  for (const { label, make } of D.collections.flatMap(c => c.things)) {
    if (make.type !== a.type || make.each && !a.each) continue;
    const keys = [...new Set([...Object.keys(make), ...Object.keys(a)])].filter(k => !free.includes(k) && k in kindDoc(a)), score = -keys.filter(k => value(make, k) !== value(a, k)).length;
    if (score > most) { most = score; best = label; }
  }
  return best;
}
const name = s => called(become(s) || { ...actor(s), ...own(s) });
const things = () => S.actor.flatMap((a, i) => Array.from({ length: count(a) }, (_, j) => ({ i, j })));
const forms = () => things().flatMap(s => [s, ...changesOf(s).map(c => ({ ...s, n: c.n }))]);
const same = (a, b) => a && b && a.i === b.i && a.j === b.j && a.n === b.n && a.caption === b.caption;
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
/** New things leave the colours they came with at the door. */
const dress = make => palette() ? conform({ actor: [make] }, S.look).actor[0] : make;
function palettes() {
  const all_ = Object.entries(SHELVES), mine = all_.find(([, l]) => l.some(inScene))?.[0], open_ = shelfOpen || mine || 'Night';
  const now_ = { ground: S.look?.ground || look().ground, text: S.look?.text || look().text, materials: Object.fromEntries(['default', 'petal', 'petal_alt', 'stem', 'leaf'].map(m => [m, stopsOf(m)])) }, read = legibility(now_), weak = read.words < 4.5 || read.flowers < 3;
  const swatch = p => { const g = p.ground, m = p.look.materials, ink = D.looks[p.look.name].mode === 'ink', shade = k => m[k].at(ink ? Math.min(1, m[k].length - 1) : -1 - (m[k].length > 2));
    return el('button', { title: `${p.title}: ${p.note}`, 'aria-label': p.title, 'aria-pressed': String(inScene(p)), style: `background:${g}`, onclick: () => { shelfOpen = open_; wear(p.look); } }, ['petal', 'petal_alt', 'wing', 'leaf'].map(k => el('i', { style: `background:${shade(k)}` }))); };
  const list = SHELVES[open_], here = all_.flatMap(([, l]) => l).find(inScene);
  return part('Palette', true,
    el('div', { class: 'chips tabs' }, all_.map(([k]) => el('button', { 'aria-pressed': String(k === open_), onclick: () => { shelfOpen = k; inspector(); } }, k))),
    el('div', { class: 'looks' }, list.map(swatch)),
    el('p', { class: 'hint' }, here ? `${here.title}. ${here.note[0].toUpperCase()}${here.note.slice(1)}${here.note.endsWith('.') ? '' : '.'}` : 'Your own colours.', ' Everything in the scene follows, and so does what you add.'),
    el('div', { class: 'chips' }, el('button', { title: 'New colours by the same rules of harmony and contrast', onclick: () => { shelfOpen = open_; wear(build(surprise())); } }, 'Surprise me')),
    field('ground', '', el('div', { class: 'colours' }, el('input', { type: 'color', 'aria-label': 'ground', value: now_.ground, oninput: e => { section('look').ground = e.target.value; fit(); after(false); }, onchange: () => { remember(); inspector(); } }))),
    el('p', { class: weak ? 'wrong' : 'hint', title: 'Contrast against the ground. 4.5 and more is easy to read, below 3 gets lost.' }, `Contrast: words ${read.words.toFixed(1)}, flowers ${read.flowers.toFixed(1)}${weak ? '. Hard to see.' : ''}`),
    weak ? el('button', { class: 'b', title: 'Keeps the hues and sets their lightness anew for this ground', onclick: () => wear(refit(Object.fromEntries(Object.keys(whole(look())).map(m => [m, stopsOf(m)])), now_.ground)) }, 'Fit the colours to the ground') : null);
}

// ---------- drawing ----------
const engine = new Engine({
  step: s => { $('boot').hidden = !s; if (s) $('boot').firstElementChild.textContent = s; else paint(); },
  broken: why => { $('boot').hidden = true; tell(`The engine could not start: ${why}. Reload the page to try again.`, true); },
});
const canvas = $('canvas'), player = new Player(engine, canvas, { time: () => clock() });
let need = false, busy = false, sharp = 0, dragging = false, posing = false, now = 6;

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
      if (!dragging || posing) { handles = r.handles.map(h => { const n = h.stage ? changesOf(h)[h.stage - 1]?.n : undefined; return n == null ? h : { ...h, n }; }); overlay(); }
      tell('');
      if (!need) sharp = setTimeout(() => fine(state, t), 260);
    } catch (e) { if (e.name !== 'AbortError') tell(e.message, true); }
  }
  busy = false;
}
async function fine(state, t) {
  if (dragging || player.playing) return;
  try {
    const r = await engine.run({ kind: 'full', state, t, width: 1080 });
    if (state === JSON.stringify(S) && t === now && !player.playing) show(canvas, r);
  } catch { /* the small picture is already there */ }
}
let told;
function tell(text, bad = false) {
  clearTimeout(told);
  $('note').hidden = !text; $('note').textContent = text; $('note').classList.toggle('bad', bad);
  if (text && !bad) told = setTimeout(() => tell(''), 2600);
}

/** Something changed. commit = a finished step, which undo returns to. */
function changed({ commit = true, panel = false } = {}) {
  if (player.playing) { player.load(copy(S)); player.play(); }
  paint();
  timeline();
  if (panel) { inspector(); layers(); }
  if (commit) remember();
}
let linkTimer;
function remember() {
  const s = JSON.stringify(S);
  if (s === committed) return;
  if (committed) past.push(committed);
  if (past.length > 200) past.shift();
  future = []; committed = s;
  buttons(); keepLink();
}
function keepLink() {
  clearTimeout(linkTimer);
  linkTimer = setTimeout(async () => {
    const code = await pack(S);
    history.replaceState(null, '', '#' + code);
    if (committed !== work.clean) drafts.keep({ key: work.key, id: work.id, code, title: S.piece?.title || 'Untitled', cover: cover(), at: Math.floor(Date.now() / 1000) });
    saved();
  }, 300);
}

// ---------- drafts and saving ----------
/* What this window works on: key = its draft on this device, id = the saved piece in the account, clean = how it looked when it was opened or last saved. */
let work = { key: crypto.randomUUID(), id: null, shared: false, clean: '' };
const dirty = () => JSON.stringify(S) !== work.clean;
function saved() { $('save').textContent = work.id && !dirty() ? 'Saved' : 'Save'; }
function address() {
  const u = new URL(location.href);
  u.search = work.id ? `?p=${work.id}` : '';
  history.replaceState(null, '', u.href);
}
/** open(), and remember where it came from. */
function begin(state, from = {}) {
  clearTimeout(linkTimer);
  work = { key: from.key || crypto.randomUUID(), id: from.id || null, shared: !!from.shared, clean: '' };
  open(state);
  work.clean = from.unsaved ? '' : JSON.stringify(S);
  address(); saved();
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
  if (!dirty()) drafts.drop(work.key);
  address(); saved();
  return true;
}
$('save').onclick = async () => {
  $('save').disabled = true;
  try { $('title').blur(); if (await keep('Your piece is kept there, and you can open it on any device.')) tell('Saved to your pieces'); } catch (e) { tell(e.message, true); }
  $('save').disabled = false; saved();
};
function travel(from, to) {
  if (!from.length) return;
  to.push(committed);
  committed = from.pop(); S = JSON.parse(committed);
  if (sel && !exists(sel)) sel = null;
  buttons(); keepLink(); everything();
}
const exists = s => s.caption != null ? S.caption?.[s.caption] : S.actor[s.i] && s.j < count(S.actor[s.i]) && (s.n == null || become(s));
function buttons() { $('undo').disabled = !past.length; $('redo').disabled = !future.length; }
function everything() {
  $('title').value = S.piece?.title || '';
  fit(); layers(); inspector(); timeline(); clock();
  if (player.playing) { player.load(copy(S)); player.play(); }
  paint();
}
function open(state) { S = copy(state); S.piece ||= {}; sel = null; all = false; now = round(info(S).seconds * .7, 1); player.t = now; remember(); everything(); }

function fit() {
  const { w, h } = info(S), box = $('stage').getBoundingClientRect(), pad = innerWidth > 980 ? 32 : 16;
  const k = Math.min((box.width - pad) / w, (box.height - pad) / h);
  Object.assign($('sheet').style, { width: `${w * k}px`, height: `${h * k}px`, background: S.look?.ground || look().ground });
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
function overlay() {
  const o = $('over'), W = $('sheet').clientWidth, H = $('sheet').clientHeight;
  o.replaceChildren();
  o.setAttribute('viewBox', `0 0 ${W || 1} ${H || 1}`);
  o.style.display = player.playing ? 'none' : '';
  (S.caption || []).forEach((c, n) => {
    const b = captionBox(c), s = { caption: n };
    const p = { x: b.x * W, y: b.y * H, width: b.w * W, height: b.h * H };
    const hit = svg('rect', { ...p, class: 'hit' });
    hit.onpointerdown = e => dragCaption(e, n);
    o.append(hit, svg('rect', { ...p, class: 'ring' + (same(sel, s) ? ' on' : '') }));
  });
  const radius = h => clamp(h.size * h.unit * W, 15, W * .9);
  const spots = handles.filter(h => h.point === 'at' && S.actor[h.i]).sort((a, b) => b.size - a.size);
  for (const h of spots) {
    const on = same(sel, { i: h.i, j: h.j, n: h.n }), r = radius(h);
    const hit = svg('circle', { cx: h.cx * W, cy: h.cy * H, r, class: 'hit' });
    hit.onpointerdown = e => dragThing(e, h);
    o.append(hit, svg('circle', { cx: h.cx * W, cy: h.cy * H, r, class: 'ring' + (on ? ' on' : '') }));
  }
  for (const h of handles) {
    if (!sel || sel.i !== h.i || !S.actor[h.i]) continue;
    if (h.point === 'at' && sel.j === h.j && sel.n === h.n) {
      const r = radius(h) * .7071, k = svg('rect', { x: h.cx * W + r - 6, y: h.cy * H + r - 6, width: 12, height: 12, class: 'knob' });
      k.onpointerdown = e => resize(e, h);
      o.append(k);
      if (!CLOUDS.includes(table(h).type)) {
        const far = radius(h) + 24, d = h.angle * Math.PI / 180, spot = s => [h.cx * W + s * far * Math.sin(d), h.cy * H - s * far * Math.cos(d)];
        if (!dragging) { const [x, y] = spot(1); const m = $('stage').getBoundingClientRect(), b = $('sheet').getBoundingClientRect(), X = b.left + x, Y = b.top + y; h.side = X > m.left + 8 && X < m.right - 8 && Y > m.top + 8 && Y < m.bottom - 8 ? 1 : -1; }      // on the other side when it would be out of reach
        const [x, y] = spot(h.side), [ex, ey] = [h.cx * W + (x - h.cx * W) * (far - 24) / far, h.cy * H + (y - h.cy * H) * (far - 24) / far];
        const turner = svg('circle', { cx: x, cy: y, r: 7, class: 'knob turn' });
        turner.append(svg('title', {})); turner.firstChild.textContent = 'Drag to turn. Hold Shift for steps of 15 degrees.';
        turner.onpointerdown = e => rotate(e, h);
        o.append(svg('line', { x1: ex, y1: ey, x2: x, y2: y, class: 'ring on' }), turner);
      }
    }
    if (h.point === 'at' && sel.j === h.j && sel.n === h.n) {
      for (const [bone, b] of Object.entries(h.bones || {})) {
        const joint = svg('circle', { cx: b[2] * W, cy: b[3] * H, r: 5, class: 'knob joint' });
        joint.append(svg('title', {})); joint.firstChild.textContent = `Drag to move: ${words(bone)}`;
        joint.onpointerdown = e => pull(e, h, bone);
        o.append(svg('line', { x1: b[0] * W, y1: b[1] * H, x2: b[2] * W, y2: b[3] * H, class: 'bone' }), joint);
      }
    }
    if (h.point === 'tie' && h.j === 0) {
      const k = svg('circle', { cx: h.x * W, cy: h.y * H, r: 6, class: 'knob tie' });
      k.append(svg('title', {})); k.firstChild.textContent = 'Where the stems meet';
      k.onpointerdown = e => dragThing(e, h);
      o.append(k);
    }
  }
}
function follow(e, move, done) {
  e.preventDefault(); e.stopPropagation();
  if (player.playing) stop();
  const box = $('sheet').getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
  let moved = false;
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
    dragging = false;
    if (moved) { done?.(); changed({ panel: true }); }
  };
  addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
const plus = (p, dx, dy) => [round(p[0] + dx), round(p[1] + dy), ...(p.length > 2 ? [p[2]] : [])];
function dragThing(e, h) {
  choose({ i: h.i, j: h.j, ...(h.n == null ? {} : { n: h.n }) });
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
    tell(`${words(bone)} ${v}°`);
  }, () => { posing = false; });
}
function dragCaption(e, n) {
  choose({ caption: n });
  const c = S.caption[n], at = c.at || [.08, .93];
  follow(e, (dx, dy) => { c.at = [round(clamp(at[0] + dx, 0, 1), 3), round(clamp(at[1] + dy, 0, 1), 3)]; });
}
$('stage').addEventListener('pointerdown', e => { if (e.target === $('over') || e.target === $('stage')) choose(null); });

function choose(s) { if (same(s, sel)) return; sel = s; all = false; layers(); inspector(); timeline(); overlay(); }
/** Choose a form from a list, and go to a moment that shows it. */
function visit(s) {
  choose(s);
  if (same(formAt(s, now), s)) return;
  const { before, after } = stageOf(s);
  stop(); go(before ? spanOf(before.e)[1] + .1 : from(after.e) - .05);
}

// ---------- fields ----------
function field(label, help, ...kids) { return el('div', { class: 'f' + (kids.length < 2 ? ' wide' : ''), title: help || '' }, el('span', {}, label), ...kids); }
/** change(v, finished) */
function slider(label, v, [lo, hi, step = .01], change, help) {
  const range = el('input', { type: 'range', min: String(lo), max: String(hi), step: String(step), 'aria-label': label });
  const num = el('input', { type: 'number', step: 'any', 'aria-label': `${label}, value` });
  range.value = v; num.value = round(v);
  const whole = Number.isInteger(step) && step >= 1;
  range.oninput = () => { num.value = range.value; change(+range.value, false); };
  range.onchange = () => change(+range.value, true);
  num.onchange = () => { if (num.value === '' || !isFinite(num.value)) { num.value = round(v, 3); return; } const x = whole ? Math.round(num.value) : +num.value; range.value = x; change(x, true); };
  return field(label, help, range, num);
}
function pick(label, v, choices, change, help) {
  const s = el('select', { 'aria-label': label, onchange: () => change(s.value) }, choices.map(c => { const [val, text] = [].concat(c, c); return el('option', { value: val }, words(String(text))); }));
  s.value = v;
  return field(label, help, s);
}
function tick(label, v, change, help) { return field(label, help, el('input', { type: 'checkbox', checked: !!v, 'aria-label': label, onchange: e => change(e.target.checked) })); }
function two(label, v, change, help, names = ['from', 'to']) {
  const boxes = v.map((x, n) => el('input', { type: 'number', step: 'any', value: String(round(x)), 'aria-label': `${label}, ${names[n] || n + 1}` }));
  const go = () => { const out = boxes.map(b => +b.value); if (out.every(isFinite)) change(out); };
  boxes.forEach(b => { b.onchange = go; });
  return field(label, help, el('div', { class: 'pair' }, boxes));
}
function colours(label, stops, change, reset) {
  const boxes = stops.map((c, n) => el('input', { type: 'color', value: c, 'aria-label': `${label}, ${stops.length === 1 ? 'colour' : n === 0 ? 'dark' : n === stops.length - 1 ? 'light' : 'middle'}`, oninput: () => change(boxes.map(b => b.value), false), onchange: () => change(boxes.map(b => b.value), true) }));
  return field(label, 'dark to light', el('div', { class: 'colours' }, boxes, reset ? el('button', { class: 'b plain', title: 'Back to the colours of the look', onclick: reset }, '×') : null));
}
const part = (title, open, ...kids) => { const d = el('details', { open: open || opened.has(title) }, el('summary', {}, title), el('div', { class: 'body' }, kids)); d.ontoggle = () => { d.open ? opened.add(title) : opened.delete(title); }; return d; };
const opened = new Set();
const after = finished => changed({ commit: finished });

const RANGE = {
  angle: [-180, 180, 1], size: [.2, 8, .05], open: [0, 1], spin: [-180, 180, 1], bend: [-3, 3, .05], leaves: [0, 8, 1], leaf_size: [.3, 7, .05], stem_width: [.3, 3, .05], leaf_width: [.3, 3, .05],
  leaf_lift: [-1, 1.6, .05], shed: [0, 20, .1], visible: [0, 1], breeze: [0, 2, .05], lean: [-5, 5, .1], pairs: [4, 36, 1], width: [.05, 2], rest: [0, 1.4], breathe: [0, 1], tempo: [0, 1],
  yaw: [-180, 180, 1], pitch: [-90, 90, 1], count: [1, 40, 1], fall: [0, 2], drift: [0, 1], tail: [0, 3, .05], look: [-90, 90, 1], tilt: [-40, 40, 1], rings: [0, 8, 1], thickness: [.03, .4], seed: [1, 99, 1],
};
const MOTION = { sway: [0, 2, .05], jiggle: [0, .4, .01], nod: [0, 40, 1], turn: [0, 60, 1], float: [0, 1.5, .05], breathe: [0, .3, .01], speed: [.1, 4, .05] };
const HOW = { grow: 'grows', appear: 'surfaces, letter by letter', still: 'is simply there' };

// settings that change nothing at the moment
const USELESS = {
  card: v => ({ tarot: ['face', 'title', 'words', 'emblem', 'number'], playing: ['arcana', 'title', 'words', 'emblem', 'number'], theme: ['arcana', 'face'] })[v('deck')],
  cards: v => [...(v('arrange') === 'falling' ? [] : ['fall']), ...(v('arrange') === 'fan' ? [] : ['open']), ...(['falling', 'circle', 'wall'].includes(v('arrange')) ? [] : ['tumble']), ...(v('arrange') === 'wall' ? ['count'] : [])],
  figure: v => v('wings') === 'none' ? ['wing_size', 'spread', 'flap', 'lost'] : [],
};
const small = a => (a.size ?? 2) < .5;
/** From where to where the slider of a number goes. */
function rangeOf(a, k, v) {
  const d = kindDoc(a)[k];
  if (k === 'size') return small(a) ? [.01, 1, .01] : RANGE.size;
  if (RANGE[k] && (k === 'yaw' || k === 'pitch' || k === 'angle' || !d?.limits)) return RANGE[k];
  let [lo, hi] = d?.limits || [Math.min(0, v * 2), Math.max(1, v * 3)];
  if (hi - lo > 1000) [lo, hi] = [-360, 360];
  return [lo, hi, d?.whole || hi - lo > 100 ? 1 : hi - lo > 10 ? .1 : .01];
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
    const at = `line ${i + 1}`, kind = el('select', { 'aria-label': `${at}, kind`, onchange: e => { r.kind = e.target.value; r.value = r.kind === 'bar' ? '5' : r.kind === 'words' ? 'always' : undefined; redo(); } },
      [['bar', 'bar'], ['words', 'words'], ['line', 'one line']].map(([v, t]) => el('option', { value: v }, t)));
    kind.value = r.kind;
    const n = el('output', {}, r.value ?? '');
    const range = r.kind === 'bar' ? el('input', { type: 'range', min: '0', max: '10', step: '1', 'aria-label': `${at}, bar`, oninput: e => { r.value = n.textContent = e.target.value; save(); after(false); }, onchange: () => { save(); after(true); } }) : null;
    if (range) range.value = r.value;
    return el('div', { class: 'line' }, box(`${at}, name`, r.name, 40, v => { r.name = v; }), kind,
      el('button', { class: 'b', 'aria-label': `Remove ${at}`, onclick: () => { all_.splice(i, 1); redo(); } }, '×'),
      r.kind === 'bar' ? el('div', { class: 'val' }, range, n) : r.kind === 'words' ? el('div', { class: 'val' }, box(`${at}, words`, r.value, 40, v => { r.value = v.trim() || '-'; })) : null);
  });
  if (all_.length < 5) out.push(el('button', { class: 'b', onclick: () => { all_.push({ kind: 'bar', name: 'our song', value: '10' }); redo(); } }, 'Add a line'));
  return [el('div', { class: 'lines' }, el('span', {}, 'lines'), ...out)];
}
/** The colours a kind of butterfly has in nature. */
const coat = kind => copy(D.collections.flatMap(c => c.things).find(x => x.make.kind_of === kind)?.make.colors);
const WINGS = { flap: 'flapping', beat: 'beats a second', stroke: 'swing', glide: 'gliding', bob: 'bobbing', roam: 'flies about', rest: 'folded at rest', breathe: 'breathing', tempo: 'breaths a second' };
const MANNERS = {
  'sits still': { flap: 0, roam: 0, glide: 0, breathe: 0 }, breathes: { flap: 0, roam: 0, glide: 0, breathe: .5, tempo: .22 }, flutters: { flap: .35, roam: 0, glide: .5, beat: 4, stroke: 70 },
  'flaps on the spot': { flap: 1, roam: 0, glide: 0, stroke: 110 }, 'flies about': { flap: 1, roam: 2, glide: .25, stroke: 100 }, 'glides like a big one': { flap: 1, roam: 1.5, glide: .65, beat: 1.6, stroke: 120 },
};
/** Fields for whatever the engine offers beyond the common ones. */
function rest(s, wanted) {
  const out = [];
  for (const [k, d] of Object.entries(kindDoc(table(s)))) {
    if (k === 'habit' || d.keys || !wanted(k, d) || USELESS[table(s).type]?.(x => get(s, x)).includes(k)) continue;
    const v = get(s, k), go = x => { set(s, k, x); changed(); }, label = words(k);
    if (d.choices) out.push(pick(label, v, d.choices, x => { set(s, k, x); if (k === 'kind_of' && !palette()) set(s, 'colors', coat(x)); changed({ panel: true }); }, d.help));
    else if (typeof d.default === 'boolean') out.push(tick(label, v, go, d.help));
    else if (typeof d.default === 'number') out.push(slider(label, v, rangeOf(table(s), k, v), (x, f) => { set(s, k, x); after(f); }, d.help));
    else if (k === 'words' && table(s).type === 'card') out.push(...lines(s));
    else if (typeof d.default === 'string') {
      const type = f => e => { set(s, k, e.target.value); after(f); }, tag = k === 'words' ? 'textarea' : 'input';
      out.push(field(label, d.help, el(tag, { ...(tag === 'input' ? { type: 'text', value: v } : {}), maxlength: '240', 'aria-label': label, oninput: type(false), onchange: type(true) }, ...(tag === 'textarea' ? [v] : []))));
    } else if (Array.isArray(d.default) && d.default.every(x => typeof x === 'number')) {
      const box = el('input', { type: 'text', value: v.join(', '), placeholder: 'automatic', 'aria-label': label, onchange: () => {
        const n = box.value.split(/[ ,;]+/).filter(Boolean).map(Number);
        if (n.every(isFinite)) { set(s, k, n.length ? n : undefined); changed(); }
      } });
      out.push(field(label, d.help, box));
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
  snow: { 'settles': () => ({ settled: 2.4, ease: 'linear' }) },
  any: { shivers: () => ({ motion: { jiggle: .12 }, back: true }), grows: s => ({ size: round(get(s, 'size') * 1.3), ease: 'spring' }), 'moves over': s => { const p = get(s, 'at'); return { at: [round(p[0] + (p[0] > 0 ? -2 : 2)), p[1], p[2] || 0] }; }, 'turns round': s => 'yaw' in kindDoc(table(s)) ? { yaw: get(s, 'yaw') + 360 } : { angle: get(s, 'angle') + 360 }, dissolves: () => ({ visible: 0 }) },
};
const OWN = ['time', 'back', 'ease'];
function saying(e) {
  if (e.into) return `turns into ${called(e.into)}`;
  const k = Object.keys(e).filter(x => !OWN.includes(x));
  if (k.includes('face') && k.includes('open')) return 'wilts';
  const one = { open: v => v < .5 ? 'closes' : 'opens', shed: () => 'loses petals', visible: v => v < .5 ? 'dissolves' : 'comes back', size: () => 'changes size', angle: v => Math.abs(v) > 180 ? 'turns round' : 'leans over', at: () => 'moves over', colors: () => 'changes colour', face: () => 'turns', look: () => 'turns its head', motion: v => v.jiggle ? 'shivers' : 'moves differently', pose: () => 'strikes a pose', flipped: () => 'turns over', needle: () => 'its needle swings', yaw: () => 'turns', apart: () => 'comes apart', phase: () => 'changes phase', amplitude: () => 'beats differently' };
  return k.map(x => one[x]?.(e[x]) || words(x)).slice(0, 2).join(', ') || 'nothing yet';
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
  if (end > 31.8) tell('This is longer than the 30 seconds a piece can last. Shorten some events.', true);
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
  const d = el('details', { name: first, open: c === D.collections[0] }, el('summary', { title: c.note }, c.title, el('small', {}, String(c.things.filter(x => can(x.make)).length))),
    el('div', { class: 'things' }, c.things.filter(x => can(x.make)).map(x => el('button', { title: x.label, onclick: () => act(x.make) }, el('img', { src: `../media/things/${x.file}.webp`, alt: '', loading: 'lazy' }), x.label))));
  return d;
});
function chooseForm(title, act) {
  const box = $('box');
  box.replaceChildren(el('h2', {}, title), el('div', { class: 'shelf' }, shelf(make => { box.close(); act(make); }, 'forms', m => !m.each)), el('button', { class: 'b', onclick: () => box.close() }, 'Close'));
  box.showModal();
}
function addEvent(s, make) {
  const start = freeFrom(s), e = { time: [start, round(start + 1.6, 1)], ...make(s) };
  if (e.shed) e.time[1] = round(start + 4, 1);
  insert(s, e);
  now = round(Math.min(e.time[1] - (e.back ? .8 : 0), info(S).seconds - 1.5), 2);
  changed({ panel: true }); clock();
}
function eventCard(s, n) {
  const list = thenOf(s), e = list[n], doc = kindDoc(table(s));
  const edit = (f, fin) => { f(thenOf(s, true)[n]); after(fin); };
  const time = spanOf(e), rows = [];
  for (const [k, v] of Object.entries(e)) {
    if (OWN.includes(k)) continue;
    if (k === 'colors') for (const [m, stops] of Object.entries(v)) rows.push(colours(words(m), stops, (c, f) => edit(x => { x.colors[m] = c; }, f)));
    else if (k === 'motion' || k === 'shape') for (const [m, x] of Object.entries(v)) { const box = k === 'motion' ? MOTION[m] : shapeRange(m); if (typeof x === 'number') rows.push(slider(words(m), x, box, (y, f) => edit(q => { q[k][m] = y; }, f))); }
    else if (k === 'pose') for (const [m, [, help, lo, hi]] of Object.entries(doc.pose.keys)) { if (m in v) rows.push(slider(words(m), v[m], [lo, hi, 1], (y, f) => edit(q => { q.pose[m] = y; }, f), help)); }
    else if (typeof v === 'number') rows.push(slider(words(k), v, k === 'angle' || k === 'yaw' ? [-360, 360, 1] : rangeOf(table(s), k, v), (x, f) => edit(q => { q[k] = x; }, f), doc[k]?.help));
    else if (Array.isArray(v)) rows.push(two(words(k), v, x => edit(q => { q[k] = x; }, true), doc[k]?.help, ['x', 'y', 'z']));
  }
  return el('div', { class: 'event' },
    el('header', {}, el('span', {}, saying(e)), el('button', { title: 'Remove this event', 'aria-label': 'Remove this event', onclick: () => { thenOf(s, true).splice(n, 1); changed({ panel: true }); } }, '×')),
    two('seconds', time, v => { if (v[1] > v[0]) { retime(s, n, v); changed({ panel: true }); } else tell('An event has to end after it starts.', true); }, 'start and end'), rows,
    pick('manner', e.ease || ('shed' in e ? 'linear' : 'soft'), ['soft', 'linear', 'snap', 'spring'], v => edit(q => { q.ease = v; }, true)),
    tick('and back', e.back, v => edit(q => { v ? q.back = true : delete q.back; }, true), 'returns to where it was within the time'));
}

// ---------- settings on the right ----------
const paintOf = s => ['flower', 'petals'].includes(table(s).type) ? get(s, 'material') : D.paints[table(s).type][0];
const shapeRange = m => { const d = D.shape[m]; return [d.low ?? 0, d.high ?? 1, Number.isInteger(d.default) && m !== 'heart' ? 1 : .01]; };

function inspector() {
  const p = $('panel'), y = p.parentElement.scrollTop;
  p.replaceChildren(...(!sel ? scenePanel() : sel.caption != null ? captionPanel(sel.caption) : thingPanel(sel)));
  p.parentElement.scrollTop = y;
}
function top(title, ...kids) { return el('header', {}, el('h2', {}, title), el('div', {}, kids)); }

function thingPanel(s) {
  const a = table(s), doc = kindDoc(a), form = become(s), n = form ? 1 : count(a), flower = a.type === 'flower', main = paintOf(s), size = (eventFor(s, 'size') ? null : handles.find(h => h.i === s.i && h.j === s.j && h.n === s.n && h.point === 'at')?.size) ?? get(s, 'size');
  const num = (k, label = words(k)) => k in doc ? slider(label, get(s, k), rangeOf(a, k, get(s, k)), (v, f) => { set(s, k, v); after(f); }, doc[k].help) : null;
  const paint = m => { const mine = inside(s, 'colors')[m]; return colours(words(m === main ? (flower ? 'petals' : m) : m), mine || stopsOf(m), (c, f) => { setIn(s, 'colors', m, c); after(f); }, mine ? () => { setIn(s, 'colors', m, undefined); changed({ panel: true }); } : null); };
  const general = S.glyphs?.materials?.[main], chars = inside(s, 'glyphs')[main] ?? general ?? '', isText = chars.startsWith('text:');
  const type = v => { setIn(s, 'glyphs', main, v); changed({ panel: true }); };
  const motion = inside(s, 'motion'), entrance = get(s, 'entrance'), mode = entrance === 'auto' ? doc.habit.default : entrance, enter = form ? [0, 0] : enterOf(s);
  const face = flower ? get(s, 'face') : null, stage = stageOf(s), special = k => !D.common.includes(k), poses = doc.pose?.keys;
  return [
    top(name(s),
      n > 1 ? el('button', { class: 'b', 'aria-pressed': String(all), title: 'Change the whole group at once', onclick: () => { all = !all; inspector(); } }, all ? `Changing all ${n}` : `Changing 1 of ${n}`) : null,
      form ? null : el('button', { class: 'b', onclick: () => duplicate(s) }, 'Duplicate'), el('button', { class: 'b', onclick: () => remove(s) }, form ? 'Undo the change' : 'Delete')),
    form ? part('How it changes', true, (() => {
      const e = thenOf(s)[s.n], [t0, t1] = spanOf(e), again = v => { retime(s, s.n, v); changed({ panel: true }); };
      return [slider('takes', round(t1 - t0), [.3, 8, .1], (v, f) => { if (f) again([t0, t0 + v]); }, 'seconds from the one to the other'), slider('starts at', round(t0), [0, 29, .1], (v, f) => { if (f) again([v, v + t1 - t0]); }, 'seconds'),
        pick('manner', e.ease || 'linear', ['linear', 'soft', 'snap', 'spring'], v => { thenOf(s, true)[s.n].ease = v; changed(); }),
        el('button', { class: 'b', onclick: () => chooseForm('Turn into something else', make => { const old = get(s, 'at'), events = stageOf(s).events.map(x => x.n), list = thenOf(s, true), next = target(make); list[s.n].into = next.at ? next : { ...next, at: old };
          const stay = list.filter((_, k) => !events.includes(k)); sel = { ...s, n: stay.indexOf(list[s.n]) }; list.splice(0, list.length, ...stay); changed({ panel: true }); }) }, 'Something else')];
    })()) : null,
    part('Shape and place', true,
      flower ? pick('flower', get(s, 'species'), [...Object.keys(D.species), ...Object.keys(S.species || {})], v => { set(s, 'species', v); changed({ panel: true }); }) : null,
      slider('size', size, rangeOf(a, 'size'), (v, f) => { set(s, 'size', v); after(f); }),
      CLOUDS.includes(a.type) ? null : num('angle'), num('open'), face ? field('looks to', 'Drag the dot. The middle looks straight at you.', facePad(face, (v, f) => { set(s, 'face', v); after(f); })) : null,
      slider('nearer', get(s, 'at')[2] || 0, [-5, 5, .1], (v, f) => { const q = get(s, 'at'); set(s, 'at', [q[0], q[1], v]); after(f); }, 'towards you, or behind the others'),
      flower ? tick('stem', get(s, 'stem') !== 'none', v => { set(s, 'stem', v ? 'auto' : 'none'); changed({ panel: true }); }, 'finds its own way up from below the picture') : null,
      flower && get(s, 'stem') !== 'none' ? [num('leaves'), num('leaf_size', 'leaf size'), num('bend', 'stem bend')] : null,
      flower ? null : rest(s, (k, d) => special(k) && !Array.isArray(d.default) && k !== 'material' && !(a.type === 'butterfly' && k in WINGS))),
    a.type === 'butterfly' ? part('Wings', true, el('div', { class: 'chips' }, Object.entries(MANNERS).map(([label, how]) => el('button', { onclick: () => { for (const [k, v] of Object.entries(how)) set(s, k, v); changed({ panel: true }); } }, label))),
      Object.entries(WINGS).map(([k, label]) => num(k, label))) : null,
    poses ? part('Pose', false, el('p', { class: 'hint' }, 'You can also drag the joints on the picture.'), Object.entries(poses).map(([k, [d, help, lo, hi]]) => slider(words(k), inside(s, 'pose')[k] ?? d, [lo, hi, 1], (v, f) => { setIn(s, 'pose', k, v || undefined); after(f); }, help)),
      el('button', { class: 'b', onclick: () => { set(s, 'pose', undefined); changed({ panel: true }); } }, 'Back to the stance')) : null,
    part('Colour and letters', true, paint(main), (flower ? ['core', 'stem', 'leaf'] : D.paints[a.type].slice(1)).filter(m => m !== main).map(paint),
      pick('drawn with', isText ? 'text' : chars in D.glyph_sets ? chars : chars ? 'own' : '', [['', general ? 'as the scene' : `as the scene (${words(option('glyphs', 'set')).slice(0, 14)})`], ['text', 'your own words'], ...(chars && !isText && !(chars in D.glyph_sets) ? [['own', chars]] : []), ...Object.keys(D.glyph_sets)], v => type(v === '' ? undefined : v === 'text' ? 'text:your words here . ' : v)),
      a.type === 'butterfly' && palette() && coat(get(s, 'kind_of')) ? el('button', { class: 'b', title: 'The colours this butterfly has in nature. The next palette takes them back.', onclick: () => { set(s, 'colors', coat(get(s, 'kind_of'))); changed({ panel: true }); } }, 'Colours from nature') : null,
      isText ? el('textarea', { 'aria-label': 'Your own words', maxlength: '600', oninput: e => { setIn(s, 'glyphs', main, 'text:' + (e.target.value.trim() ? e.target.value.replace(/\s*$/, ' ') : 'flower ')); after(false); }, onchange: remember }, chars.slice(5).trimEnd()) : null),
    form ? null : part('Arrives', false,
      pick('it', mode, Object.entries(HOW), v => { set(s, 'entrance', v); changed({ panel: true }); }),
      mode === 'still' ? null : two('seconds', enter.map(v => round(v)), v => { if (v[1] > v[0]) { set(s, 'enter', v); changed(); } else tell('It has to finish after it starts.', true); })),
    part('Moves', false, Object.entries(MOTION).map(([k, r]) => slider(k, motion[k] ?? (k === 'speed' ? 1 : 0), r, (v, f) => { setIn(s, 'motion', k, v === (k === 'speed' ? 1 : 0) ? undefined : v); after(f); }, doc.motion.keys[k][1])),
      num('breeze'), tick('alive', get(s, 'alive'), v => { set(s, 'alive', v); changed(); }, doc.alive.help)),
    part('And then', true, stage.events.map(x => eventCard(s, x.n)),
      el('div', { class: 'chips' }, Object.entries({ ...(EVENTS[a.type] || {}), ...EVENTS.any }).map(([label, make]) => el('button', { onclick: () => addEvent(s, make) }, '+ ' + label))),
      stage.after ? el('button', { class: 'b turns', onclick: () => visit({ i: s.i, j: s.j, n: stage.after.n }) }, `${saying(stage.after.e)} at ${from(stage.after.e)} s`) : null,
      el('button', { class: 'b main turns', onclick: () => chooseForm(`Turn ${name(s)} into`, make => addChange(s, make)) }, stage.after ? 'Turn into something else before that' : 'Turn into something else')),
    flower ? part('Petals in detail', false, Object.entries(D.shape).filter(([k]) => k !== 'open').map(([k, d]) => {
      const base = { ...(D.species[get(s, 'species')] || S.species?.[get(s, 'species')] || {}), ...inside(s, 'shape') }, v = base[k] ?? d.default;
      if (typeof v === 'boolean') return tick(words(k), v, x => { setIn(s, 'shape', k, x); changed(); }, d.help);
      if (Array.isArray(v)) return two(words(k), v, x => { setIn(s, 'shape', k, x); changed(); }, d.help + ' (heart, rim)', ['heart', 'rim']);
      return slider(words(k), v, shapeRange(k), (x, f) => { setIn(s, 'shape', k, x); after(f); }, d.help);
    })) : null,
    part('Everything else', false, rest(s, (k, d) => !['at', 'size', 'angle', 'enter', 'entrance', 'alive', 'breeze', ...(flower ? ['species', 'face', 'open', 'stem', 'leaves', 'leaf_size', 'bend'] : [])].includes(k) && (flower || !special(k) || Array.isArray(d.default) || k === 'material'))),
  ].filter(Boolean);
}
function facePad(face, change) {
  const dot = el('i'), pad = el('div', { class: 'pad', tabindex: '0', role: 'group', 'aria-label': 'Direction the flower looks. Use the arrow keys.' }, dot);
  let len = Math.hypot(...face) || 1, x = face[0] / len, y = face[1] / len;
  const put = () => { dot.style.left = `${50 + x * 46}%`; dot.style.top = `${50 - y * 46}%`; };
  const send = f => change([round(x), round(y), round(Math.sqrt(Math.max(.02, 1 - x * x - y * y)))], f);
  const to = e => { const b = pad.getBoundingClientRect(); x = ((e.clientX - b.left) / b.width - .5) / .46; y = (.5 - (e.clientY - b.top) / b.height) / .46; const r = Math.hypot(x, y); if (r > .98) { x *= .98 / r; y *= .98 / r; } put(); };
  pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); to(e); send(false); pad.onpointermove = m => { to(m); send(false); }; pad.onpointerup = () => { pad.onpointermove = null; send(true); }; };
  pad.onkeydown = e => { const d = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); const a = clamp(x + d[0], -.9, .9), b = clamp(y + d[1], -.9, .9); if (Math.hypot(a, b) < .98) { x = a; y = b; } put(); send(true); } };
  put();
  return pad;
}

function captionPanel(n) {
  const c = S.caption[n], v = k => c[k] ?? D.caption[k].default, go = (k, x, f = true) => { c[k] = x; after(f); overlay(); };
  return [
    top('words', el('button', { class: 'b', onclick: () => { S.caption.splice(n, 1); sel = null; changed({ panel: true }); } }, 'Delete')),
    part('Text', true, el('textarea', { 'aria-label': 'Text', maxlength: '300', oninput: e => go('text', e.target.value, false), onchange: remember }, v('text')),
      slider('size', v('size'), [14, 160, 1], (x, f) => go('size', x, f)), pick('style', v('font'), [['italic', 'italic'], ['serif', 'serif'], ['mono', 'typewriter'], ['mono-bold', 'typewriter, bold']], x => go('font', x)),
      pick('lines up', v('align'), ['left', 'center', 'right'], x => go('align', x)), slider('strength', v('opacity'), [0, 1], (x, f) => go('opacity', x, f)),
      slider('spacing', v('track'), [0, .5], (x, f) => go('track', x, f)), two('seconds', v('enter'), x => { if (x[1] > x[0]) go('enter', x); }, 'when the letters surface'), two('gone by', c.leave?.length ? c.leave : [info(S).seconds, info(S).seconds], x => { if (x[1] > x[0]) go('leave', x); else { delete c.leave; changed({ panel: true }); } }, 'when it goes again, for a second line to follow')),
  ];
}

const FORMATS = { '1080x1920': 'tall 9:16', '1080x1350': 'portrait 4:5', '1080x1080': 'square', '1920x1080': 'wide 16:9' };
function scenePanel() {
  const { w, h, seconds } = info(S), o = option;
  const num = (sec, k, r, label = words(k)) => slider(label, o(sec, k), r, (v, f) => { section(sec)[k] = v; after(f); }, D.sections[sec][k].help);
  const scroll = o('scroll', 'show'), text = o('scroll', 'text'), cell = o('glyphs', 'cell');
  return [
    top('the scene'),
    palettes(),
    part('Frame', true, pick('format', `${w}x${h}`, Object.entries(FORMATS), v => {
      const [nw, nh] = v.split('x').map(Number), k = (nh / nw) / (h / w), c = section('camera');       // keep as much of the height in view
      Object.assign(section('piece'), { width: nw, height: nh }); c.zoom = o('camera', 'zoom').map(z => round(z * k, 3));
      changed({ panel: true }); fit();
    }),
      slider('length', seconds, [4, 30, 1], (v, f) => { section('piece').seconds = v; if (now > v) { now = v - 1.5; clock(); } after(f); }, 'seconds'),
      two('zoom', o('camera', 'zoom'), v => { section('camera').zoom = v; changed(); }, 'at the start and at the end'), two('turn', o('camera', 'yaw'), v => { section('camera').yaw = v; changed(); }, 'degrees around the subject, at the start and at the end'),
      num('piece', 'wind', [0, 2, .05], 'breeze')),
    part('Letters', true, pick('drawn with', o('glyphs', 'set'), [...Object.keys(D.glyph_sets), ...(o('glyphs', 'set') in D.glyph_sets ? [] : [o('glyphs', 'set')])], v => { section('glyphs').set = v; changed({ panel: true }); }),
      slider('letter size', cell[0], [4, 24, 2], (v, f) => { section('glyphs').cell = [v, 2 * Math.round(v * 1.7 / 2)]; after(f); }), num('glyphs', 'structure', [0, 1], 'follow shape'),
      pick('weight', o('glyphs', 'font'), [['mono', 'regular'], ['mono-bold', 'bold']], v => { section('glyphs').font = v; changed(); })),
    part('Code in the background', false, tick('show', scroll, v => { section('scroll').show = v; changed({ panel: true }); }, 'the source code of the engine runs behind the flower'),
      scroll ? [num('scroll', 'cover', [0, 1], 'covers'), pick('from', o('scroll', 'side'), ['bottom', 'top', 'left', 'right'], v => { section('scroll').side = v; changed(); }), num('scroll', 'fade', [0, 1], 'gradient'), num('scroll', 'opacity', [0, 1], 'strength'),
        num('scroll', 'speed', [-200, 200, 5]), num('scroll', 'size', [10, 60, 1]),
        pick('shows', ['engine', 'piece'].includes(text) ? text : 'own', [['engine', 'the code of the engine'], ['piece', 'the recipe of this piece'], ['own', 'your own words']], v => { section('scroll').text = v === 'own' ? 'your own words' : v; changed({ panel: true }); }),
        ['engine', 'piece'].includes(text) ? null : el('textarea', { 'aria-label': 'Words in the background', oninput: e => { section('scroll').text = (e.target.value.trim() || 'words') + ' '; after(false); }, onchange: remember }, text.trimEnd())] : null),
    part('Words on the picture', true, (S.caption || []).map((c, n) => el('button', { class: 'b', onclick: () => choose({ caption: n }) }, (c.text || '…').split('\n')[0].slice(0, 30))), el('div', { class: 'chips' }, el('button', { onclick: addCaption }, '+ add a line'))),
    part('Light and finish', false, ['ambient', 'diffuse', 'shadow', 'through'].map(k => slider(k, S.look?.light?.[k] ?? look().light[k], [0, 1.4], (v, f) => { (section('look').light ||= {})[k] = v; after(f); })),
      [['halation', .4], ['grain', .06], ['vignette', .6]].map(([k, m]) => slider(k, S.look?.finish?.[k] ?? look().finish[k], [0, m, .002], (v, f) => { (section('look').finish ||= {})[k] = v; after(f); })),
      pick('begins', o('opening', 'mode'), [['develop', 'letters surface'], ['none', 'at once']], v => { section('opening').mode = v; changed(); }),
      pick('ends', o('ending', 'mode'), [['undevelop', 'letters dissolve'], ['fade', 'fades'], ['cut', 'cuts']], v => { section('ending').mode = v; changed(); })),
  ];
}
function addCaption() {
  (S.caption ||= []).push({ text: 'a few quiet words', at: [.08, S.caption.length ? .5 : .93], enter: [Math.max(1, round(info(S).seconds * .4, 1)), round(info(S).seconds * .55, 1)] });
  sel = { caption: S.caption.length - 1 }; changed({ panel: true });
}

// ---------- adding, copying, removing ----------
function room() { if (things().length < 24) return true; tell('24 things are the most one picture takes.', true); return false; }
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
  if (things().length < 2) return tell('A picture needs at least one thing. Add another before you delete this one.', true);
  if (grouped(a) && count(a) > 1 && !all) { a.places?.splice(s.j, 1); a.each?.splice(s.j, 1); } else S.actor.splice(s.i, 1);
  sel = null; all = false; handles = []; changed({ panel: true });
}
function layers() {
  $('layers').replaceChildren(el('li', {}, el('button', { 'aria-current': String(!sel), onclick: () => choose(null) }, 'The scene')),
    ...forms().map(s => el('li', {}, el('button', { class: s.n != null ? 'in form' : count(actor(s)) > 1 ? 'in' : '', 'aria-current': String(same(s, sel)), onclick: () => visit(s) }, (s.n != null ? '→ ' : '') + name(s)))),
    ...(S.caption || []).map((c, n) => el('li', {}, el('button', { 'aria-current': String(sel?.caption === n), onclick: () => choose({ caption: n }) }, `“${(c.text || '').split('\n')[0]}”`))));
}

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
      const b = i.getBoundingClientRect(), k = T / track.clientWidth, x0 = e.clientX, end = b.width > 18 && b.right - e.clientX < 8;
      let v = time; timeline.held = true;
      i.onpointermove = m => { const d = (m.clientX - x0) * k; v = end ? [time[0], round(Math.max(time[0] + .1, time[1] + d), 1)] : [round(Math.max(0, time[0] + d), 1), round(Math.max(0, time[0] + d) + time[1] - time[0], 1)]; lay(v); };
      i.onpointerup = () => { timeline.held = false; i.onpointermove = null; if (v !== time) { write(v); changed({ panel: true }); } else tap?.(); };
    };
    track.append(i);
  };
  const row = (s, label) => { const t = el('div', { class: 'track' }); const r = el('div', { class: 'row' + (sel && sel.i === s.i && sel.j === s.j && sel.caption === s.caption ? ' on' : '') }, el('span', {}, label), t); r.onpointerdown = () => s.i == null ? choose(s) : visit(s); return [r, t]; };
  const ruler = el('div', { class: 'track ruler', title: 'Drag to look at another moment' }, Array.from({ length: Math.floor(T) + 1 }, (_, n) => n % (T > 16 ? 2 : 1) ? null : el('b', { style: `left:${pct(n)}` }, String(n))));
  const seek = e => { const b = ruler.getBoundingClientRect(); go(clamp((e.clientX - b.left) / b.width, 0, 1) * T); };
  ruler.onpointerdown = e => { ruler.setPointerCapture(e.pointerId); stop(); seek(e); ruler.onpointermove = seek; ruler.onpointerup = () => { ruler.onpointermove = null; }; };
  const rows = [el('div', { class: 'row' }, el('span', { class: 'hint' }, 'seconds'), ruler)];
  for (const s of things()) {
    const [r, t] = row(s, name(s)), ent = get(s, 'entrance'), mode = ent === 'auto' ? kindDoc(actor(s)).habit.default : ent;
    if (mode !== 'still') bar(t, enterOf(s), '', `${name(s)} arrives`, v => { const keep = all; all = false; set(s, 'enter', v); all = keep; });
    const moved = n => v => { const keep = all; all = false; retime(s, n, v); all = keep; };
    changesOf(s).forEach(({ e, n }, k, list) => {
      const [, end] = spanOf(e), until = list[k + 1] ? from(list[k + 1].e) : T, form = { ...s, n };
      const label = el('b', { class: 'form' + (same(form, sel) ? ' on' : ''), style: `left:${pct(end)};width:calc(${pct(until)} - ${pct(end)})` }, called(e.into));
      label.onpointerdown = ev => { ev.stopPropagation(); visit(form); };
      t.append(label);
      bar(t, spanOf(e), 'turn' + (same(form, sel) ? ' on' : ''), `${saying(e)}: drag to move it, drag its end to make it slower`, moved(n), () => visit(form));
    });
    thenOf(s).forEach((e, n) => { if (!e.into) bar(t, spanOf(e), 'then', saying(e), moved(n), () => visit(formAt(s, from(e) + .01))); });
    rows.push(r);
  }
  (S.caption || []).forEach((c, n) => { const [r, t] = row({ caption: n }, `“${(c.text || '').split('\n')[0]}”`); bar(t, c.enter || [3, 5], '', 'the words surface', v => { c.enter = v; }); rows.push(r); });
  const line = el('div', { class: 'head', id: 'head' });
  box.replaceChildren(...rows, line);
  box.scrollTop = y;
  clock();
}
function clock() {
  const T = info(S).seconds, t = player.playing ? player.t : now, line = $('head'), track = $('rows').querySelector('.track');
  $('clock').textContent = `${t.toFixed(1)} / ${T} s`;
  if (line && track) { line.style.left = `${track.offsetLeft + t / T * track.clientWidth}px`; line.style.height = `${$('rows').scrollHeight}px`; }
  if (player.failed) { const why = player.failed.message; stop(); tell(why, true); }
  $('state').textContent = player.playing && player.share < 1 ? `setting type, ${Math.round(player.share * 100)}%` : '';
}
function go(t) { now = round(clamp(t, 0, info(S).seconds - .05), 2); player.t = now; clock(); paint(); }
function start() { player.load(copy(S)); player.t = now >= info(S).seconds - 2 ? 0 : now; player.play(); $('play').textContent = 'Pause'; overlay(); clock(); }
function stop() { if (!player.playing) return; player.pause(); now = round(player.t, 2); $('play').textContent = 'Play'; clock(); paint(); }
$('play').onclick = () => player.playing ? stop() : start();

// ---------- link and files ----------
const asCode = url => { const g = gift(S); showQR($('box'), url, { line: g ? SAYS[g.lang].name(g.to) : '', file: filename(S) }); };
const viewer = code => new URL(`../${doorOf(S)}/#${code}`, location.href.split('#')[0]).href;
$('share').onclick = async () => {
  const box = $('box'), input = el('input', { readonly: true, 'aria-label': 'Link', onfocus: e => e.target.select() }), done = el('span', { role: 'status' }), visit = el('a', { class: 'b', target: '_blank', rel: 'noopener' }, 'Open it');
  const link = async () => { input.value = visit.href = viewer(await pack(S)); };
  const put = async () => { await link(); try { await navigator.clipboard.writeText(input.value); done.textContent = 'Copied.'; } catch { input.focus(); done.textContent = 'Press Ctrl or Cmd C to copy.'; } };
  const g = S.gift || { to: '', note: '', from: '', lang: /^tr/i.test(navigator.language) ? 'tr' : 'en' }, wrapped = el('div', { class: 'wrap' });
  const write = (k, v) => { g[k] = v; S.gift = g; done.textContent = ''; link(); };
  const line = (k, label, hint) => el('label', {}, label, el(k === 'note' ? 'textarea' : 'input', { ...(k === 'note' ? { rows: 3 } : { type: 'text' }), maxlength: MOST[k], placeholder: hint, oninput: e => write(k, e.target.value), onchange: remember }, k === 'note' ? g.note || '' : null));
  const fields = () => {
    const rows = [line('to', 'For', 'Nora'), line('note', 'Note', 'open before your coffee gets cold'), line('from', 'Signed', 'me')];
    for (const [n, k] of [[0, 'to'], [2, 'from']]) rows[n].querySelector('input').value = g[k] || '';
    wrapped.replaceChildren(el('label', { class: 'on' }, el('input', { type: 'checkbox', checked: !!S.gift, onchange: async e => { if (e.target.checked) S.gift = g; else delete S.gift; remember(); done.textContent = ''; await link(); fields(); } }), 'Wrap it as a gift'),
      ...(S.gift ? [...rows, el('label', {}, 'Language', el('select', { onchange: e => { write('lang', e.target.value); remember(); } }, [['en', 'English'], ['tr', 'Türkçe']].map(([v, t]) => el('option', { value: v, selected: g.lang === v }, t))))] : [el('p', { class: 'hint' }, 'The link opens on an envelope with their name. Your note comes after the flower. In a messenger the link shows only an envelope, and a short link also their name.')]));
  };
  fields(); await link();
  box.replaceChildren(el('h2', {}, 'Share this piece'), el('p', {}, 'Whoever opens the link sees it drawn live, and can make their own version. Changes you make later need a new link.'), wrapped,
    el('div', { class: 'line' }, input, el('button', { class: 'b main', onclick: put }, 'Copy')),
    el('p', { class: 'line' }, el('button', { class: 'b', onclick: brief }, 'Make a short link'), el('button', { class: 'b', onclick: () => asCode(input.value) }, 'QR code')),
    el('p', { class: 'hint' }, 'The whole piece, your words included, is stored in the link itself. It is not uploaded anywhere. A short link needs an account, because the piece is then stored with us.'),
    el('div', { class: 'line' }, visit, navigator.share && matchMedia('(pointer: coarse)').matches ? el('button', { class: 'b', onclick: () => navigator.share({ url: input.value }).catch(() => {}) }, 'Send') : null, el('button', { class: 'b', onclick: () => box.close() }, 'Close'), done));
  box.showModal();
};
/** The short link shows what was saved last, so it stays right when the piece changes. */
async function brief(e) {
  const box = $('box'), b = e.target;
  b.disabled = true;
  try {
    if ((!work.id || dirty()) && !await keep('A short link points to a piece in your account.')) return;
    if (!work.shared) { await api('POST', `/pieces/${work.id}/share`, { on: true }); work.shared = true; }
    const url = new URL(`/p/${work.id}`, location.origin).href, done = el('span', { role: 'status' });
    box.replaceChildren(el('h2', {}, 'Your short link'), el('p', {}, 'Whoever has it sees the piece as you saved it last. When you save changes, the link shows them too. You can take it back under My pieces.'),
      el('div', { class: 'line' }, el('input', { readonly: true, value: url, 'aria-label': 'Short link', onfocus: x => x.target.select() }), el('button', { class: 'b main', onclick: async () => { try { await navigator.clipboard.writeText(url); done.textContent = 'Copied.'; } catch { done.textContent = 'Press Ctrl or Cmd C to copy.'; } } }, 'Copy')),
      el('div', { class: 'line' }, el('a', { class: 'b', href: url, target: '_blank', rel: 'noopener' }, 'Open it'), el('button', { class: 'b', onclick: () => asCode(url) }, 'QR code'), el('button', { class: 'b', onclick: () => box.close() }, 'Close'), done));
    if (!box.open) box.showModal();
  } catch (err) { if (box.open) box.close(); tell(err.message, true); } finally { b.disabled = false; }
}
const menu = v => { $('menu').hidden = !v; $('download').setAttribute('aria-expanded', String(v)); };
$('download').onclick = e => { e.stopPropagation(); menu($('menu').hidden); };
addEventListener('click', e => { if (!$('menu').contains(e.target)) menu(false); });
$('menu').onclick = async e => {
  const what = e.target.closest('button')?.dataset.get;
  if (!what) return;
  menu(false); stop();
  const state = copy(S), json = JSON.stringify(state), file = filename(state);
  try {
    if (what === 'toml') save(new Blob([(await engine.run({ kind: 'toml', state: json }, { urgent: true })).toml], { type: 'text/plain' }), file + '.toml');
    if (what === 'png') { const r = await engine.run({ kind: 'full', state: json, t: now, width: 1080 }, { urgent: true }), c = el('canvas'); show(c, r); c.toBlob(b => save(b, file + '.png')); }
    if (what === 'mp4') await film(state, file);
  } catch (err) { tell(err.message, true); }
};
export async function film(state, file) {
  const box = $('box'), stopper = new AbortController(), bar = el('progress', { max: 1, value: 0 }), left = el('p', { class: 'hint' }, 'This takes about a minute. Keep the page open.'), t0 = performance.now();
  box.replaceChildren(el('h2', {}, 'Setting every letter'), bar, left, el('button', { class: 'b', onclick: () => stopper.abort() }, 'Stop'));
  box.oncancel = () => stopper.abort();
  box.showModal();
  try {
    const blob = await engine.video(state, info(state), { signal: stopper.signal, progress: p => { bar.value = p; if (p > .08) left.textContent = `${Math.ceil((performance.now() - t0) / p * (1 - p) / 1000)} seconds left. Keep the page open.`; } });
    save(blob, file + '.mp4');
    tell(`Saved ${file}.mp4, ${(blob.size / 1e6).toFixed(1)} MB`);
    return blob;
  } catch (e) { if (e.name !== 'AbortError') throw e; } finally { box.oncancel = null; box.close(); }
}

// ---------- start ----------
$('undo').onclick = () => travel(past, future);
$('redo').onclick = () => travel(future, past);
$('title').oninput = e => { section('piece').title = e.target.value; };
$('title').onchange = remember;
addEventListener('keydown', e => {
  const typing = e.target.matches('input:not([type=range]):not([type=checkbox]), textarea, select'), cmd = e.metaKey || e.ctrlKey;
  if (cmd && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? travel(future, past) : travel(past, future); return; }
  if (typing || $('box').open) return;
  if (cmd && e.key.toLowerCase() === 'd' && sel?.i != null) { e.preventDefault(); duplicate(sel); }
  if (cmd) return;
  if (e.key === ' ' && !e.target.matches('button, summary, input')) { e.preventDefault(); player.playing ? stop() : start(); }
  if (e.key === 'Escape') choose(null);
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel?.i != null) { e.preventDefault(); remove(sel); }
  const d = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key];
  if (d && sel?.i != null && !e.target.matches('input, .pad')) { e.preventDefault(); const k = e.shiftKey ? 5 : 1; set(sel, 'at', plus(get(sel, 'at'), d[0] * k, d[1] * k)); changed(); }
});
$('scenes').append(...D.presets.map(p => el('button', { title: p.title, 'aria-label': `Start from ${p.title}`, onclick: () => begin(p.state) }, el('img', { src: `../media/${p.name}.webp`, alt: '', loading: 'lazy' }))));
$('things').append(...shelf(add, 'things'));

async function arrive() {
  const query = new URLSearchParams(location.search), wanted = query.get('scene'), id = query.get('p'), preset = D.presets.find(p => p.name === wanted) || D.presets[0], left = drafts.all();
  if (location.hash.length > 1) {
    const code = location.hash.slice(1), d = left.find(x => x.code === code);
    try { return begin(await unpack(code), d ? { ...d, unsaved: true } : { id }); } catch (e) { begin(preset.state); return tell(e.message, true); }
  }
  if (id) {
    try { const r = await api('GET', `/pieces/${encodeURIComponent(id)}`); return begin(r.piece, r); }
    catch (e) { begin(preset.state); return tell(e.status === 401 ? 'Log in under My pieces to open this one.' : e.message, true); }
  }
  if (!wanted && left.length) try { begin(await unpack(left[0].code), { ...left[0], unsaved: true }); return tell('Here is what you were working on'); } catch { drafts.drop(left[0].key); }
  begin(preset.state);
}
addEventListener('hashchange', arrive);
arrive();
