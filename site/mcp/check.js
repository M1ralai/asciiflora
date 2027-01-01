// Checks a recipe with the rules of the engine (asciiflora/piece.py, timeline.py, morph.py) and of the website (bridge.py), without drawing it.
// tests/test_mcp.py compares the verdicts with the real engine. data.js is written by site/build.py.
import D from './data.js';
import { EMOJI } from '../src/assets/share.js';

const EASES = ['soft', 'linear', 'snap', 'spring'], FIXED = ['seed', 'enter', 'entrance', 'alive'], REPEAT = Object.keys(D.repeat);
const SIZES = ['1080x1920', '1080x1350', '1080x1080', '1920x1080'];
const isNumber = v => typeof v === 'number' && Number.isFinite(v), isTable = v => !!v && typeof v === 'object' && !Array.isArray(v);
const say = v => JSON.stringify(v), has = (o, k) => Object.hasOwn(o, k);

function near(word, words) {
  const far = (a, b) => {
    let row = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = next; }
    return row[b.length];
  };
  const best = words.map(w => [far(String(word).toLowerCase(), w.toLowerCase()), w]).sort((a, b) => a[0] - b[0])[0];
  return best && best[0] <= Math.max(1, best[1].length * .4) ? best[1] : null;
}

/** The names on the menu: { thing: "blue morpho", size: 2 } -> { type: "butterfly", kind_of: "blue morpho", ..., size: 2 } */
export const THINGS = Object.fromEntries(D.collections.flatMap(c => c.things.map(t => [t.label, t.make])));

function expand(a, wrong, where, inside = false) {
  if (!isTable(a) || !has(a, 'thing')) return a;
  const { thing, ...rest } = a, name = Object.keys(THINGS).find(n => n.toLowerCase() === String(thing).toLowerCase());
  if (!name) { const hint = near(thing, Object.keys(THINGS)); wrong(`${where}: there is no thing ${say(thing)}${hint ? `, did you mean ${say(hint)}?` : '. read_guide lists all of them'}`); return a; }
  const make = structuredClone(THINGS[name]);
  if (inside) for (const k of ['places', 'each', 'stagger', 'vary', 'then', 'enter', 'at']) delete make[k];
  if (has(rest, 'at') || has(rest, 'places')) { delete make.places; delete make.each; if (has(rest, 'places')) delete make.at; }
  return { ...make, ...rest };
}

