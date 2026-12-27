// Landing pages: a sentence typed by the visitor goes into the petals of the piece on the page, and the result opens as a link.
import { pack, unpack } from './share.js';

const form = document.getElementById('words'), text = document.getElementById('sentence');
async function make(e) {
  e.preventDefault();
  const words = text.value.trim().replace(/\s+/g, ' ') || text.placeholder, piece = await unpack(form.dataset.piece);
  piece.glyphs.materials.petal = `text:${words} `;
  piece.piece.title = words.length > 40 ? words.slice(0, 40).replace(/\s\S*$/, '') + ' …' : words;
  if (text.value.trim()) delete piece.caption;                      // the line on the picture belonged to the old sentence
  const to = document.getElementById('to').value.trim(), note = document.getElementById('note').value.trim(), from = document.getElementById('from').value.trim();
  const lang = document.documentElement.lang;
  if (to || note || from || lang === 'tr') piece.gift = { to, note, from, lang };
  const code = '#' + await pack(piece);
  try { sessionStorage.setItem('made', code); } catch { /* only the button for sending is missing then */ }
  location.href = `../${e.submitter?.value === 'edit' ? 'editor' : 'v'}/${code}`;
}
form.addEventListener('submit', make);
if (matchMedia('(prefers-reduced-motion: reduce)').matches) for (const v of document.querySelectorAll('video')) { v.removeAttribute('autoplay'); v.pause(); v.controls = true; }
