// Checks a recipe with the rules of the engine (asciiflora/piece.py, timeline.py, morph.py) and of the website (bridge.py), without drawing it.
// tests/test_mcp.py compares the verdicts with the real engine. data.js is written by site/build.py.
import D from './data.js';
import { EMOJI } from '../src/assets/share.js';
import { PALETTES, build, conform, contrast, lifted, refit, surprise } from '../src/assets/palettes.js';
import { MOST } from '../src/assets/gift.js';

const EASES = ['soft', 'linear', 'snap', 'spring'], FIXED = ['seed', 'enter', 'entrance', 'alive'], REPEAT = Object.keys(D.repeat);
const SIZES = ['1080x1920', '1080x1350', '1080x1080', '1920x1080'];
const isNumber = v => typeof v === 'number' && Number.isFinite(v), isTable = v => !!v && typeof v === 'object' && !Array.isArray(v);
const say = v => JSON.stringify(v), has = (o, k) => Object.hasOwn(o, k);
const own = (o, k) => typeof k === 'string' && has(o, k) ? o[k] : undefined;                      // never what every object has, such as constructor

/** Why a font cannot write this, or null. What it lacks would come out as an empty box. */
const AGAINST = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
function unwritable(text, font) {
  if (AGAINST.test(text)) return 'writing that runs from right to left cannot be drawn, the letters would stand apart and in the wrong order. Use a transcription or another language';
  const gone = role => [...new Set(text.replace(/[\s\ufe0e\ufe0f\u2800-\u28ff]/gu, ''))].filter(ch => { const c = ch.codePointAt(0), r = D.letters[role]; for (let i = 0; i < r.length; i += 2) if (c >= r[i] && c <= r[i + 1]) return false; return true; });
  const lost = gone(font);
  if (!lost.length) return null;
  return `${lost.slice(0, 8).join(' ')} cannot be drawn, ${EMOJI.test(text) ? 'everything here is made of letters, without emoji' : `the font ${say(font)} does not have ${lost.length > 1 ? 'them' : 'it'}`}`
    + (['serif', 'italic'].includes(font) ? gone('mono').length ? '' : '. "mono" has all of it' : '');
}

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

