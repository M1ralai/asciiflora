import D from './data.js';
import { Engine, Player, DRAFT, info, show, save, filename } from './engine.js';
import { pack, unpack } from './share.js';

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
const kindDoc = a => D.actors[a.type];
const fallback = (a, k) => kindDoc(a)[k]?.default ?? D.every_actor[k]?.default;
function get(s, k) {
  const a = actor(s), v = own(s)[k] ?? (k === 'at' ? a.places?.[s.j] : undefined) ?? a[k];
  if (v !== undefined) return v;
  if (k === 'enter' || k === 'size') return fallback(a, k);
  return fallback(a, k);
}
/** Where a change is written: the actor, or one member of a group. */
function home(s) {
  const a = actor(s);
  if (!grouped(a) || all) return a;
  if (!a.each) a.each = Array.from({ length: count(a) }, () => ({}));
  return a.each[s.j];
}
function set(s, k, v) {
  const a = actor(s), h = home(s);
  if (k === 'at' && a.places) { a.places[s.j] = v[2] ? v : v.slice(0, 2); return; }
  if (all && a.each) a.each.forEach(e => delete e[k]);
  v === undefined ? delete h[k] : h[k] = v;
}
function setIn(s, k, key, v) {
  const h = home(s), box = { ...(h[k] || {}) };
  if (all && actor(s).each) actor(s).each.forEach(e => { if (e[k]) delete e[k][key]; });
  v === undefined ? delete box[key] : box[key] = v;
  Object.keys(box).length ? h[k] = box : delete h[k];
}
const inside = (s, k) => ({ ...(actor(s)[k] || {}), ...(own(s)[k] || {}) });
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
  const n = thenOf(s).findLastIndex(e => k in e && !e.back && [].concat(e.time)[0] < now);
  return n < 0 ? null : { get: () => thenOf(s)[n][k], set: v => { const keep = all; all = false; thenOf(s, true)[n][k] = v; all = keep; } };
}
const name = s => { const a = actor(s); return a.type === 'flower' ? get(s, 'species') : a.kind_of || a.type; };
const things = () => S.actor.flatMap((a, i) => Array.from({ length: count(a) }, (_, j) => ({ i, j })));
const same = (a, b) => a && b && a.i === b.i && a.j === b.j && a.caption === b.caption;
const section = k => (S[k] ||= {});
const option = (k, o) => S[k]?.[o] ?? D.sections[k][o].default;
const look = () => D.looks[S.look?.name || 'nocturne'];
const stopsOf = m => S.look?.materials?.[m] || (m === 'clay' ? stopsOf('body') : look().materials[m] || S.look?.materials?.default || look().materials.default);

