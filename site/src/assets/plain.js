// Flowers to copy as text. The pages hold every flower in every size, and the style shows the chosen one. Here they are copied, and one of them grows when somebody wants to see it from close by.
import { did } from './did.js';
const list = document.querySelector('.plain'), { copied, said } = list.dataset, note = document.getElementById('said');
const size = () => document.querySelector('[name=size]:checked').value, shown = li => li.querySelector(`pre[data-n="${size()}"]`);
/** In a message only three backticks on both sides make letters equally wide. WhatsApp, Discord, Telegram and Slack all know them. */
const fenced = text => size() === '24' ? '```\n' + text + '\n```' : text;

let back = 0;
async function copy(b, text, from, name) {
  const words = b.dataset.words ||= b.textContent;
  try { await navigator.clipboard.writeText(text); } catch { return getSelection().selectAllChildren(from); }      // not allowed: then it is marked, and the keyboard copies it
  did('plain');
  for (const other of document.querySelectorAll('.copy[data-words]')) other.textContent = other.dataset.words;
  b.textContent = copied; note.textContent = said.replace('#', name);
  clearTimeout(back); back = setTimeout(() => { b.textContent = words; note.textContent = ''; }, 4000);
}
for (const b of document.querySelectorAll('.copy')) b.onclick = () => {
  const li = b.closest('li'), one = li.querySelector('code'), from = one || shown(li);
  copy(b, one ? one.textContent : fenced(from.textContent), from, li.querySelector('h2, span').textContent);
};
for (const art of document.querySelectorAll('.art')) art.onclick = () => {
  if (getSelection().toString().trim()) return;                       // somebody marks the characters by hand
  const li = art.closest('li'), on = !li.classList.contains('on');
  for (const other of list.children) { other.classList.toggle('on', on && other === li); other.querySelector('.grow').setAttribute('aria-expanded', on && other === li); }
  if (on) li.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
