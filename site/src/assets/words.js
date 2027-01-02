// Every form that makes a flower: a sentence typed by the visitor goes into the petals of the piece on the page, and the result opens as a link. The pages of the examples and the page for wrong addresses have one too.
// It asks for the sentence and for nothing else. Whom it is for is asked when the flower is open (view.js).
import { did } from './did.js';
import { MOST, noted } from './gift.js';
import { EMOJI, made, pack, titled, unpack } from './share.js';

const form = document.getElementById('words'), text = document.getElementById('sentence'), label = form.querySelector('.ask span'), asks = label.textContent, turkish = document.documentElement.lang === 'tr';
const kinds = [...form.querySelectorAll('[name=kind]')], chosen = () => kinds.find(k => k.checked);
const film = document.getElementById('film'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const at = path => new URL('../' + path, import.meta.url).href;       // from the front page as well as from a folder
let to = '';                                                          // somebody answers a flower: whoever signed it gets this one
const keep = () => history.replaceState([text.value, chosen()?.value, to], '');
/** Every petal says it, those with words of their own too. */
function tell(piece, words) {
  ((piece.glyphs ||= {}).materials ||= {}).petal = words;
  for (const a of piece.actor) for (const x of [a, ...(a.each || [])]) {
    if (a.type === 'flower' && x.material) piece.glyphs.materials[x.material] = words;                 // petals that take their colour from something else
    if (/^text:/.test(x.glyphs?.petal)) x.glyphs.petal = words;
  }
}
async function make(where) {
  text.setCustomValidity(!EMOJI.test(text.value) ? '' : turkish ? 'Emoji kullanmayalım, burada her şey harflerle çiziliyor.' : 'No emoji, please. Everything here is drawn with letters.'); if (!text.reportValidity()) return;
  const words = text.value.trim().replace(/\s+/g, ' ') || text.placeholder, piece = await unpack((chosen() || form).dataset.piece);
  tell(piece, `text:${words} `);
  (piece.piece ||= {}).title = titled(words);
  if (text.value.trim()) delete piece.caption;                      // the line on the picture belonged to the old sentence
  if (turkish || where !== 'edit') piece.gift = { to: '', note: '', from: '', lang: turkish ? 'tr' : 'en' };       // a flower to send ends open, with or without an envelope (view.js)
  const code = '#' + await pack(piece);
  made(code); keep(); did('form');                                                 // whoever comes back to correct a word finds the sentence again
  location.href = at(`${where !== 'edit' ? turkish ? 'cicek' : 'v' : turkish ? 'tr/cicek-editoru' : 'editor'}/${code}`);
}
// The tall film shows what is chosen. It is fetched when it comes into sight: on phones it stands below the form, and most people never scroll there
let seen = false, ready = false;                                       // films wait until the page is there: what is seen first is a picture
const roll = () => { if (!calm && ready) seen ? film.play().catch(() => {}) : film.pause(); };
if (film) new IntersectionObserver(all => { seen = all.at(-1).isIntersecting; roll(); }, { threshold: .1 }).observe(film);
const begin = () => { ready = true; if (film) roll(); else if (!calm) document.querySelector('.hero video')?.play().catch(() => {}); if (!calm) for (const v of document.querySelectorAll('.kinds video[data-src]')) if (!v.closest('details')) v.src = v.dataset.src; };
document.readyState === 'complete' ? begin() : addEventListener('load', begin, { once: true });
function choose(kind) {
  const { say, film: src, poster, cut } = kind.dataset;
  text.placeholder = say;
  if (film.getAttribute('src') === src) return;
  Object.assign(film, { poster, src }); film.style.objectPosition = `50% ${cut}`; film.setAttribute('aria-label', kind.closest('label').title); roll();
}
for (const kind of kinds) kind.onchange = () => choose(kind);
kinds[0]?.closest('details')?.addEventListener('toggle', e => { for (const v of e.target.querySelectorAll('video')) Object.assign(v, v.dataset); }, { once: true });      // where the choice is closed, its small films wait until somebody asks
const again = () => {
  if (Array.isArray(history.state)) { const [was, kind, name] = history.state; text.value ||= was; for (const k of kinds) if (k.value === kind) k.checked = true; to = name || ''; }
  if (chosen()) choose(chosen());                                      // a browser may remember it by itself
  label.textContent = !to ? asks : turkish ? `${asks}, ${to} için` : `${asks} for ${to}`;
};
if (location.hash.startsWith('#to=')) {
  try { to = decodeURIComponent(location.hash.slice(4)).trim().slice(0, MOST.to); noted({ to, note: '', from: '' }); } catch { /* a mangled address: then without the name */ }
  history.replaceState([text.value, chosen()?.value, to], '', location.pathname + location.search);
}
again();
addEventListener('pageshow', e => e.persisted && setTimeout(again));   // Safari empties such fields when somebody comes back, right after this event
form.onsubmit = e => { e.preventDefault(); make(); };
text.addEventListener('input', () => text.setCustomValidity(''));      // as long as a field has something against it, the browser sends nobody on
/** The engine comes while the sentence is being written, so that the flower need not wait for it. The page it opens on names everything it needs at its top (early() in site/build.py). */
let ahead = async () => {
  ahead = () => {}; if (navigator.connection?.saveData) return;
  const door = at(turkish ? 'cicek/' : 'v/');
  try { for (const [, to] of (await (await fetch(door)).text()).matchAll(/<link rel="(?:module)?preload" href="([^"]+)"/g)) fetch(new URL(to, door), { priority: 'low' }).catch(() => {}); } catch { /* then it comes with the flower */ }
};
for (const sign of ['focusin', 'change']) form.addEventListener(sign, () => ahead());      // writing in the field, or choosing another flower: in Safari a tap on a choice gives it no focus
for (const a of document.querySelectorAll('.doors a:is([href*="editor/"], [href*="cicek-editoru/"])')) a.addEventListener('click', e => { if ((text.value.trim() || kinds[0]?.checked === false) && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); make('edit'); } });   // what is already written or chosen comes along
if (form.dataset.early) make();                                        // the button was pressed before this script had arrived
if (calm) for (const v of document.querySelectorAll('video')) { v.removeAttribute('autoplay'); v.pause(); if (v.closest('.kinds, .hero')) v.load(); else v.controls = true; }
/* A mouse on the picture of an example plays its film. A finger only pushes the row along. */
if (!calm) for (const a of document.querySelectorAll('.wall a')) a.addEventListener('pointerenter', e => {
  const f = a.querySelector('figure'); if (e.pointerType !== 'mouse' || f.querySelector('video')) return;
  const v = Object.assign(document.createElement('video'), { src: a.dataset.film, muted: true, loop: true, playsInline: true }); f.append(v); v.play().catch(() => {});
});