/** -> { piece, problems, notes }. The piece is ready for a link if there are no problems. */
export function check(given) {
  const problems = [], wrong = text => { if (!problems.includes(text)) problems.push(text); };
  const known = (table, allowed, where) => Object.keys(table).filter(k => {
    if (allowed.includes(k)) return true;
    const hint = near(k, allowed);
    wrong(`${where}: unknown key ${say(k)}${hint ? `, did you mean ${say(hint)}?` : `. Allowed: ${allowed.join(', ')}`}`);
    return false;
  });
  const typed = (v, d, where) => {
    if (typeof d === 'boolean') { if (typeof v !== 'boolean') wrong(`${where} must be true or false, got ${say(v)}`); }
    else if (typeof d === 'number') { if (!isNumber(v)) wrong(`${where} must be a number, got ${say(v)}`); }
    else if (typeof d === 'string') { if (typeof v !== 'string') wrong(`${where} must be text, got ${say(v)}`); else if (v.length > 2000) wrong(`${where} is longer than 2000 characters`); }
    else if (Array.isArray(d)) {
      if (!Array.isArray(v)) wrong(`${where} must be a list, got ${say(v)}`);
      else if (d.length && v.length !== d.length) wrong(`${where} needs ${d.length} values, got ${v.length}`);
      else if (d.length && d.every(isNumber) && !v.every(isNumber)) wrong(`${where} must contain numbers, got ${say(v)}`);
      else if (v.length > 60) wrong(`${where} has more than 60 entries`);
      else return true;
      return false;
    } else if (!isTable(v)) wrong(`${where} must be a table, got ${say(v)}`);
    else return true;
    return typeof v === typeof d && !Array.isArray(v);
  };
  const colours = (v, where, allowed) => {
    if (!isTable(v)) return wrong(`${where} must be a table such as {"petal": ["#5a1524", "#c2706b"]}`);
    for (const k of known(v, allowed, where)) if (!Array.isArray(v[k]) || !v[k].length || !v[k].every(c => /^#[0-9a-f]{6}$/i.test(c))) wrong(`${where}.${k} must be a list of colours, dark to light, like ["#5a1524", "#c2706b"], got ${say(v[k])}`);
  };
  const sets = (v, where) => { if (isTable(v)) for (const k of known(v, D.materials, where)) if (typeof v[k] !== 'string' || !v[k] || v[k] === 'text:') wrong(`${where}.${k} must be a character set, like "text:your words "`); else if (EMOJI.test(v[k])) wrong(`${where}.${k}: emoji cannot be drawn, everything here is made of letters. ♥ ★ ☀ ♪ can`); };
  const position = (p, where) => { if (!Array.isArray(p) || p.length < 2 || p.length > 3 || !p.every(isNumber)) { wrong(`${where} must be [x, y] or [x, y, z], got ${say(p)}`); return false; } return true; };
  const keyed = (v, spec, where) => {
    if (!isTable(v)) return wrong(`${where} must be a table, got ${say(v)}`);
    for (const k of known(v, Object.keys(spec), where)) {
      const { default: d, low, high, whole } = spec[k], pair = Array.isArray(d), list = pair && Array.isArray(v[k]) ? v[k] : [v[k]];
      if (typeof d === 'boolean') { if (typeof v[k] !== 'boolean') wrong(`${where}.${k} must be true or false, got ${say(v[k])}`); continue; }
      if ((Array.isArray(v[k]) && (!pair || list.length !== 2)) || !list.every(isNumber)) wrong(`${where}.${k} must be a number${pair ? ' or [heart, rim]' : ''}, got ${say(v[k])}`);
      else if (list.some(x => x < low || x > high)) wrong(`${where}.${k} must be between ${low} and ${high}, got ${say(v[k])}`);
      else if (whole && !Number.isInteger(list[0])) wrong(`${where}.${k} must be a whole number, got ${say(v[k])}`);
    }
  };
  const section = (v, spec, where) => { if (!isTable(v)) return wrong(`${where} must be a table`); for (const k of known(v, Object.keys(spec), where)) if (typed(v[k], spec[k].default, `${where}.${k}`) && k === 'seed' && !(Number.isInteger(v[k]) && v[k] >= 0 && v[k] < 1e9)) wrong(`${where}.seed must be a whole number from 0`); };
  const range = (v, low, high, where) => { if (isNumber(v) && (v < low || v > high)) wrong(`${where} must be between ${low} and ${high}, got ${v}`); };

  if (typeof given === 'string') { try { given = JSON.parse(given); } catch { return { problems: ['piece must be a JSON object'], notes: [] }; } }
  if (!isTable(given)) return { problems: ['piece must be a JSON object with at least "actor": [...]'], notes: [] };
  const s = structuredClone(given);
  known(s, [...Object.keys(D.sections), 'look', 'caption', 'actor', 'species'], 'piece');

  // sections
  s.piece ??= {}; s.look ??= {}; s.glyphs ??= {};
  if (isTable(s.piece)) { delete s.piece.plugins; delete s.piece.fps; }                          // the website decides both
  for (const [k, spec] of Object.entries(D.sections)) if (has(s, k)) section(s[k], spec, k);
  if (problems.some(p => /must be a table$/.test(p))) return { problems, notes: [] };
  const P = s.piece, size = `${P.width ?? 1080}x${P.height ?? 1920}`;
  if (!SIZES.includes(size)) wrong(`piece.width and piece.height: ${size} is not one of ${SIZES.join(', ')}`);
  range(P.seconds, 2, 30, 'piece.seconds'); range(P.cadence, 5, 15, 'piece.cadence'); range(P.wind, 0, 2, 'piece.wind');
  if (isTable(s.look)) {
    known(s.look, ['name', 'ground', 'text', 'mode', 'materials', 'light', 'finish'], 'look');
    s.look.name ??= 'nocturne';
    const look = D.looks[s.look.name];
    if (!look) wrong(`look.name: ${say(s.look.name)} is not one of ${Object.keys(D.looks).join(', ')}`);
    for (const k of ['ground', 'text']) if (has(s.look, k) && !/^#[0-9a-f]{6}$/i.test(s.look[k])) wrong(`look.${k} must be a colour like "#11304f"`);
    if (has(s.look, 'mode') && !['light', 'ink'].includes(s.look.mode)) wrong('look.mode must be "light" (bright on dark) or "ink" (dark on paper)');
    if (has(s.look, 'materials')) colours(s.look.materials, 'look.materials', [...D.materials, 'default']);
    for (const k of ['light', 'finish']) if (has(s.look, k) && look) { if (!isTable(s.look[k])) wrong(`look.${k} must be a table`); else for (const n of known(s.look[k], Object.keys(look[k]), `look.${k}`)) typed(s.look[k][n], look[k][n], `look.${k}.${n}`); }
  } else wrong('look must be a table, like {"name": "nocturne"}');
  const G = s.glyphs;
  if (Array.isArray(G.cell) && G.cell.every(isNumber)) { if (G.cell.some(v => v < 4 || v > 40)) wrong('glyphs.cell must be between 4 and 40 pixels'); G.cell = G.cell.map(v => 2 * Math.round(v / 2)); }
  if (has(G, 'edge') && !['type', 'drawn'].includes(G.edge)) wrong('glyphs.edge must be "type" or "drawn"');
  range(G.structure, 0, 1, 'glyphs.structure'); range(G.mix, 0, 1, 'glyphs.mix'); range(G.variation, 0, .15, 'glyphs.variation');
  if (has(G, 'materials')) sets(G.materials, 'glyphs.materials');
  const C = s.camera || {};
  for (const z of Array.isArray(C.zoom) ? C.zoom : []) range(z, .15, 6, 'camera.zoom');
  if (Array.isArray(C.center_to) && C.center_to.length && (C.center_to.length !== 2 || !C.center_to.every(isNumber))) wrong('camera.center_to must be [x, y]');
  const font = (box, where) => { if (box.font !== undefined && !D.fonts.includes(box.font)) wrong(`${where}.font: ${say(box.font)} is not one of ${D.fonts.join(', ')}`); };
  font(G, 'glyphs'); if (s.scroll) font(s.scroll, 'scroll');
  if (s.scroll?.side && !['bottom', 'top', 'left', 'right'].includes(s.scroll.side)) wrong('scroll.side must be bottom, top, left or right');
  if (s.opening?.mode !== undefined && !['develop', 'none'].includes(s.opening.mode)) wrong('opening.mode must be "develop" or "none"');
  if (s.ending?.mode !== undefined && !['undevelop', 'fade', 'cut'].includes(s.ending.mode)) wrong('ending.mode must be "undevelop", "fade" or "cut"');
  if (has(s, 'caption')) {
    if (isTable(s.caption)) s.caption = [s.caption];
    if (!Array.isArray(s.caption)) wrong('caption must be a list of tables');
    else {
      if (s.caption.length > 6) wrong('6 captions are the most');
      s.caption.forEach((c, i) => {
        const at = `caption ${i + 1}`;
        section(c, D.caption, at);
        if (!isTable(c)) return;
        font(c, at); range(c.size, 8, 300, `${at}.size`);
        if (c.align !== undefined && !['left', 'center', 'right'].includes(c.align)) wrong(`${at}.align must be left, center or right`);
        if (Array.isArray(c.leave) && c.leave.length && (c.leave.length !== 2 || !c.leave.every(isNumber))) wrong(`${at}.leave must be [start, end] in seconds`);
      });
    }
  }
  const species = {};
  if (has(s, 'species')) {
    if (!isTable(s.species)) wrong('species must be a table of names');
    else for (const [name, shape] of Object.entries(s.species)) {
      if (!isTable(shape)) { wrong(`species.${name} must be a table`); continue; }
      const { based_on, ...rest } = shape;
      if (based_on !== undefined && !D.species.includes(based_on) && !has(species, based_on)) wrong(`species.${name}: based_on ${say(based_on)} is not one of ${[...D.species, ...Object.keys(species)].join(', ')}`);
      keyed(rest, D.shape, `species.${name}`);
      species[name] = true;
    }
  }

  // things
  const fields = (raw, doc, where) => {
    for (const k of known(raw, [...Object.keys(doc), ...REPEAT], where)) {
      const at = `${where}.${k}`;
      if (['at', 'root', 'tie'].includes(k)) {
        if (Array.isArray(raw[k]) && !raw[k].length && k !== 'at') continue;
        if (position(raw[k], at) && raw[k].length === 2) raw[k] = [...raw[k], 0];
        continue;
      }
      if (k === 'colors') { colours(raw[k], at, D.materials); continue; }
      if (!typed(raw[k], has(D.repeat, k) ? D.repeat[k].default : doc[k].default, at)) continue;
      if (k === 'glyphs') { sets(raw[k], at); continue; }
      if (has(D.repeat, k)) continue;
      const d = doc[k];
      if (d.choices && !d.choices.includes(raw[k]) && !(k === 'species' && has(species, raw[k]))) { const hint = near(raw[k], d.choices); wrong(`${at}: ${say(raw[k])} is not one of ${d.choices.join(', ')}${hint ? `. Did you mean ${say(hint)}?` : ''}`); }
      if (d.limits) range(raw[k], ...d.limits, at);
      else if (k === 'size') range(raw[k], .01, 20, at);
      if (k === 'count' && !d.limits) range(raw[k], 0, 60, at);
      if (k === 'leaves') range(raw[k], 0, 12, at);
      if (d.whole && isNumber(raw[k]) && !Number.isInteger(raw[k])) wrong(`${at} must be a whole number, got ${raw[k]}`);
      if (d.keys) keyed(raw[k], d.keys, at);
      if (k === 'seed') range(raw[k], 0, 1e9, at);
      if (k === 'leaf_at' && !raw[k].every(isNumber)) wrong(`${at} must contain numbers`);
      if (k === 'enter' && raw[k][0] >= raw[k][1]) wrong(`${at} must be [start, end] with start before end, got ${say(raw[k])}`);
    }
  };
  const docOf = kind => D.actors[kind];
  /** The events of one thing. What follows an `into` belongs to the new thing. */
  const events = (list, params, doc, where) => {
    if (list.length > 24) return wrong(`${where}: 24 events for one thing are the most`);
    const all = [];
    list.forEach((e, i) => {
      const at = `${where}.then ${i + 1}`;
      if (!isTable(e)) return wrong(`${at} must be a table`);
      if (isNumber(e.time)) e.time = [e.time, e.time + (has(e, 'into') ? 1.5 : 1)];
      if (!Array.isArray(e.time) || e.time.length !== 2 || !e.time.every(isNumber) || e.time[0] >= e.time[1]) return wrong(`${at} needs time = [start, end] in seconds, start before end, got ${say(e.time)}`);
      if (e.ease !== undefined && !EASES.includes(e.ease)) wrong(`${at}.ease: ${say(e.ease)} is not one of ${EASES.join(', ')}`);
      all.push([e, at]);
    });
    all.sort((a, b) => a[0].time[0] - b[0].time[0]);
    let busy = -1;
    for (const [e, at] of all) {
      if (has(e, 'into')) {
        const extra = Object.keys(e).filter(k => !['into', 'time', 'ease'].includes(k));
        if (extra.length) wrong(`${at}: write ${say(extra[0])} inside into, an event with into has only time and ease beside it`);
        e.into = expand(e.into, wrong, `${at}.into`, true);
        if (!isTable(e.into) || !has(e.into, 'type')) { wrong(`${at}: into needs a thing or a type, like {"thing": "blue morpho"}`); return; }
        if (e.time[0] < busy) wrong(`${at}: this change starts at ${e.time[0]} s, before the last one has ended at ${busy} s`);
        busy = e.time[1];
        const { type, ...into } = e.into, own = docOf(type);
        if (!own) { wrong(`${at}: type ${say(type)} is not one of ${Object.keys(D.actors).join(', ')}`); return; }
        for (const k of ['places', 'each', 'stagger', 'vary', 'then']) if (has(into, k)) wrong(`${at}: ${k} does not belong inside into. Later events are entries of then`);
        fields(into, own, `${at}.into`);
        e.into = { type, ...into };
        params = into; doc = own;
        continue;
      }
      const { time, back, ease, ...to } = e;
      if (back !== undefined && typeof back !== 'boolean') wrong(`${at}.back must be true or false`);
      if (!Object.keys(to).length) { wrong(`${at} changes nothing. Add a parameter with its new value, such as "open": 0.2`); continue; }
      for (const [k, v] of Object.entries(to)) {
        const d = doc[k];
        if (k === 'colors') { colours(v, `${at}.colors`, D.materials); continue; }
        if (!d && has(doc.motion.keys, k)) { wrong(`${at}: write it as "motion": {${say(k)}: ${say(v)}}`); continue; }
        if (!d || FIXED.includes(k)) {
          const can = Object.keys(doc).filter(n => !FIXED.includes(n) && !doc[n].steady && !doc[n].whole && (typeof doc[n].default === 'number' || Array.isArray(doc[n].default) || doc[n].keys)), hint = near(k, can);
          wrong(`${at}: ${say(k)} cannot be changed${hint ? `, did you mean ${say(hint)}?` : `. Possible: colors, ${can.join(', ')}`}`); continue;
        }
        if (d.keys) {
          keyed(v, d.keys, `${at}.${k}`);
          if (isTable(v)) for (const n of Object.keys(v)) if (has(d.keys, n) && (n === 'speed' || typeof d.keys[n].default === 'boolean' || d.keys[n].whole)) wrong(`${at}.${k}.${n} cannot change gradually, set it on the thing itself`);
          continue;
        }
        const old = params[k] ?? d.default;
        if (d.steady || d.whole || typeof d.default === 'string' || typeof d.default === 'boolean') { wrong(`${at}.${k} cannot change gradually, set it on the thing itself`); continue; }
        if (isNumber(d.default)) { if (!isNumber(v)) wrong(`${at}.${k} must be a number, got ${say(v)}`); else if (d.limits) range(v, ...d.limits, `${at}.${k}`); else if (k === 'size') range(v, .01, 20, `${at}.${k}`); continue; }
        if (Array.isArray(v) && Array.isArray(old) && v.length === 2 && old.length === 3) e[k] = [...v, old[2]];
        if (!Array.isArray(old) || !old.length || !old.every(isNumber)) wrong(`${at}.${k} can only change if the thing itself has a value for it first`);
        else if (!Array.isArray(e[k]) || e[k].length !== old.length || !e[k].every(isNumber)) wrong(`${at}.${k} must look like the value it changes, ${say(old)}, got ${say(v)}`);
      }
    }
  };

  if (isTable(s.actor)) s.actor = [s.actor];
  if (!Array.isArray(s.actor) || !s.actor.length) { wrong('the piece needs "actor": a list with at least one thing, like [{"thing": "rose"}]'); return { problems, notes: [] }; }
  let total = 0;
  s.actor = s.actor.map((given, i) => {
    let where = `actor ${i + 1}`;
    const a = expand(given, wrong, where);
    if (!isTable(a)) { wrong(`${where} must be a table`); return a; }
    if (has(a, 'thing')) return a;                                                                 // already reported
    const { type, ...raw } = a, doc = docOf(type);
    if (!doc) { wrong(`${where}: type ${say(type)} is not one of ${Object.keys(D.actors).join(', ')}. Or use "thing" with a name from read_guide`); return a; }
    where += ` (${type})`;
    fields(raw, doc, where);
    if (Array.isArray(raw.places)) raw.places.forEach((p, j) => position(p, `${where}.places ${j + 1}`));
    const each = Array.isArray(raw.each) ? raw.each : [], places = Array.isArray(raw.places) ? raw.places : [];
    if (each.length && places.length && each.length !== places.length) wrong(`${where}: ${places.length} places but ${each.length} each. Use one of them, or equal numbers`);
    total += Math.max(each.length, places.length, 1);
    each.forEach((x, j) => {
      const at = `${where}.each ${j + 1}`;
      if (!isTable(x)) return wrong(`${at} must be a table`);
      for (const k of ['places', 'each', 'stagger', 'vary']) if (has(x, k)) wrong(`${at}: ${k} belongs to the actor itself`);
      fields(x, doc, at);
      if (Array.isArray(x.then)) events(x.then, { ...raw, ...x }, doc, at);
    });
    if (Array.isArray(raw.then)) events(raw.then, raw, doc, where);
    return { type, ...raw };
  });
  if (total > 24) wrong('24 things in one piece are the most, copies included');
  return { piece: s, problems, notes: problems.length ? [] : look(s) };
}

// ---------- what an author who cannot see the picture wants to know ----------
const round = v => Math.round(v * 100) / 100;

function reach(a) {
  const own = D.reach[[a.type, a.species || a.kind_of || a.stance || a.arcana && 'card'].filter(Boolean).join(':')] || D.reach[a.type];
  return own;
}

function look(s) {
  const notes = [], P = s.piece, W = P.width ?? 1080, H = P.height ?? 1920, seconds = P.seconds ?? 10, zoom = (s.camera?.zoom || [1, 1]), [cx, cy] = s.camera?.center || [0, 0];
  const close = s.ending?.mode === 'cut' ? 0 : s.ending?.seconds ?? 1.4, half = 5 / zoom[0], tall = half * H / W;
  const place = (a, at) => {
    const r = reach(a);
    if (!r) return null;
    const k = a.size ?? 2, box = [at[0] + r[0] * k, at[1] + r[1] * k, at[0] + r[2] * k, at[1] + r[3] * k];     // left, bottom, right, top
    return [(box[0] - cx + half) / (2 * half), (tall - box[3] + cy) / (2 * tall), (box[2] - cx + half) / (2 * half), (tall - box[1] + cy) / (2 * tall)];
  };
  const words = (name, b) => {
    const pc = v => Math.round(v * 100);
    if (b[2] < .02 || b[0] > .98 || b[3] < .02 || b[1] > .98) { notes.push(`${name} is outside the picture. The frame reaches from x ${round(cx - half)} to ${round(cx + half)} and y ${round(cy - tall)} to ${round(cy + tall)}.`); return; }
    const cut = [b[0] < -.03 && 'left', b[2] > 1.03 && 'right', b[1] < -.03 && 'top', b[3] > 1.03 && 'bottom'].filter(Boolean);
    notes.push(`${name} takes up about ${pc(b[0])} to ${pc(b[2])} % of the width and ${pc(b[1])} to ${pc(b[3])} % of the height, counted from the top left${cut.length ? `. It is cut off at the ${cut.join(' and ')}: fine for a close-up, otherwise make it smaller or move it` : ''}.`);
  };
  let last = 0;
  const level = s.actor.find(a => a.type === 'water')?.at?.[1];
  s.actor.forEach((a, i) => {
    const name = `actor ${i + 1} (${a.species || a.kind_of || a.arcana || a.type})`, copies = (a.each?.length ? a.each : a.places?.length ? a.places.map(at => ({ at })) : [{}]);
    const boxes = copies.map(x => place({ ...a, ...x }, x.at || a.at || [0, 0, 0]));
    if (boxes.every(Boolean)) words(copies.length > 1 ? `${name}, all ${copies.length} together,` : name, boxes.reduce((p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]));
    if (level !== undefined) {                                             // what floats has to lie on the water, or the water covers it
      const spots = ['boat', 'swan'].includes(a.type) ? [...copies.map(x => x.at || a.at), ...[...(a.then || []), ...copies.flatMap(x => x.then || [])].map(e => e.at)] : [];
      const into = [...(a.then || []), ...copies.flatMap(x => x.then || [])].filter(e => ['boat', 'swan'].includes(e.into?.type)).map(e => e.into.at || a.at);
      const off = [...spots, ...into].find(at => at && Math.abs(at[1] - level) > .15);
      if (off) notes.push(`${name} is at y ${round(off[1])} but the water is at y ${round(level)}: ${off[1] < level ? 'it is under water and cannot be seen' : 'it hovers above the water'}. Use y ${round(level)} everywhere, also in events, and z to bring it nearer.`);
    }
    const wait = (copies.length - 1) * (a.stagger ?? .6), there = a.entrance === 'still' ? 0 : Math.max(...copies.map(x => (x.enter || a.enter || [0, 3])[1])) + wait;
    if (there > seconds) notes.push(`${name} has not finished arriving when the piece ends: enter ends at ${round(there)} s, the piece at ${seconds} s.`);
    for (const e of [...(a.then || []), ...(a.each || []).flatMap(x => x.then || [])].sort((p, q) => p.time[0] - q.time[0])) {
      if (e.time[0] < there - wait - .01) notes.push(`${name}: an event starts at ${e.time[0]} s while it is still arriving (until ${round(there - wait)} s). Let it stand for a second first.`);
      const end = e.time[1] + wait;
      last = Math.max(last, end);
      if (e.at && !e.into) { const b = place({ ...a, ...e }, e.at); if (b) words(`${name} from ${round(e.time[1])} s on`, b); }
      if (e.into) { const b = place(e.into, e.into.at || a.at || [0, 0, 0]); if (b) words(`${name} as ${e.into.kind_of || e.into.species || e.into.type}`, b); }
    }
  });
  if (last > seconds - close - .4) notes.push(`The last event ends at ${round(last)} s, and the picture ${close ? `starts to dissolve at ${round(seconds - close)} s` : `ends at ${seconds} s`}. Set piece.seconds to about ${Math.min(30, Math.ceil(last + close + 1.5))} so that it can be seen.`);
  for (const [i, c] of (s.caption || []).entries()) {
    const wide = Math.max(...(c.text || '').split('\n').map(l => l.length)) * (c.size ?? 34) * (/mono|sans/.test(c.font || '') ? .62 : .42), x = (c.at || [.08, .93])[0] * W, from = { left: x, center: x - wide / 2, right: x - wide }[c.align || 'left'];
    if (from < 0 || from + wide > W) notes.push(`caption ${i + 1} is probably wider than the picture. Break it with a line break or make it smaller.`);
    if ((c.enter || [3, 5])[1] > seconds - close - 1) notes.push(`caption ${i + 1} can hardly be read before the piece ends.`);
  }
  return notes;
}
