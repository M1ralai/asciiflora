// Landing pages: a sentence typed by the visitor goes into the petals of the piece on the page, and the result opens as a link.
import { doorOf } from './gift.js';
import { pack, unpack } from './share.js';

const form = document.getElementById('words'), text = document.getElementById('sentence');
async function make(where) {
  const words = text.value.trim().replace(/\s+/g, ' ') || text.placeholder, piece = await unpack((form.querySelector('[name=kind]:checked') || form).dataset.piece);
  piece.glyphs.materials.petal = `text:${words} `;
  piece.piece.title = words.length > 40 ? words.slice(0, 40).replace(/\s\S*$/, '') + ' …' : words;
  if (text.value.trim()) delete piece.caption;                      // the line on the picture belonged to the old sentence
  const to = document.getElementById('to').value.trim(), note = document.getElementById('note').value.trim(), from = document.getElementById('from').value.trim();
  const lang = document.documentElement.lang;
  if (to || note || from || lang === 'tr') piece.gift = { to, note, from, lang };
  const code = '#' + await pack(piece);
  try { sessionStorage.setItem('made', code); } catch { /* only the button for sending is missing then */ }
  location.href = `../${where === 'edit' ? 'editor' : doorOf(piece)}/${code}`;
}
const kinds = [...form.querySelectorAll('[name=kind]')], film = document.getElementById('film');
function choose(kind) {
  text.placeholder = kind.dataset.say;
  const src = `../clips/${kind.dataset.film}.mp4`;
  if (film.getAttribute('src') === src) return;
  film.poster = `../media/${kind.dataset.film}.webp`; film.src = src; film.setAttribute('aria-label', kind.closest('label').title);
}
for (const kind of kinds) { kind.onchange = () => choose(kind); if (kind.checked) choose(kind); }       // a browser may remember the choice
form.onsubmit = e => { e.preventDefault(); make(e.submitter?.value); };
if (form.dataset.early) make(form.dataset.early);                      // the button was pressed before this script had arrived
if (matchMedia('(prefers-reduced-motion: reduce)').matches) for (const v of document.querySelectorAll('video')) { v.removeAttribute('autoplay'); v.pause(); if (v.closest('.kinds')) v.load(); else v.controls = true; }
