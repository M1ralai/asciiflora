// Front pages and landing pages: a sentence typed by the visitor goes into the petals of the piece on the page, and the result opens as a link.
import { doorOf } from './gift.js';
import { pack, unpack } from './share.js';

const form = document.getElementById('words'), fields = ['sentence', 'to', 'note', 'from'].map(id => document.getElementById(id)), text = fields[0];
const at = path => new URL('../' + path, import.meta.url).href;       // from the front page as well as from a folder
async function make(where) {
  const words = text.value.trim().replace(/\s+/g, ' ') || text.placeholder, piece = await unpack((form.querySelector('[name=kind]:checked') || form).dataset.piece);
  piece.glyphs.materials.petal = `text:${words} `;
  piece.piece.title = words.length > 40 ? words.slice(0, 40).replace(/\s\S*$/, '') + ' …' : words;
  if (text.value.trim()) delete piece.caption;                      // the line on the picture belonged to the old sentence
  const [, to, note, from] = fields.map(f => f.value.trim()), lang = document.documentElement.lang;
  if (to || note || from || lang === 'tr' || where !== 'edit') piece.gift = { to, note, from, lang };       // a flower to send is a gift without an envelope too: it ends open (view.js)
  const code = '#' + await pack(piece);
  try { sessionStorage.setItem('made', code); } catch { /* only the button for sending is missing then */ }
  history.replaceState(fields.map(f => f.value), '');                 // whoever comes back to correct a word finds them all again
  location.href = at(`${where === 'edit' ? 'editor' : doorOf(piece)}/${code}`);
}
const kinds = [...form.querySelectorAll('[name=kind]')], film = document.getElementById('film');
function choose(kind) {
  text.placeholder = kind.dataset.say;
  const src = at(`clips/${kind.dataset.film}.mp4`);
  if (film.src === src) return;
  film.poster = at(`media/${kind.dataset.film}.webp`); film.src = src; film.setAttribute('aria-label', kind.closest('label').title);
}
for (const kind of kinds) { kind.onchange = () => choose(kind); if (kind.checked) choose(kind); }       // a browser may remember the choice
const wrap = form.querySelector('details'), inside = () => { wrap.querySelector('small').textContent = wrap.open ? '' : fields.slice(1).map(f => f.value.trim()).find(Boolean) || ''; };
const again = () => { if (Array.isArray(history.state)) fields.forEach((f, i) => { f.value ||= history.state[i]; }); inside(); };
if (location.hash.startsWith('#to=')) {                                  // somebody answers a flower: whoever signed it is the name on the envelope
  try { fields[1].value = decodeURIComponent(location.hash.slice(4)).slice(0, fields[1].maxLength); } catch { /* a mangled address: then without the name */ }
  history.replaceState(fields.map(f => f.value), '', location.pathname + location.search);
}
wrap.ontoggle = inside; again();                                       // what was written counts although it is closed, so the closed line shows it
addEventListener('pageshow', e => e.persisted && setTimeout(again));   // Safari empties such fields when somebody comes back, right after this event
form.onsubmit = e => { e.preventDefault(); make(e.submitter?.value); };
for (const a of document.querySelectorAll('.doors a[href$="editor/"]')) a.addEventListener('click', e => { if (text.value.trim() && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); make('edit'); } });   // what is already written comes along
if (form.dataset.early) make(form.dataset.early);                      // the button was pressed before this script had arrived
if (matchMedia('(prefers-reduced-motion: reduce)').matches) for (const v of document.querySelectorAll('video')) { v.removeAttribute('autoplay'); v.pause(); if (v.closest('.kinds, .hero')) v.load(); else v.controls = true; }