// ---------- drawing ----------
const engine = new Engine({
  step: s => { $('boot').hidden = !s; if (s) $('boot').firstElementChild.textContent = s; else paint(); },
  broken: why => { $('boot').hidden = true; tell(`The engine could not start: ${why}. Reload the page to try again.`, true); },
});
const canvas = $('canvas'), player = new Player(engine, canvas, { time: () => clock() });
let need = false, busy = false, sharp = 0, dragging = false, now = 6;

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
      if (!dragging) { handles = r.handles; overlay(); }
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
  linkTimer = setTimeout(async () => history.replaceState(null, '', '#' + await pack(S)), 300);
}
function travel(from, to) {
  if (!from.length) return;
  to.push(committed);
  committed = from.pop(); S = JSON.parse(committed);
  if (sel && !exists(sel)) sel = null;
  buttons(); keepLink(); everything();
}
const exists = s => s.caption != null ? S.caption?.[s.caption] : S.actor[s.i] && s.j < count(S.actor[s.i]);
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
const CLOUDS = ['petals', 'motes'];                  // nothing to turn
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
    const on = sel && sel.i === h.i && sel.j === h.j, r = radius(h);
    const hit = svg('circle', { cx: h.cx * W, cy: h.cy * H, r, class: 'hit' });
    hit.onpointerdown = e => dragThing(e, h);
    o.append(hit, svg('circle', { cx: h.cx * W, cy: h.cy * H, r, class: 'ring' + (on ? ' on' : '') }));
  }
  for (const h of handles) {
    if (!sel || sel.i !== h.i || !S.actor[h.i]) continue;
    if (h.point === 'at' && sel.j === h.j) {
      const r = radius(h) * .7071, k = svg('rect', { x: h.cx * W + r - 6, y: h.cy * H + r - 6, width: 12, height: 12, class: 'knob' });
      k.onpointerdown = e => resize(e, h);
      o.append(k);
      if (!CLOUDS.includes(actor(h).type)) {
        const far = radius(h) + 24, d = h.angle * Math.PI / 180, spot = s => [h.cx * W + s * far * Math.sin(d), h.cy * H - s * far * Math.cos(d)];
        if (!dragging) { const [x, y] = spot(1); const m = $('stage').getBoundingClientRect(), b = $('sheet').getBoundingClientRect(), X = b.left + x, Y = b.top + y; h.side = X > m.left + 8 && X < m.right - 8 && Y > m.top + 8 && Y < m.bottom - 8 ? 1 : -1; }      // on the other side when it would be out of reach
        const [x, y] = spot(h.side), [ex, ey] = [h.cx * W + (x - h.cx * W) * (far - 24) / far, h.cy * H + (y - h.cy * H) * (far - 24) / far];
        const turner = svg('circle', { cx: x, cy: y, r: 7, class: 'knob turn' });
        turner.append(svg('title', {})); turner.firstChild.textContent = 'Drag to turn. Hold Shift for steps of 15 degrees.';
        turner.onpointerdown = e => rotate(e, h);
        o.append(svg('line', { x1: ex, y1: ey, x2: x, y2: y, class: 'ring on' }), turner);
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
  choose({ i: h.i, j: h.j });
  const a = actor(h), whole = h.point === 'tie' || (e.shiftKey && grouped(a)), from = copy(a);
  const mates = handles.filter(x => x.i === h.i).map(x => ({ x, from: { ...x } }));
  // `at` on the picture can differ from `at` in the piece while an event moves the thing, so steps are added to the piece
  const event = whole ? null : eventFor(h, 'at'), start = copy(event ? event.get() : get(h, 'at'));
  follow(e, (dx, dy) => {
    const wx = h.back[0] * dx + h.back[1] * dy, wy = h.back[2] * dx + h.back[3] * dy;
    for (const m of mates) if (whole ? h.point === 'at' || m.x.point === 'tie' : m.x === h) { m.x.x = m.from.x + dx; m.x.y = m.from.y + dy; m.x.cx = m.from.cx + dx; m.x.cy = m.from.cy + dy; }
    if (event) { event.set(plus(start, wx, wy)); return; }
    if (!whole) { const keep = all; all = false; set(h, 'at', plus(start, wx, wy)); all = keep; return; }
    if (h.point === 'at') {
      if (from.places) a.places = from.places.map(p => plus(p, wx, wy));
      if (from.each) a.each.forEach((x, n) => { if (from.each[n].at) x.at = plus(from.each[n].at, wx, wy); });
    }
    for (const k of ['tie', 'root']) if (from[k]?.length) a[k] = plus(from[k], wx, wy);
  });
}
function resize(e, h) {
  const W = $('sheet').clientWidth, event = eventFor(h, 'size'), first = h.size, r0 = first * h.unit * W;
  follow(e, (dx, dy) => {
    const v = round(clamp(first * Math.max(.05, (r0 * .7071 + (dx * W + dy * $('sheet').clientHeight) / 2) / (r0 * .7071)), actor(h).type === 'motes' ? .01 : .2, 14));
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
function dragCaption(e, n) {
  choose({ caption: n });
  const c = S.caption[n], at = c.at || [.08, .93];
  follow(e, (dx, dy) => { c.at = [round(clamp(at[0] + dx, 0, 1), 3), round(clamp(at[1] + dy, 0, 1), 3)]; });
}
$('stage').addEventListener('pointerdown', e => { if (e.target === $('over') || e.target === $('stage')) choose(null); });

function choose(s) { if (same(s, sel)) return; sel = s; all = false; layers(); inspector(); timeline(); overlay(); }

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
  count: [1, 40, 1], fall: [0, 2], drift: [0, 1], tail: [0, 3, .05], look: [-90, 90, 1], tilt: [-40, 40, 1], rings: [0, 8, 1], thickness: [.03, .4], seed: [1, 99, 1],
};
const MOTION = { sway: [0, 2, .05], jiggle: [0, .4, .01], nod: [0, 40, 1], turn: [0, 60, 1], float: [0, 1.5, .05], breathe: [0, .3, .01], speed: [.1, 4, .05] };
const HOW = { grow: 'grows', appear: 'surfaces, letter by letter', still: 'is simply there' };

/** Fields for whatever the engine offers beyond the common ones. */
function rest(s, skip) {
  const out = [];
  for (const [k, d] of Object.entries(kindDoc(actor(s)))) {
    if (skip.includes(k) || k === 'habit' || d.keys) continue;
    const v = get(s, k), go = x => { set(s, k, x); changed(); }, label = words(k);
    if (d.choices) out.push(pick(label, v, d.choices, go, d.help));
    else if (typeof d.default === 'boolean') out.push(tick(label, v, go, d.help));
    else if (typeof d.default === 'number') out.push(slider(label, v, RANGE[k] || [Math.min(0, v * 2), Math.max(1, v * 3)], (x, f) => { set(s, k, x); after(f); }, d.help));
    else if (Array.isArray(d.default) && d.default.every(x => typeof x === 'number')) {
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
    closes: () => ({ open: .1 }), wilts: s => ({ open: .5, face: [.4, -.5, .7], colors: { [paintOf(s)]: ['#4a4038', '#b8a898'] } }), 'loses petals': () => ({ shed: 5, ease: 'linear' }),
    'changes colour': s => ({ colors: { [paintOf(s)]: ['#1c3f8f', '#8fb0ff'] } }), 'looks away': () => ({ face: [.8, .2, .5] }),
  },
  cat: { 'looks right': () => ({ look: 55, tilt: -12, ease: 'spring' }), 'looks left': () => ({ look: -55, tilt: 12, ease: 'spring' }), 'looks ahead': () => ({ look: 0, tilt: 0 }) },
  any: { shivers: () => ({ motion: { jiggle: .12 }, back: true }), grows: s => ({ size: round(get(s, 'size') * 1.3), ease: 'spring' }), 'moves over': s => { const p = get(s, 'at'); return { at: [round(p[0] + (p[0] > 0 ? -2 : 2)), p[1], p[2] || 0] }; }, 'turns round': s => ({ angle: get(s, 'angle') + 360 }), dissolves: () => ({ visible: 0 }) },
};
const OWN = ['time', 'back', 'ease'];
function saying(e) {
  const k = Object.keys(e).filter(x => !OWN.includes(x));
  if (k.includes('face') && k.includes('open')) return 'wilts';
  const one = { open: v => v < .5 ? 'closes' : 'opens', shed: () => 'loses petals', visible: v => v < .5 ? 'dissolves' : 'comes back', size: () => 'changes size', angle: v => Math.abs(v) > 180 ? 'turns round' : 'leans over', at: () => 'moves over', colors: () => 'changes colour', face: () => 'turns', look: () => 'turns its head', motion: v => v.jiggle ? 'shivers' : 'moves differently' };
  return k.map(x => one[x]?.(e[x]) || words(x)).slice(0, 2).join(', ') || 'nothing yet';
}
function addEvent(s, make) {
  const list = thenOf(s, true), last = Math.max(enterOf(s)[1], ...list.map(e => [].concat(e.time).at(-1)));
  const start = round(Math.max(last + .8, 0), 1), e = { time: [start, round(start + 1.6, 1)], ...make(s) };
  if (e.shed) e.time[1] = round(start + 4, 1);
  list.push(e);
  const end = e.time[1] + 1.8;
  if (end > info(S).seconds) section('piece').seconds = Math.min(30, Math.ceil(end));
  now = round(Math.min(e.time[1] - (e.back ? .8 : 0), info(S).seconds - 1.5), 2);
  changed({ panel: true }); clock();
}
function eventCard(s, n) {
  const list = thenOf(s), e = list[n], doc = kindDoc(actor(s));
  const edit = (f, fin) => { f(thenOf(s, true)[n]); after(fin); };
  const time = Array.isArray(e.time) ? e.time : [e.time, e.time + 1], rows = [];
  for (const [k, v] of Object.entries(e)) {
    if (OWN.includes(k)) continue;
    if (k === 'colors') for (const [m, stops] of Object.entries(v)) rows.push(colours(words(m), stops, (c, f) => edit(x => { x.colors[m] = c; }, f)));
    else if (k === 'motion' || k === 'shape') for (const [m, x] of Object.entries(v)) { const box = k === 'motion' ? MOTION[m] : shapeRange(m); if (typeof x === 'number') rows.push(slider(words(m), x, box, (y, f) => edit(q => { q[k][m] = y; }, f))); }
    else if (typeof v === 'number') rows.push(slider(words(k), v, (k === 'angle' ? [-360, 360, 1] : RANGE[k]) || [0, Math.max(1, v * 2)], (x, f) => edit(q => { q[k] = x; }, f), doc[k]?.help));
    else if (Array.isArray(v)) rows.push(two(words(k), v, x => edit(q => { q[k] = x; }, true), doc[k]?.help, ['x', 'y', 'z']));
  }
  return el('div', { class: 'event' },
    el('header', {}, el('span', {}, saying(e)), el('button', { title: 'Remove this event', 'aria-label': 'Remove this event', onclick: () => { thenOf(s, true).splice(n, 1); changed({ panel: true }); } }, '×')),
    two('seconds', time, v => { if (v[1] > v[0]) edit(q => { q.time = v; }, true); else tell('An event has to end after it starts.', true); }, 'start and end'), rows,
    pick('manner', e.ease || ('shed' in e ? 'linear' : 'soft'), ['soft', 'linear', 'snap', 'spring'], v => edit(q => { q.ease = v; }, true)),
    tick('and back', e.back, v => edit(q => { v ? q.back = true : delete q.back; }, true), 'returns to where it was within the time'));
}

// ---------- settings on the right ----------
const paintOf = s => ({ flower: () => get(s, 'material'), petals: () => get(s, 'material'), butterfly: () => 'wing', cat: () => 'wing', vase: () => 'clay', motes: () => 'mote', fern: () => 'leaf', leaf: () => 'leaf', branch: () => 'leaf' })[actor(s).type]?.() || 'petal';
const PAINTS = { flower: ['core', 'stem', 'leaf'], butterfly: ['body'], branch: ['stem'], fern: ['stem'] };
const shapeRange = m => { const d = D.shape[m]; return [d.low ?? 0, d.high ?? 1, Number.isInteger(d.default) && m !== 'heart' ? 1 : .01]; };

function inspector() {
  const p = $('panel'), y = p.parentElement.scrollTop;
  p.replaceChildren(...(!sel ? scenePanel() : sel.caption != null ? captionPanel(sel.caption) : thingPanel(sel)));
  p.parentElement.scrollTop = y;
}
function top(title, ...kids) { return el('header', {}, el('h2', {}, title), el('div', {}, kids)); }

function thingPanel(s) {
  const a = actor(s), doc = kindDoc(a), n = count(a), flower = a.type === 'flower', main = paintOf(s), size = (eventFor(s, 'size') ? null : handles.find(h => h.i === s.i && h.j === s.j && h.point === 'at')?.size) ?? get(s, 'size');
  const num = (k, label = words(k)) => k in doc ? slider(label, get(s, k), RANGE[k], (v, f) => { set(s, k, v); after(f); }, doc[k].help) : null;
  const paint = m => { const mine = inside(s, 'colors')[m]; return colours(words(m === main ? (flower ? 'petals' : m) : m), mine || stopsOf(m), (c, f) => { setIn(s, 'colors', m, c); after(f); }, mine ? () => { setIn(s, 'colors', m, undefined); changed({ panel: true }); } : null); };
  const general = S.glyphs?.materials?.[main], chars = inside(s, 'glyphs')[main] ?? general ?? '', isText = chars.startsWith('text:');
  const type = v => { setIn(s, 'glyphs', main, v); changed({ panel: true }); };
  const motion = inside(s, 'motion'), entrance = get(s, 'entrance'), mode = entrance === 'auto' ? doc.habit.default : entrance, enter = enterOf(s);
  const face = get(s, 'face');
  return [
    top(name(s),
      n > 1 ? el('button', { class: 'b', 'aria-pressed': String(all), title: 'Change the whole group at once', onclick: () => { all = !all; inspector(); } }, all ? `Changing all ${n}` : `Changing 1 of ${n}`) : null,
      el('button', { class: 'b', onclick: () => duplicate(s) }, 'Duplicate'), el('button', { class: 'b', onclick: () => remove(s) }, 'Delete')),
    part('Shape and place', true,
      flower ? pick('flower', get(s, 'species'), [...Object.keys(D.species), ...Object.keys(S.species || {})], v => { set(s, 'species', v); changed({ panel: true }); }) : null,
      slider('size', size, a.type === 'motes' ? [.01, .3, .01] : RANGE.size, (v, f) => { set(s, 'size', v); after(f); }),
      CLOUDS.includes(a.type) ? null : num('angle'), num('open'), face ? field('looks to', 'Drag the dot. The middle looks straight at you.', facePad(face, (v, f) => { set(s, 'face', v); after(f); })) : null,
      slider('nearer', get(s, 'at')[2] || 0, [-5, 5, .1], (v, f) => { const q = get(s, 'at'); set(s, 'at', [q[0], q[1], v]); after(f); }, 'towards you, or behind the others'),
      flower ? tick('stem', get(s, 'stem') !== 'none', v => { set(s, 'stem', v ? 'auto' : 'none'); changed({ panel: true }); }, 'finds its own way up from below the picture') : null,
      flower && get(s, 'stem') !== 'none' ? [num('leaves'), num('leaf_size', 'leaf size'), num('bend', 'stem bend')] : null,
      ['look', 'tilt', 'tail', 'lean', 'pairs', 'count', 'fall', 'drift', 'rest', 'form', 'leaf_shape'].filter(k => k in doc && !flower).map(k => doc[k].choices ? pick(words(k), get(s, k), doc[k].choices, v => { set(s, k, v); changed(); }) : num(k))),
    part('Colour and letters', true, paint(main), (PAINTS[a.type] || []).filter(m => m !== main).map(paint),
      pick('drawn with', isText ? 'text' : chars in D.glyph_sets ? chars : chars ? 'own' : '', [['', general ? 'as the scene' : `as the scene (${words(option('glyphs', 'set')).slice(0, 14)})`], ['text', 'your own words'], ...(chars && !isText && !(chars in D.glyph_sets) ? [['own', chars]] : []), ...Object.keys(D.glyph_sets)], v => type(v === '' ? undefined : v === 'text' ? 'text:your words here . ' : v)),
      isText ? el('textarea', { 'aria-label': 'Your own words', maxlength: '600', oninput: e => { setIn(s, 'glyphs', main, 'text:' + (e.target.value.trim() ? e.target.value.replace(/\s*$/, ' ') : 'flower ')); after(false); }, onchange: remember }, chars.slice(5).trimEnd()) : null),
    part('Arrives', false,
      pick('it', mode, Object.entries(HOW), v => { set(s, 'entrance', v); changed({ panel: true }); }),
      mode === 'still' ? null : two('seconds', enter.map(v => round(v)), v => { if (v[1] > v[0]) { set(s, 'enter', v); changed(); } else tell('It has to finish after it starts.', true); })),
    part('Moves', false, Object.entries(MOTION).map(([k, r]) => slider(k, motion[k] ?? (k === 'speed' ? 1 : 0), r, (v, f) => { setIn(s, 'motion', k, v === (k === 'speed' ? 1 : 0) ? undefined : v); after(f); }, doc.motion.keys[k][1])),
      num('breeze'), tick('alive', get(s, 'alive'), v => { set(s, 'alive', v); changed(); }, doc.alive.help)),
    part('And then', true, thenOf(s).map((_, k) => eventCard(s, k)),
      el('div', { class: 'chips' }, Object.entries({ ...(EVENTS[a.type] || {}), ...EVENTS.any }).map(([label, make]) => el('button', { onclick: () => addEvent(s, make) }, '+ ' + label)))),
    flower ? part('Petals in detail', false, Object.entries(D.shape).filter(([k]) => k !== 'open').map(([k, d]) => {
      const base = { ...(D.species[get(s, 'species')] || S.species?.[get(s, 'species')] || {}), ...inside(s, 'shape') }, v = base[k] ?? d.default;
      if (typeof v === 'boolean') return tick(words(k), v, x => { setIn(s, 'shape', k, x); changed(); }, d.help);
      if (Array.isArray(v)) return two(words(k), v, x => { setIn(s, 'shape', k, x); changed(); }, d.help + ' (heart, rim)', ['heart', 'rim']);
      return slider(words(k), v, shapeRange(k), (x, f) => { setIn(s, 'shape', k, x); after(f); }, d.help);
    })) : null,
    part('Everything else', false, rest(s, ['at', 'size', 'angle', 'enter', 'entrance', 'alive', 'motion', 'species', 'shape', 'face', 'open', 'stem', 'leaves', 'leaf_size', 'bend', 'breeze', ...(flower ? [] : ['look', 'tilt', 'tail', 'lean', 'pairs', 'count', 'fall', 'drift', 'rest', 'form', 'leaf_shape'])])),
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
    part('Look', true, el('div', { class: 'looks' }, Object.entries(D.looks).map(([k, l]) => el('button', { title: `${k}: ${l.note}`, 'aria-label': k, 'aria-pressed': String((S.look?.name || 'nocturne') === k), style: `background:${l.ground}`, onclick: () => { S.look = { ...S.look, name: k }; delete S.look.ground; delete S.look.text; changed({ panel: true }); fit(); } },
      ['petal', 'petal_alt', 'leaf'].map(m => el('i', { style: `background:${(l.materials[m] || l.materials.default).at(-1 - (l.mode === 'ink'))|| l.materials.default[0]}` }))))),
      el('p', { class: 'hint' }, D.looks[S.look?.name || 'nocturne'].note),
      field('ground', '', el('div', { class: 'colours' }, el('input', { type: 'color', 'aria-label': 'ground', value: S.look?.ground || look().ground, oninput: e => { section('look').ground = e.target.value; fit(); after(false); }, onchange: remember })))),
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
const NEW = {
  butterfly: { type: 'butterfly', size: 2, at: [1, 3, 1.4], head: [.3, .9, .1], rest: .25, come_from: [7, 9, 3], enter: [1.5, 4.5] },
  moth: { type: 'butterfly', kind_of: 'moth', size: 2.2, at: [-1, 3, 1.4], head: [-.25, .92, .1], rest: .2, breathe: .4, tempo: .16, enter: [1.5, 4.5] },
  fern: { type: 'fern', at: [1, -9.2, -.6], size: 8, lean: 2.6, enter: [0, 4.5] }, leaf: { type: 'leaf', at: [0, -2, 0], size: 3.5, enter: [.4, 3] },
  branch: { type: 'branch', at: [-1.5, -9, 0], size: 4, enter: [.2, 4.5] }, petals: { type: 'petals', at: [0, 4, 1], size: .7, count: 6, spread: [3, 2], enter: [2, 8] },
  motes: { type: 'motes', at: [0, 0, 0], size: .05, count: 14, enter: [1, 4] }, cat: { type: 'cat', at: [-1.6, -4.8, 0], size: 2.2 }, vase: { type: 'vase', at: [0, -6.9, 0], size: 2.4 },
};
function room() { if (things().length < 24) return true; tell('24 things are the most one picture takes.', true); return false; }
function add(kind) {
  if (!room()) return;
  const n = things().length, spot = [[1.2, 2.6], [-2.2, .4], [2.4, -1.2], [-.6, 5], [-2.8, 4], [3, 4.6]][n % 6];
  S.actor.push(copy(NEW[kind] || { type: 'flower', species: kind, at: [...spot, 0], size: 1.8, face: kind === 'tulip' ? [-.2, .93, .32] : [-.25, .5, .8], enter: [.3, 4], seed: 1 + n }));
  if (NEW[kind]) S.actor.at(-1).at = plus(S.actor.at(-1).at, (n % 3) * .4, 0);
  sel = { i: S.actor.length - 1, j: 0 }; changed({ panel: true });
}
function duplicate(s) {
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
  const a = actor(s);
  if (things().length < 2) return tell('A picture needs at least one thing. Add another before you delete this one.', true);
  if (grouped(a) && count(a) > 1 && !all) { a.places?.splice(s.j, 1); a.each?.splice(s.j, 1); } else S.actor.splice(s.i, 1);
  sel = null; all = false; handles = []; changed({ panel: true });
}
function layers() {
  $('layers').replaceChildren(el('li', {}, el('button', { 'aria-current': String(!sel), onclick: () => choose(null) }, 'The scene')),
    ...things().map(s => el('li', {}, el('button', { class: count(actor(s)) > 1 ? 'in' : '', 'aria-current': String(same(s, sel)), onclick: () => choose(s) }, name(s)))),
    ...(S.caption || []).map((c, n) => el('li', {}, el('button', { 'aria-current': String(sel?.caption === n), onclick: () => choose({ caption: n }) }, `“${(c.text || '').split('\n')[0]}”`))));
}

// ---------- time ----------
function timeline() {
  if (timeline.held) return;
  const T = info(S).seconds, pct = v => `${clamp(v / T, 0, 1) * 100}%`, box = $('rows'), y = box.scrollTop;
  const bar = (track, time, cls, title, write) => {
    const i = el('i', { class: cls, title });
    const lay = v => { i.style.left = pct(v[0]); i.style.width = `calc(${pct(v[1])} - ${pct(v[0])})`; };
    lay(time);
    i.onpointerdown = e => {
      e.preventDefault(); e.stopPropagation(); i.setPointerCapture(e.pointerId);
      const b = i.getBoundingClientRect(), k = T / track.clientWidth, x0 = e.clientX, end = b.width > 18 && b.right - e.clientX < 8;
      let v = time; timeline.held = true;
      i.onpointermove = m => { const d = (m.clientX - x0) * k; v = end ? [time[0], round(Math.max(time[0] + .1, time[1] + d), 1)] : [round(Math.max(0, time[0] + d), 1), round(Math.max(0, time[0] + d) + time[1] - time[0], 1)]; lay(v); };
      i.onpointerup = () => { timeline.held = false; i.onpointermove = null; if (v !== time) { write(v); changed({ panel: true }); } };
    };
    track.append(i);
  };
  const row = (s, label) => { const t = el('div', { class: 'track' }); const r = el('div', { class: 'row' + (same(s, sel) ? ' on' : '') }, el('span', {}, label), t); r.onpointerdown = () => choose(s); return [r, t]; };
  const ruler = el('div', { class: 'track ruler', title: 'Drag to look at another moment' }, Array.from({ length: Math.floor(T) + 1 }, (_, n) => n % (T > 16 ? 2 : 1) ? null : el('b', { style: `left:${pct(n)}` }, String(n))));
  const seek = e => { const b = ruler.getBoundingClientRect(); go(clamp((e.clientX - b.left) / b.width, 0, 1) * T); };
  ruler.onpointerdown = e => { ruler.setPointerCapture(e.pointerId); stop(); seek(e); ruler.onpointermove = seek; ruler.onpointerup = () => { ruler.onpointermove = null; }; };
  const rows = [el('div', { class: 'row' }, el('span', { class: 'hint' }, 'seconds'), ruler)];
  for (const s of things()) {
    const [r, t] = row(s, name(s)), ent = get(s, 'entrance'), mode = ent === 'auto' ? kindDoc(actor(s)).habit.default : ent;
    if (mode !== 'still') bar(t, enterOf(s), '', `${name(s)} arrives`, v => { const keep = all; all = false; set(s, 'enter', v); all = keep; });
    thenOf(s).forEach((e, n) => bar(t, Array.isArray(e.time) ? e.time : [e.time, e.time + 1], 'then', saying(e), v => { const keep = all; all = false; thenOf(s, true)[n].time = v; all = keep; }));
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
const viewer = code => new URL(`../v/#${code}`, location.href.split('#')[0]).href;
$('share').onclick = async () => {
  const url = viewer(await pack(S)), box = $('box'), input = el('input', { readonly: true, value: url, 'aria-label': 'Link', onfocus: e => e.target.select() });
  const done = el('span', { role: 'status' });
  const put = async () => { try { await navigator.clipboard.writeText(url); done.textContent = 'Copied.'; } catch { input.focus(); done.textContent = 'Press Ctrl or Cmd C to copy.'; } };
  box.replaceChildren(el('h2', {}, 'Share this piece'), el('p', {}, 'Whoever opens the link sees it drawn live, and can make their own version. Changes you make later need a new link.'),
    el('div', { class: 'line' }, input, el('button', { class: 'b main', onclick: put }, 'Copy')),
    el('p', { class: 'hint' }, 'The whole piece, your words included, is stored in the link itself. It is not uploaded anywhere.'),
    el('div', { class: 'line' }, el('a', { class: 'b', href: url, target: '_blank', rel: 'noopener' }, 'Open it'), navigator.share && matchMedia('(pointer: coarse)').matches ? el('button', { class: 'b', onclick: () => navigator.share({ url, title: S.piece?.title }).catch(() => {}) }, 'Send') : null, el('button', { class: 'b', onclick: () => box.close() }, 'Close'), done));
  box.showModal(); put();
};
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
$('scenes').append(...D.presets.map(p => el('button', { title: p.title, 'aria-label': `Start from ${p.title}`, onclick: () => open(p.state) }, el('img', { src: `../media/${p.name}.webp`, alt: '', loading: 'lazy' }))));
$('things').append(...[...Object.keys(D.species), ...Object.keys(NEW)].map(k => el('button', { title: `Add ${k}`, onclick: () => add(k) }, el('img', { src: `../media/things/${k}.webp`, alt: '' }), k)));

async function arrive() {
  const wanted = new URLSearchParams(location.search).get('scene'), preset = D.presets.find(p => p.name === wanted) || D.presets[0];
  if (location.hash.length > 1) {
    try { return open(await unpack(location.hash)); } catch (e) { open(preset.state); return tell(e.message, true); }
  }
  open(preset.state);
}
addEventListener('hashchange', arrive);
arrive();
