// Sending a flower: the envelope while somebody writes it, and the ways a link goes out. The page of a flower (view.js) and the editor both end here.
import { did } from './did.js';
import { MOST, SAYS, draw, noted, thread } from './gift.js';
import { showQR } from './qr.js';

const el = (tag, cls, ...kids) => { const e = document.createElement(tag); e.className = cls; e.append(...kids.filter(k => k != null)); return e; };
export const button = (cls, words, act) => { const e = el('button', cls, words); e.type = 'button'; e.onclick = () => act(e); return e; };
/** Small links in one line. */
export const small = (...them) => el('p', 'links', ...them);
const finger = matchMedia('(pointer: coarse)').matches;

/** What language a note is in, as far as an envelope has to know: letters that only Turkish has. */
const spoken = (text, otherwise) => /[ğışİĞŞ]/.test(text) ? 'tr' : otherwise;

/** The envelope while somebody writes it: closed, on the ground of the flower, woven from the name as it is typed, and the fields under it. It lies over everything else.
 *  start: what is written already. lang: of the page. speaks: the envelope may have another language than the page, which its note tells; without it both are one.
 *  address(gift) -> the link. send(url, gift), without an envelope gift is null. look(url): as the other person will see it. back(gift) */
export function desk({ start, lang, speaks, ink, address, back, send, look }) {
  const says = SAYS[lang], box = el('dialog', 'desk'), name = el('p', 'to'), sub = el('p', 'sub'), canvas = el('canvas', ''), cover = el('div', 'cover', name, sub, canvas), rows = el('div', 'writing', cover), tongue = el('p', 'speaks'), f = {};
  let voice = speaks || lang, chosen = !!start?.lang && start.lang !== voice, url = '', now = 0;
  if (chosen) voice = start.lang;
  const text = () => [f.to, f.note, f.from].map(x => x.value).join(' ');
  const value = () => ({ to: f.to.value.trim(), note: f.note.value.trim(), from: f.from.value.trim(), lang: voice, wrap: true });
  const fresh = async () => { const n = ++now; url = ''; const u = await address(value()); if (n === now) url = u; return u; };      // the link is made while somebody writes: a phone shows its list of people only right after a tap
  const paint = () => {
    const n = f.to.value.trim(), waits = SAYS[voice].waits;
    name.textContent = n || waits; sub.textContent = waits; sub.hidden = !n;
    draw(canvas, { words: thread(n || waits, voice), note: ' ', ...ink, flat: true }, 0, 0, 0);
    if (speaks) tongue.replaceChildren(says.speaks[voice][0], ' ', button('', says.speaks[voice][1], () => { chosen = true; voice = voice === 'tr' ? 'en' : 'tr'; paint(); fresh(); }));
  };
  const typed = () => { if (speaks && !chosen) voice = spoken(text(), speaks); noted(value()); paint(); fresh(); };
  cover.style.setProperty('--ground', ink.ground); cover.style.setProperty('--text', ink.text); canvas.setAttribute('aria-hidden', 'true');
  for (const [key, [label, example]] of Object.entries(says.ask)) {
    const field = f[key] = el(key === 'note' ? 'textarea' : 'input', '');
    Object.assign(field, { maxLength: MOST[key], placeholder: example, autocomplete: 'off', value: start?.[key] || '', oninput: typed, enterKeyHint: key === 'from' ? 'done' : 'next' });
    if (key === 'note') field.rows = 2; else field.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); key === 'to' ? f.note.focus() : field.blur(); } };
    rows.append(el('label', 'ask', el('span', '', label), field));
  }
  const bare = address({ to: '', note: '', from: '', lang: voice });
  let plain = ''; bare.then(u => { plain = u; });
  box.lang = lang; box.setAttribute('aria-label', says.ask.to[0]); box.style.setProperty('--ground', ink.ground); box.style.setProperty('--text', ink.text);
  box.append(button('back', says.back, () => back(value())), rows, ...(speaks ? [tongue] : []), button('b main', says.send, async () => send(url || await fresh(), value())),
    small(button('', says.look, async () => look(url || await fresh())), button('', says.bare, async () => send(plain || await bare, null))));
  box.oncancel = e => { e.preventDefault(); back(value()); };
  document.body.append(box);
  new ResizeObserver(paint).observe(canvas); document.fonts.ready.then(paint); fresh();
  return { box, show: on => { if (on === box.open) return; if (!on) return box.close(); box.showModal(); paint(); finger ? box.focus() : f.to.focus(); } };
}

/** A button with what it is for beside it. */
export const way = (b, words) => el('div', 'way', b, el('p', '', words));
/** The button that takes a link away. A phone shows its own list of people and apps, everything else copies it. -> [button, the line that says so] */
export function carry(cls, url, lang, gone = () => {}) {
  const says = SAYS[lang], done = el('p', 'unseen');
  const copy = async e => { try { await navigator.clipboard.writeText(url); did('link'); e.textContent = done.textContent = says.copied; setTimeout(() => { e.textContent = says.copy; done.textContent = ''; }, 5000); } catch { done.className = 'hint'; done.textContent = says.byHand; } };
  done.setAttribute('role', 'status');
  return [finger && navigator.share ? button(cls, says.share, () => navigator.share({ url }).then(() => { did('link'); gone(); }, () => {})) : button(cls, says.copy, copy), done];
}
/** The ways a link goes out. A phone shows its list of people at once, the others wait behind it. to: the name on the envelope, null without one. video() -> the button that saves the film */
export function post({ url, to = null, lang, file, video }) {
  const says = SAYS[lang], box = el('dialog', 'post'), [take, done] = carry('b main', url, lang, () => box.close());
  box.lang = lang; box.setAttribute('aria-label', says.send);
  box.append(el('h2', '', says.send), take, done, way(button('b', says.code, () => showQR(box, url, { line: to === null ? '' : says.name(to), lang, file })), says.print), way(video(), says.film), button('b', says.shut, () => box.close()));
  box.onclick = e => { if (e.target === box) box.close(); }; box.onclose = () => box.remove();
  document.body.append(box); box.showModal();
  if (finger && navigator.share) take.click();
}
