// My pieces: what is saved in the account, what is only on this device, and the account itself.
import { ago, api, door, drafts, el, form, field, proof } from './account.js';

const main = document.getElementById('main'), box = document.getElementById('box');
const fail = e => { box.replaceChildren(el('h2', {}, 'That did not work'), el('p', {}, e.message), el('button', { class: 'b', onclick: () => box.close() }, 'Close')); if (!box.open) box.showModal(); };
const act = f => async e => { const b = e.currentTarget; b.disabled = true; try { await f(b); } catch (err) { fail(err); } b.disabled = false; };
const face = p => el('a', { class: 'face', href: p.href, 'aria-label': `Open ${p.title}` }, p.cover ? el('img', { src: p.cover, alt: '' }) : null);
const card = (p, when, ...acts) => el('li', {}, face(p), el('h3', {}, p.title), el('div', { class: 'hint' }, when), el('div', { class: 'acts' }, acts));
const ask = (title, text, yes, go) => { box.replaceChildren(el('h2', {}, title), el('p', {}, text), el('div', { class: 'line' }, el('button', { class: 'b main', onclick: act(async () => { await go(); box.close(); }) }, yes), el('button', { class: 'b', onclick: () => box.close() }, 'Keep it'))); box.showModal(); };

function local() {
  const list = drafts.all();
  return list.length ? [el('h2', {}, 'Only on this device'), el('p', { class: 'hint' }, 'Changes you have not saved to an account. The browser keeps the last twelve.'),
    el('ul', { class: 'mine' }, list.map(d => {
      const href = `../editor/${d.id ? `?p=${d.id}` : ''}#${d.code}`;
      return card({ ...d, href }, ago(d.at), el('a', { href }, 'Open'), el('button', { class: 'link', onclick: () => ask('Delete this draft?', `“${d.title}” is only on this device and cannot be brought back.`, 'Delete it', async () => { drafts.drop(d.key); await show(); }) }, 'Delete'));
    }))] : [];
}
function link(p) {
  const url = new URL(`/p/${p.id}`, location.origin).href;
  const copy = el('button', { class: 'link', onclick: act(async b => {
    if (!p.shared) { await api('POST', `/pieces/${p.id}/share`, { on: true }); p.shared = true; }
    let said = 'Copied';
    try { await navigator.clipboard.writeText(url); } catch { box.replaceChildren(el('h2', {}, 'Your short link'), el('p', { class: 'code' }, url), el('button', { class: 'b', onclick: () => box.close() }, 'Close')); box.showModal(); said = 'Copy link'; }
    b.textContent = said; stop.hidden = false;
  }) }, 'Copy link');
  const stop = el('button', { class: 'link', hidden: !p.shared, title: 'The short link stops working', onclick: act(async () => { await api('POST', `/pieces/${p.id}/share`, { on: false }); p.shared = false; stop.hidden = true; copy.textContent = 'Copy link'; }) }, 'Take link back');
  return [copy, stop];
}
const settings = name => el('section', { class: 'door' }, el('h2', {}, 'Account'), el('p', {}, `You are logged in as ${name}.`),
  el('div', { class: 'line' }, el('button', { class: 'b', onclick: act(async () => { await api('POST', '/logout', {}); await show(); }) }, 'Log out'),
    el('button', { class: 'b', onclick: () => {
      const pass = (label, id, kind) => field(label, { id, type: 'password', autocomplete: kind, maxlength: '200', minlength: kind === 'new-password' ? '8' : '1' });
      box.replaceChildren(el('h2', {}, 'Change the password'), el('p', {}, 'Other devices are logged out.'), form([pass('Old password', 'old', 'current-password'), pass('New password', 'fresh', 'new-password')], 'Change it',
        async v => { await api('POST', '/password', { old: await proof(name, v('old')), proof: await proof(name, v('fresh')) }); box.close(); }, el('button', { type: 'button', class: 'b', onclick: () => box.close() }, 'Cancel')));
      box.showModal();
    } }, 'Change password'),
    el('button', { class: 'b', onclick: () => {
      box.replaceChildren(el('h2', {}, 'Delete the account?'), el('p', {}, 'Your name, all saved pieces and their short links are deleted at once and cannot be brought back.'), form([field('Password', { id: 'pass', type: 'password', autocomplete: 'current-password' })], 'Delete everything',
        async v => { await api('POST', '/leave', { proof: await proof(name, v('pass')) }); box.close(); await show(); }, el('button', { type: 'button', class: 'b', onclick: () => box.close() }, 'Keep it')));
      box.showModal();
    } }, 'Delete account')));

async function show() {
  const { name } = await api('GET', '/me');
  if (!name) {
    const d = el('section', { class: 'door' });
    main.replaceChildren(d, ...local());
    return door(d, show, { first: 'login' });
  }
  const { pieces } = await api('GET', '/pieces');
  main.replaceChildren(el('h1', { class: 'small' }, 'My pieces'),
    pieces.length ? el('ul', { class: 'mine' }, pieces.map(p => {
      const href = `../editor/?p=${p.id}`;
      return card({ ...p, href }, ago(p.updated), el('a', { href }, 'Open'), link(p), el('button', { class: 'link', onclick: () => ask('Delete this piece?', `“${p.title}” and its short link are gone for good.`, 'Delete it', async () => { await api('DELETE', `/pieces/${p.id}`); await show(); }) }, 'Delete'));
    })) : el('p', { class: 'text' }, 'Nothing saved yet. ', el('a', { href: '../editor/' }, 'Open the editor'), ' and press Save.'),
    ...local(), settings(name));
}
show().catch(e => { main.replaceChildren(el('p', {}, e.message), ...local()); });