function expand(a, wrong, where, paint, inside = false) {
  if (!isTable(a) || !has(a, 'thing')) return a;
  const { thing, ...rest } = a, name = Object.keys(THINGS).find(n => n.toLowerCase() === String(thing).toLowerCase());
  if (!name && own(D.actors, thing)) return { type: thing, ...rest };                            // open_piece shows a type, and the two are easily mixed up
  if (!name) { const hint = near(thing, Object.keys(THINGS)); wrong(`${where}: there is no thing ${say(thing)}${hint ? `, did you mean ${say(hint)}?` : '. read_guide lists all of them'}`); return a; }
  const make = structuredClone(THINGS[name]);
  if (paint) conform({ actor: [make] }, paint);                                                    // as in the editor: what comes from the menu takes the colours of the palette, colours somebody wrote stay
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
  const sets = (v, where) => { if (isTable(v)) for (const k of known(v, D.materials, where)) if (typeof v[k] !== 'string' || !v[k].replace(/^text:/, '').trim()) wrong(`${where}.${k} must be a character set, like "text:your words "`); else if (EMOJI.test(v[k])) wrong(`${where}.${k}: emoji cannot be drawn, everything here is made of letters. ♥ ★ ☀ ♪ can`); else if (!has(D.glyph_sets, v[k])) letters(v[k].replace(/^text:/, ''), own(D.letters, s.glyphs?.font) ? s.glyphs.font : 'mono', `${where}.${k}`); };
  const letters = (text, role, where) => { const why = typeof text === 'string' && unwritable(text, role); if (why) wrong(`${where}: ${why.replace('. "mono" has all of it', '. Here only Latin letters work')}`); };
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
  known(s, [...Object.keys(D.sections), 'look', 'caption', 'actor', 'species', 'gift'], 'piece');

  // sections
  s.piece ??= {}; s.look ??= {}; s.glyphs ??= {};
  if (isTable(s.piece)) { delete s.piece.plugins; delete s.piece.fps; }                          // the website decides both
  for (const [k, spec] of Object.entries(D.sections)) if (has(s, k)) section(s[k], spec, k);
  if (problems.some(p => /must be a table$/.test(p))) return { problems, notes: [] };
  const P = s.piece, size = `${P.width ?? 1080}x${P.height ?? 1920}`;
  if (!SIZES.includes(size)) wrong(`piece.width and piece.height: ${size} is not one of ${SIZES.join(', ')}`);
  range(P.seconds, 2, 30, 'piece.seconds'); range(P.cadence, 5, 15, 'piece.cadence'); range(P.wind, 0, 2, 'piece.wind');
  let paint = null;
  if (isTable(s.look) && has(s.look, 'palette')) {
    const { palette, light, finish, text, ground, ...more } = s.look, all = Object.values(PALETTES).flat(), want = String(palette).trim().toLowerCase(), p = want === 'surprise' ? surprise() : all.find(x => x.title.toLowerCase() === want);
    const look = Object.keys(D.looks).find(k => k === want), hint = near(palette, all.map(x => x.title)), extra = Object.keys(more);
    if (!p) wrong(`look.palette: ${say(palette)} is not one of them. ${look ? `It is a look: {"name": ${say(look)}}` : hint ? `Did you mean ${say(hint)}?` : 'read_guide with the topic "palettes" lists them'}`);
    else if (extra.length) wrong(`look: a palette brings its own ${extra.join(', ')}. Leave ${extra.length > 1 ? 'them' : 'it'} out, or leave palette out. Single things may still have "colors"`);
    paint = build(p || all[0]);
    if (ground !== undefined) { if (/^#[0-9a-f]{6}$/i.test(ground)) paint = refit(paint.materials, ground.toLowerCase()); else wrong('look.ground must be a colour like "#11304f"'); }      // the hues stay, how light they are is calculated again
    s.look = { ...paint, ...(text === undefined ? {} : { text }), ...(light === undefined ? {} : { light }), ...(finish === undefined ? {} : { finish }) };
  }
  if (has(s, 'gift')) {
    if (!isTable(s.gift)) wrong('gift must be a table, like {"to": "Mia", "note": "open it before your coffee gets cold", "from": "Leo"}');
    else {
      for (const k of known(s.gift, [...Object.keys(MOST), 'lang', 'wrap'], 'gift')) {
        const v = s.gift[k];
        if (k === 'wrap') { if (v !== true) wrong('gift.wrap can only be true. Leave gift out for a link without an envelope'); }
        else if (k === 'lang') { if (!['en', 'tr'].includes(v)) wrong(`gift.lang must be "en" or "tr", the two languages of the envelope, got ${say(v)}. The name and the note can be in any language`); }
        else if (typeof v !== 'string') wrong(`gift.${k} must be text, got ${say(v)}`);
        else if (v.trim().length > MOST[k]) wrong(`gift.${k} is ${v.trim().length} characters long, ${MOST[k]} are the most`);
      }
      s.gift = { to: '', note: '', from: '', ...s.gift, wrap: true };
    }
  }
  if (isTable(s.look)) {
    known(s.look, ['name', 'ground', 'text', 'mode', 'materials', 'light', 'finish'], 'look');
    s.look.name ??= 'nocturne';
    const look = own(D.looks, s.look.name);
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
  if (typeof G.set === 'string') sets({ petal: G.set }, 'glyphs.set, used for');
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
        const role = own(D.letters, c.font) ? c.font : 'italic', why = typeof c.text === 'string' && unwritable(c.text, role);
        if (why) wrong(`${at}: ${why}${/has all of it/.test(why) ? ', so add "font": "mono" to this caption' : ''}`);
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
      if (doc === D.actors.card && ['title', 'words', 'number'].includes(k)) letters(raw[k], k === 'number' ? 'mono-bold' : 'serif', at);
      if (doc === D.actors.boat && k === 'words') letters(raw[k], 'italic', at);
      if (doc === D.actors.compass && k === 'letters') letters(raw[k], 'mono-bold', at);
      if (k === 'leaf_at' && !raw[k].every(isNumber)) wrong(`${at} must contain numbers`);
      if (k === 'enter' && raw[k][0] >= raw[k][1]) wrong(`${at} must be [start, end] with start before end, got ${say(raw[k])}`);
    }
  };
  const docOf = kind => own(D.actors, kind);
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
        e.into = expand(e.into, wrong, `${at}.into`, paint, true);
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
    const a = expand(given, wrong, where, paint);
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
  const faint = problems.length ? [] : seen(s, wrong);
  return { piece: s, problems, notes: problems.length ? [] : [...faint, ...look(s)] };
}

// ---------- colours that cannot be seen ----------
/* Letters cover only part of the ground. On paper the shadows are set densely, in the first colour of a ramp, and the lit parts stay almost empty. On a dark
   ground it is the other way round: what is lit is dense, in the last colour. So that one colour decides whether a thing can be seen.
   Looked at in drawings: on paper a rose below 4 is a stain, in the dark a wine red one is still clear at 1.9 and a black one at 1.2 is gone. */
const ENOUGH = { ink: 4, light: 1.6 }, FAINT = { ink: 2.5, light: 1.5 }, WORDS = 2.5, FOLDS = 2.4, tenth = v => Math.round(v * 10) / 10;
const SEVERAL = ['card', 'cards', 'figure', 'hourglass', 'compass', 'sun', 'yinyang', 'fireflies'];                // no single material carries these

/** Refuses what would be invisible, and says which colours would do. -> notes on smaller parts and on events */
function seen(s, wrong) {
  const L = D.looks[s.look.name], ground = s.look.ground || L.ground, mode = s.look.mode || L.mode, ink = mode === 'ink', bright = contrast(ground, '#000000') > contrast(ground, '#ffffff');
  const notes = [], note = text => { if (!notes.includes(text)) notes.push(text); }, inks = { ...L.materials, ...s.look.materials };
  if (bright !== ink) {
    if (s.look.mode && s.look.mode !== L.mode && bright === (L.mode === 'ink')) { wrong(`look.mode ${say(mode)} does not go with the ground ${ground}. Leave mode out`); return notes; }
    wrong(bright ? `look: the ground ${ground} is bright, but ${say(s.look.name)} draws light on a dark ground, so the lit parts vanish. Use {"name": "herbarium", "ground": ${say(ground)}}, or "risograph" or "graphite", and leave out mode`
      : `look: the ground ${ground} is dark, but ${say(s.look.name)} prints ink on paper, so the shadows vanish. Use {"name": "nocturne", "ground": ${say(ground)}}, or "oxblood", "celadon" or "cyanotype", and leave out mode`);
    return notes;                                                                                // the colours are judged when the look is right
  }
  const weight = stops => contrast(ink ? stops[0] : stops.at(-1), ground);
  /** On paper the colour a third of the way up draws the folds. With a pale second colour only a few dark specks are left of a flower */
  const third = stops => { const x = (stops.length - 1) / 3, i = Math.floor(x), hex = (c, k) => parseInt(c.slice(1 + 2 * k, 3 + 2 * k), 16); return stops.length < 2 ? stops[0] : '#' + [0, 1, 2].map(k => Math.round(hex(stops[i], k) + (hex(stops[i + 1], k) - hex(stops[i], k)) * (x - i)).toString(16).padStart(2, '0')).join(''); };
  const folds = stops => stops.length > 2 && contrast(third(stops), ground) < FOLDS ? [stops[0], lifted(stops[1], ground, 3.5), ...stops.slice(2)] : stops;
  const better = stops => say(ink ? folds([lifted(stops[0], ground, 7), ...stops.slice(1)]) : [...stops.slice(0, -1), lifted(stops.at(-1), ground, 3)]);      // only the colour that decides changes: a white flower on paper stays white where it is lit, a wine red one stays wine red in its folds
  const judge = (type, colors, main, where, event) => {
    const mats = D.paints[type] || [], of = m => colors[m] || inks[m] || inks.default, first = mats.map(m => m === 'petal' && main ? main : m);
    const low = first.filter(m => weight(of(m)) < ENOUGH[mode]), lost = SEVERAL.includes(type) ? low.length === first.length && low[0] : low.includes(first[0]) && first[0];
    const tell = m => `${m} ${say(of(m))} on the ground ${ground} has a contrast of ${tenth(weight(of(m)))} to 1 where most letters stand`;
    if (lost && event) { if (weight(of(lost)) < FAINT[mode]) note(`${where}: ${tell(lost)}, so it can hardly be seen from then on. If that is not intended, use "colors": {${say(lost)}: ${better(of(lost))}}.`); }
    else if (lost) wrong(`${where} cannot be seen: ${tell(lost)}, it needs ${ENOUGH[mode]}. Use "colors": {${say(lost)}: ${better(of(lost))}}${ink ? ', or keep a pale flower pale and take a dark look such as "nocturne" or "celadon"' : ''}`);
    else if (ink && !event && first.length && !SEVERAL.includes(type) && of(first[0]).length > 2 && contrast(third(of(first[0])), ground) < FOLDS) {
      const stops = of(first[0]);
      wrong(`${where} is too pale: of ${first[0]} ${say(stops)} only the first colour can be seen on the ground ${ground}, and it covers only the deepest folds. Use "colors": {${say(first[0])}: ${say(folds(stops))}}`);
    }
    else if (!event) for (const m of first) if (weight(of(m)) < FAINT[mode] && (colors[m] || s.look.ground || s.look.materials)) note(`${where}: ${tell(m)}, so this part can hardly be seen. Better: ${better(of(m))}.`);
  };
  s.actor.forEach((a, i) => (a.each?.length ? a.each : [{}]).forEach((x, j) => {
    const where = `actor ${i + 1} (${a.species || a.kind_of || a.arcana || a.type})${a.each?.length > 1 ? `, each ${j + 1}` : ''}`;
    let type = a.type, colors = { ...a.colors, ...x.colors }, main = x.material || a.material;
    judge(type, colors, main, where);
    for (const e of [...(a.then || []), ...(x.then || [])].sort((p, q) => p.time[0] - q.time[0])) {
      if (e.into) { ({ type, colors = {}, material: main } = e.into); judge(type, colors, main, `${where} as ${e.into.kind_of || e.into.species || type}`); }
      else if (e.colors) { const then = { ...colors, ...e.colors }; judge(type, then, main, `${where} at ${e.time[1]} s`, true); if (!e.back) colors = then; }
    }
  }));
  const text = s.look.text || L.text;
  if ((s.caption || []).some(c => c.text) && contrast(text, ground) < WORDS) wrong(`look.text ${text} on the ground ${ground} has a contrast of ${tenth(contrast(text, ground))} to 1, nobody can read the captions. Use "text": ${say(lifted(text, ground, 7))}`);
  return notes;
}

// ---------- what an author who cannot see the picture wants to know ----------
const round = v => Math.round(v * 100) / 100;

function reach(a) {
  const shape = a.type === 'flower' && (own(D.blossom, a.species || 'rose') || D.blossom.rose);
  if (shape) {                                                                                     // rings along the way it looks: a tulip that leans over reaches out to the side
    const face = a.face || D.actors.flower.face.default, n = Math.hypot(...face) || 1, [x, y] = face.map(v => v / n), ends = d => shape.flatMap(([deep, wide]) => [deep * d - wide * Math.sqrt(1 - d * d), deep * d + wide * Math.sqrt(1 - d * d)]);
    return [Math.min(...ends(x)), Math.min(...ends(y)), Math.max(...ends(x)), Math.max(...ends(y))];
  }
  return D.reach[[a.type, a.species || a.kind_of || a.stance || a.arcana && 'card'].filter(Boolean).join(':')] || D.reach[a.type];
}

function look(s) {
  const notes = [], P = s.piece, W = P.width ?? 1080, H = P.height ?? 1920, seconds = P.seconds ?? 10, zoom = (s.camera?.zoom || [1, 1]), [cx, cy] = s.camera?.center || [0, 0];
  const close = s.ending?.mode === 'cut' ? 0 : s.ending?.seconds ?? 1.4, half = 5 / zoom[0], tall = half * H / W;
  /** Where a thing is on the picture at time t, as shares from the top left: left, top, right, bottom. The camera of scene.py and piece.py (view, project) */
  const place = (a, at, t) => {
    const r = reach(a);
    if (!r) return null;
    const C = s.camera || {}, x = Math.min(1, Math.max(0, t / seconds)), k = x * x * x * (x * (6 * x - 15) + 10) * .5 + .5 * x, go = pair => pair[0] + (pair[1] - pair[0]) * k, rad = Math.PI / 180;
    const yaw = go(C.yaw || [0, 0]) * rad, tilt = go(C.tilt || [4, 4]) * rad, to = C.center_to?.length ? C.center_to : [cx, cy], X = at[0] - go([cx, to[0]]), Y = at[1] - go([cy, to[1]]), Z = at[2] || 0;
    const side = Math.cos(yaw) * X + Math.sin(yaw) * Z, deep = Math.cos(yaw) * Z - Math.sin(yaw) * X, up = Math.cos(tilt) * Y - Math.sin(tilt) * deep, near = Math.sin(tilt) * Y + Math.cos(tilt) * deep;
    const f = go(zoom) * 18 / Math.max(.5, 18 - near), size = a.size ?? 2, turn = (a.angle || 0) * rad, spots = [[0, 1], [2, 1], [0, 3], [2, 3]].map(([i, j]) => [Math.cos(turn) * r[i] + Math.sin(turn) * r[j], Math.cos(turn) * r[j] - Math.sin(turn) * r[i]]);
    const wide = i => spots.map(p => p[i] * size), frame = 10 * H / W;
    return [.5 + (side + Math.min(...wide(0))) * f / 10, .5 - (up + Math.max(...wide(1))) * f / frame, .5 + (side + Math.max(...wide(0))) * f / 10, .5 - (up + Math.min(...wide(1))) * f / frame];
  };
  const words = (name, b, flower, left) => {
    const pc = v => Math.round(v * 100);
    if (b[2] < .02 || b[0] > .98 || b[3] < .02 || b[1] > .98) { notes.push(left ? `${name} has left the picture.` : `${name} is outside the picture. The frame reaches from x ${round(cx - half)} to ${round(cx + half)} and y ${round(cy - tall)} to ${round(cy + tall)}.`); return; }
    const cut = [b[0] < -.03 && 'left', b[2] > 1.03 && 'right', b[1] < -.03 && 'top', b[3] > 1.03 && 'bottom'].filter(Boolean);
    notes.push(`${name}${flower ? ', its blossom without the stem,' : ''} takes up about ${pc(b[0])} to ${pc(b[2])} % of the width and ${pc(b[1])} to ${pc(b[3])} % of the height, counted from the top left${cut.length ? `. It is cut off at the ${cut.join(' and ')}: fine for a close-up, otherwise make it smaller or move it` : ''}.`);
  };
  let last = 0;
  const level = s.actor.find(a => a.type === 'water')?.at?.[1];
  s.actor.forEach((a, i) => {
    const name = `actor ${i + 1} (${a.species || a.kind_of || a.arcana || a.type})`, copies = (a.each?.length ? a.each : a.places?.length ? a.places.map(at => ({ at })) : [{}]);
    const wait = (copies.length - 1) * (a.stagger ?? .6), there = a.entrance === 'still' ? 0 : Math.max(...copies.map(x => (x.enter || a.enter || [0, 3])[1])) + wait;
    const boxes = copies.map(x => place({ ...a, ...x }, x.at || a.at || [0, 0, 0], Math.min(there, seconds)));
    if (boxes.every(Boolean)) words(copies.length > 1 ? `${name}, all ${copies.length} together` : name, boxes.reduce((p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]), a.type === 'flower');
    if (level !== undefined) {                                             // what floats has to lie on the water, or the water covers it
      const spots = ['boat', 'swan'].includes(a.type) ? [...copies.map(x => x.at || a.at), ...[...(a.then || []), ...copies.flatMap(x => x.then || [])].map(e => e.at)] : [];
      const into = [...(a.then || []), ...copies.flatMap(x => x.then || [])].filter(e => ['boat', 'swan'].includes(e.into?.type)).map(e => e.into.at || a.at);
      const off = [...spots, ...into].find(at => at && Math.abs(at[1] - level) > .15);
      if (off) notes.push(`${name} is at y ${round(off[1])} but the water is at y ${round(level)}: ${off[1] < level ? 'it is under water and cannot be seen' : 'it hovers above the water'}. Use y ${round(level)} everywhere, also in events, and z to bring it nearer.`);
    }
    if (there > seconds) notes.push(`${name} has not finished arriving when the piece ends: enter ends at ${round(there)} s, the piece at ${seconds} s.`);
    const events = [...(a.then || []).map(e => [e, copies.length === 1 ? copies[0] : {}, name]), ...(a.each || []).flatMap((x, j) => (x.then || []).map(e => [e, x, copies.length > 1 ? `${name}, number ${j + 1}` : name]))];
    for (const [e, x, name] of events.sort((p, q) => p[0].time[0] - q[0].time[0])) {
      if (e.time[0] < there - wait - .01) notes.push(`${name}: an event starts at ${e.time[0]} s while it is still arriving (until ${round(there - wait)} s). Let it stand for a second first.`);
      const end = e.time[1] + (a.then?.includes(e) ? wait : 0);                     // shared events run through the group, a copy's own do not
      last = Math.max(last, end);
      if (e.at && !e.into) { const b = place({ ...a, ...x, ...e }, e.at, e.time[1]); if (b) words(`${name} from ${round(e.time[1])} s on`, b, a.type === 'flower', true); }
      if (e.into) { const b = place(e.into, e.into.at || x.at || a.at || [0, 0, 0], e.time[1]); if (b) words(`${name} as ${e.into.kind_of || e.into.species || e.into.type}`, b, e.into.type === 'flower'); }
    }
  });
  if (last > seconds - close - .4) notes.push(`The last event ends at ${round(last)} s, and the picture ${close ? `starts to dissolve at ${round(seconds - close)} s` : `ends at ${seconds} s`}. Set piece.seconds to about ${Math.min(30, Math.ceil(last + close + 1.5))} so that it can be seen.`);
  for (const [i, c] of (s.caption || []).entries()) {
    const wide = Math.max(...(c.text || '').split('\n').map(l => l.length)) * (c.size ?? 34) * (/mono|sans/.test(c.font || '') ? .62 : .42), x = (c.at || [.08, .93])[0] * W, from = { left: x, center: x - wide / 2, right: x - wide }[c.align || 'left'];
    if (from < 0 || from + wide > W) notes.push(`caption ${i + 1} is probably wider than the picture. Break it with a line break or make it smaller.`);
    else if (c.text) { const y = (c.at || [.08, .93])[1]; notes.push(`caption ${i + 1} stands at the ${y < .34 ? 'top' : y > .66 ? 'bottom' : 'middle'} of the picture, from ${Math.round(100 * from / W)} to ${Math.round(100 * (from + wide) / W)} % of the width.`); }
    if ((c.enter || [3, 5])[1] > seconds - close - 1) notes.push(`caption ${i + 1} can hardly be read before the piece ends.`);
  }
  return [...notes, ...staging(s, place, seconds, close)];
}

// ---------- composition and pace ----------
const ALONE = ['rain', 'snow', 'motes', 'petals', 'fireflies', 'feathers', 'cards', 'heartbeat', 'hourglass'];          // these go on moving by themselves
const SOLID = ['flower', 'butterfly', 'figure', 'card', 'moon', 'sun', 'swan', 'boat', 'vase', 'yinyang', 'hourglass', 'compass', 'heartbeat'];

/** What is allowed and mostly not meant: things on top of each other, rows, words on a blossom, haste, standstill, a subject nobody sees. */
function staging(s, place, seconds, close) {
  const notes = [], cast = [], far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  s.actor.forEach((a, i) => (a.each?.length ? a.each.map((x, j) => ({ ...x, at: x.at || a.places?.[j] })) : a.places?.length ? a.places.map(at => ({ at })) : [{}]).forEach((x, j, all) => {
    const own = Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)), c = { ...a, ...own }, late = j * (a.stagger ?? .6), enter = own.enter || (a.enter || [0, 3]).map(t => t + late);
    const then = (own.then || (a.then || []).map(e => ({ ...e, time: e.time.map(t => t + late) }))).toSorted((p, q) => p.time[0] - q.time[0]);
    cast.push({ ...c, at: c.at || [0, 0, 0], size: c.size ?? 2, enter, then, actor: i, name: `actor ${i + 1} (${c.species || c.kind_of || c.arcana || c.type})${all.length > 1 ? `, number ${j + 1}` : ''}` });
  }));
  /** The thing as it is at time t, or null if it has dissolved */
  const now = (c, t) => { let it = { ...c }; for (const e of c.then) if (e.time[1] <= t && !e.back) it = e.into ? { at: it.at, size: 2, ...e.into } : { ...it, ...e, enter: c.enter }; return it.visible !== undefined && it.visible < .2 ? null : it; };

  // on top of each other
  for (const [i, p] of cast.entries()) for (const q of cast.slice(i + 1)) {
    if (p.type !== q.type || !['flower', 'figure', 'card', 'swan', 'boat'].includes(p.type) || p.tie || q.tie) continue;
    const was = now(p, q.enter[0] + .01), gap = (p.size + q.size) * .8;
    if (!was || was.type !== p.type || far(was.at, q.at) >= gap * .65) continue;
    const half = Math.min(2.1, gap / 2), k = Math.min(1, 2 * Math.hypot(half, .8) / gap), side = q.at[0] >= was.at[0] ? 1 : -1, mid = (was.at[1] + q.at[1]) / 2;      // both stay in the picture, one a little higher
    notes.push(`${q.name} lies mostly on top of ${p.name}. Side by side: [${round(-side * half)}, ${round(mid - .8)}] and [${round(side * half)}, ${round(mid + .8)}]${k < 1 ? ` with sizes ${round(p.size * k)} and ${round(q.size * k)}` : ''}. For a bouquet give them the same "tie" and different heights.`);
    break;
  }

  // pushed into each other later on
  const told = new Set();
  for (const t of [...new Set(cast.flatMap(c => c.then.filter(e => e.at || e.face || e.size).map(e => e.time[1])))].sort((p, q) => p - q)) for (const [i, p] of cast.entries()) for (const [j, q] of cast.entries()) {
    if (j <= i || told.has(`${i} ${j}`) || p.tie || q.tie) continue;
    const a = p.enter[1] <= t && now(p, t), b = q.enter[1] <= t && now(q, t);
    if ([p, q].some(c => c.then.some(e => e.time[0] < t && t < e.time[1]))) continue;                // still on its way
    if (!a || !b || a.type !== b.type || !['flower', 'figure', 'card', 'swan', 'boat'].includes(a.type)) continue;
    const [u, v] = [place(a, a.at, t), place(b, b.at, t)];
    if (!u || !v) continue;
    const both = Math.max(0, Math.min(u[2], v[2]) - Math.max(u[0], v[0])) * Math.max(0, Math.min(u[3], v[3]) - Math.max(u[1], v[1])), part = both / Math.min((u[2] - u[0]) * (u[3] - u[1]), (v[2] - v[0]) * (v[3] - v[1]));
    if (part < .14) continue;
    told.add(`${i} ${j}`);
    notes.push(`From ${round(t)} s on ${p.name} and ${q.name} run into each other and look like one shape. To let them only touch, move them about ${round(Math.max(.3, 10 * (Math.min(u[2], v[2]) - Math.max(u[0], v[0])) * .8))} further apart in x.`);
  }

  // a row
  const flowers = cast.filter(c => c.type === 'flower' && !c.tie), level = flowers.map(c => c.at[1]), big = flowers.map(c => c.size);
  if (flowers.length > 2 && Math.max(...level) - Math.min(...level) < .5 * Math.max(...big) && Math.max(...big) < 1.25 * Math.min(...big)) {
    const k = Math.max(...big);
    notes.push(`${flowers.length} flowers of one size stand in a row, which looks like a pattern. Let one lead: larger (size ${round(k * 1.4)}) and about ${round(k * 1.5)} higher, and give the others different heights.`);
  }

  // words on a thing
  const W = s.piece.width ?? 1080, H = s.piece.height ?? 1920;
  (s.caption || []).forEach((c, i) => {
    if (!c.text) return;
    const size = c.size ?? 34, lines = c.text.split('\n'), wide = Math.max(...lines.map(l => l.length)) * size * (/mono|sans/.test(c.font || '') ? .62 : .42) / W, [x, y] = c.at || [.08, .93];
    const left = x - { left: 0, center: wide / 2, right: wide }[c.align || 'left'], top = y - size / H, bottom = y + ((lines.length - 1) * (c.leading ?? 1.45) + .5) * size / H, t = (c.enter || [3, 5])[1];
    const boxes = cast.filter(a => a.enter[0] < t).map(a => [a, now(a, t)]).filter(([, b]) => b && SOLID.includes(b.type)).map(([a, b]) => [a, place(b, b.at, t)]).filter(([, b]) => b)
      .map(([a, b]) => [a, b, !['card', 'hourglass', 'vase'].includes(now(a, t).type)]);
    const near = (v, low, high) => Math.max(low - v, 0, v - high);                                   // from the middle of a thing to the words
    const hit = (b, up, down, oval) => { const x = near((b[0] + b[2]) / 2, left, left + wide) / (b[2] - b[0]) * 2, y = near((b[1] + b[3]) / 2, up, down) / (b[3] - b[1]) * 2; return oval ? x * x + y * y < .92 : x < .97 && y < .97; };      // the corners of a blossom are empty
    const on = boxes.find(([, b, oval]) => hit(b, top, bottom, oval));
    if (!on) return;
    const free = [.1, .87, .8, .15].find(v => !boxes.some(([, b, oval]) => hit(b, v - size / H, v + bottom - y, oval)));
    notes.push(`caption ${i + 1} is written across ${on[0].name} and cannot be read there. ${free ? `There is room at y ${free}.` : 'Leave it out, make the thing smaller or let the words come after it has gone.'}`);
  });

  // lines of a card that shrink until nobody can read them
  for (const c of cast) if (c.type === 'card' && c.deck === 'theme') for (const line of (c.words || '').split('\n')) {
    const [left, right] = line.split(':').map(v => v.trim()), long = right ? [left, right].find(v => v.length > 12) : left.length > 26 && left;
    if (long) notes.push(`${c.name}: ${say(long)} is too long for its place on the card and becomes tiny. At most ${right ? '12 letters on each side of the colon' : '26 letters'}.`);
  }

  // haste
  const hasty = new Set(), quick = (key, text) => { if (!hasty.has(key)) { hasty.add(key); notes.push(text); } };
  for (const c of cast) {
    const took = c.enter[1] - c.enter[0], needs = ['flower', 'fern', 'branch'].includes(c.type) ? [1.5, '3 to 5'] : [.5, '1.5 to 3'];
    if (!['still'].includes(c.entrance) && took < needs[0]) quick(c.actor + 'enter', `${c.name} arrives in ${round(took)} s, that is a jump. Give enter ${needs[1]} seconds.`);
    let at = c.at;
    for (const e of c.then) {
      const d = e.time[1] - e.time[0], to = e.into ? e.into.at || at : e.at || at, way = far(at, to);
      if (e.into && d < 1) quick(c.actor + 'into', `${c.name} turns into something else in ${round(d)} s, nobody sees how. Give it 2 seconds.`);
      else if (!e.into && e.at && way / d > 8) quick(c.actor + 'at', `${c.name} covers ${round(way)} units in ${round(d)} s. Give it about ${Math.ceil(way / 4)} seconds.`);
      else if (!e.into && d < .35 && e.ease !== 'snap') quick(c.actor + 'then', `${c.name}: an event of ${round(d)} s is over before it is seen. Most need 1 to 3 seconds.`);
      if (!e.back) at = to;
    }
  }

  // standstill
  const z = s.camera?.zoom || [1, 1], yaw = s.camera?.yaw || [0, 0], goes = Math.max(...z) / Math.min(...z) > 1.25 || Math.abs(yaw[1] - yaw[0]) > 30 || s.camera?.center_to?.length;
  if (!goes && !cast.some(c => ALONE.includes(c.type) || c.roam || c.then.some(e => ALONE.includes(e.into?.type)))) {
    const spans = [...cast.flatMap(c => [c.enter, ...c.then.map(e => e.time)]), ...(s.caption || []).flatMap(c => [c.enter || [3, 5], ...(c.leave?.length ? [c.leave] : [])]), [seconds - close, seconds]].sort((p, q) => p[0] - q[0]);
    let until = 0, still = [0, 0];
    for (const [from, to] of spans) { if (from - until > still[1] - still[0]) still = [until, from]; until = Math.max(until, to); }
    const long = still[1] - still[0];
    if (long > 6.5) notes.push(`From ${round(still[0])} to ${round(still[1])} s nothing happens. ${still[1] >= seconds - close - .01 && seconds - long + 3 >= 6 ? `Set piece.seconds to ${Math.ceil(seconds - long + 3)}, or` : 'Shorten the pause, or'} add one event at about ${round(still[0] + 1.5)} s.`);
  }

  // too small
  const sizes = cast.map(c => [c, place(c, c.at, c.enter[1])]), seen = sizes.filter(([, b]) => b);
  if (seen.length && seen.length === sizes.length) {
    const all = seen.map(x => x[1]).reduce((p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]), [c, b] = seen.reduce((p, q) => q[1][2] - q[1][0] > p[1][2] - p[1][0] ? q : p);
    if (all[2] - all[0] < .2 && all[3] - all[1] < .2) notes.push(`${c.name} fills only ${Math.round((b[2] - b[0]) * 100)} % of the width, too small for letters to draw it. Use size ${round(c.size * .5 / (b[2] - b[0]))}, or a camera zoom.`);
  }
  return notes;
}
