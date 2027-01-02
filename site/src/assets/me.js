// My pieces: one shelf, the newest first. Under each thing stands where it is: on this device, in the account, or behind an open link. The account itself is one line at the end.
// tr/ciceklerim/ is the same page in Turkish (me-tr.js).
import { ago, api, door, drafts, el, field, form, proof, say } from './account.js';

const $ = id => document.getElementById(id), box = $('box');
const button = (cls, words, act) => el('button', { type: 'button', class: cls, onclick: act }, say(words)), shut = words => button('b', words, () => box.close());
const open = (...inside) => { box.replaceChildren(...inside); if (!box.open) box.showModal(); };
const act = f => async e => { const b = e.currentTarget; b.disabled = true; try { await f(b); } catch (err) { open(el('h2', {}, say('That did not work')), el('p', {}, err.message), shut('Close')); } b.disabled = false; };
const ask = (title, text, yes, no, go) => open(el('h2', {}, title), el('p', {}, say(text)), el('div', { class: 'line' }, button('b main', yes, act(async () => { await go(); box.close(); await show(); })), shut(no)));

/** What stands on the shelf. A saved piece with newer changes on this device is one thing. When the one in the account is newer, both stand there: nobody knows which of them is wanted. */
function things(pieces, here) {
  const left = [...here], saved = pieces.map(p => {
    const i = left.findIndex(d => d.id === p.id && d.at >= p.updated), d = i < 0 ? null : left.splice(i, 1)[0];
    return { ...p, at: p.updated, ...d && { title: d.title, cover: d.cover || p.cover, at: d.at, draft: d } };
  });
  return [...saved, ...left.map(d => ({ title: d.title, cover: d.cover, at: d.at, draft: d }))].sort((a, b) => b.at - a.at);
}
function card(x) {
  const { id, draft: d } = x, known = id || d.id, title = x.title && x.title !== 'Untitled' ? x.title : say('Untitled'), acts = el('div', { class: 'acts' });
  const link = id && el('p', { class: 'hint', hidden: !x.shared }, say('Its link is open.'), ' ', button('link', 'Take it back', act(async () => { await api('POST', `/pieces/${id}/share`, { on: false }); x.shared = false; link.hidden = true; })));
  if (id) acts.append(button('link', 'Copy link', act(async b => {
    const url = new URL(`/p/${id}`, location.origin).href;
    if (!x.shared) { await api('POST', `/pieces/${id}/share`, { on: true, lang: document.documentElement.lang }); x.shared = true; }
    link.hidden = false;
    try { await navigator.clipboard.writeText(url); b.textContent = say('Copied'); setTimeout(() => { b.textContent = say('Copy link'); }, 4000); } catch { open(el('h2', {}, say('Your link')), el('p', { class: 'code' }, url), shut('Close')); }
  })));
  if (id && d) acts.append(button('link', 'Drop the changes', () => ask(say('Drop the changes?'), 'What is in your account stays as it is.', 'Drop them', 'Keep them', () => drafts.drop(d.key))));
  acts.append(button('link', 'Delete', () => ask(say('Delete “#”?', title), id ? 'It is gone for good, and so is its link.' : 'It is only on this device and cannot be brought back.', 'Delete it', 'Keep it', async () => { if (id) await api('DELETE', `/pieces/${id}`); if (d) drafts.drop(d.key); })));
  return el('li', {}, el('a', { href: `../${document.documentElement.lang === 'tr' ? 'cicek-editoru' : 'editor'}/${known ? `?p=${known}` : ''}${d ? `#${d.code}` : ''}`, title: say('Open it in the editor') }, el('div', { class: 'face' }, x.cover ? el('img', { src: x.cover, alt: '' }) : null), el('h3', {}, title)),
    el('p', { class: 'hint' }, say(!id ? 'On this device' : d ? 'In your account, with changes only on this device' : 'In your account'), ' · ', ago(x.at)), link, acts);
}

function account(name) {
  const pass = (label, id, fresh) => field(say(label), { id, type: 'password', autocomplete: fresh ? 'new-password' : 'current-password', maxlength: '200', minlength: fresh ? '8' : '1' });
  const sure = (title, text, fields, yes, no, send) => open(el('h2', {}, say(title)), el('p', {}, say(text)), form(fields, say(yes), send, shut(no)));
  return el('details', { class: 'own' }, el('summary', {}, say('Account'), el('small', {}, name)), el('div', { class: 'line' },
    button('b', 'Log out', act(async () => { await api('POST', '/logout', {}); await show(); })),
    button('b', 'Change password', () => sure('Change the password', 'Other devices are logged out.', [pass('Old password', 'old'), pass('New password', 'fresh', true)], 'Change it', 'Cancel',
      async v => { await api('POST', '/password', { old: await proof(name, v('old')), proof: await proof(name, v('fresh')) }); box.close(); })),
    button('b', 'Delete account', () => sure('Delete the account?', 'Your name, all saved pieces and their short links are deleted at once and cannot be brought back.', [pass('Password', 'pass')], 'Delete everything', 'Keep it',
      async v => { await api('POST', '/leave', { proof: await proof(name, v('pass')) }); box.close(); await show(); }))));
}

async function show() {
  const here = drafts.all(), fill = pieces => $('shelf').replaceChildren(...things(pieces, here).map(card));
  let name = null, pieces = [], why = '';
  if (!$('shelf').children.length) fill([]);                             // what is on this device needs no answer from anywhere
  try { ({ name } = await api('GET', '/me')); if (name) ({ pieces } = await api('GET', '/pieces')); } catch (e) { why = e.message; }
  if (pieces.length || !why) fill(pieces);
  $('wait').textContent = why; $('wait').hidden = !why;
  $('none').hidden = !!why || $('shelf').children.length > 0; $('keep').hidden = !!why || !!name;
  $('account').replaceChildren(...name ? [account(name)] : []);
}
const leave = () => $('door').replaceChildren();
for (const b of $('keep').querySelectorAll('button')) b.onclick = () => { $('keep').hidden = true; door($('door'), async () => { leave(); await show(); scrollTo(0, 0); }, { first: b.value, cancel: () => { leave(); $('keep').hidden = false; b.focus(); } }); };
show();
