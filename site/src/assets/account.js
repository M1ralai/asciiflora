// Accounts: talking to the API, the forms to sign up and log in, and the drafts that stay on this device.
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && typeof v !== 'string' ? (e[k] = v) : e.setAttribute(k, v);
  e.append(...kids.flat(9).filter(k => k != null));
  return e;
};

export async function api(method, path, body) {
  let r;
  try { r = await fetch('/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('No connection. Your work is still here, try again in a moment.'); }
  const answer = await r.json().catch(() => ({ error: 'The server did not answer properly. Try again in a moment.' }));
  if (!r.ok || answer.error) throw Object.assign(new Error(answer.error || 'That did not work.'), { status: r.status });
  return answer;
}

/** The password stays in the browser: only the result of 600,000 rounds is sent, and the server keeps a salted hash of that. */
export async function proof(name, password) {
  const bytes = s => new TextEncoder().encode(s), key = await crypto.subtle.importKey('raw', bytes(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: bytes('asciiflora:' + name.trim().toLowerCase()) }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export const field = (label, props, hint) => el('label', { class: 'ask' }, el('span', {}, label), el('input', { required: true, ...props }), hint ? el('small', { class: 'hint' }, hint) : null);
const secret = (label, id, fresh, hint) => field(label, { type: 'password', id, autocomplete: fresh ? 'new-password' : 'current-password', minlength: fresh ? '8' : '1', maxlength: '200' }, hint);
const nameField = fresh => field('Name', { id: 'who', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, maxlength: '20', pattern: '[A-Za-z0-9_]{3,20}', title: '3 to 20 letters, digits or underscores' }, fresh ? '3 to 20 letters, digits or underscores. Only you see it.' : null);

/** A form whose button waits for the server and which shows what went wrong. */
export function form(fields, label, send, ...more) {
  const wrong = el('p', { class: 'wrong', role: 'alert' }), go = el('button', { class: 'b main' }, label);
  const f = el('form', { class: 'account' }, fields, wrong, el('div', { class: 'line' }, go, more));
  f.onsubmit = async e => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = true; wrong.textContent = '';
    try { await send(id => f.querySelector('#' + id).value); } catch (err) { wrong.textContent = err.message; }
    go.disabled = false;
  };
  return f;
}

/** Fills box with the forms. done(name) follows once somebody is logged in and has seen the recovery code. */
export function door(box, done, { why = '', first = 'signup', cancel } = {}) {
  const other = (text, to) => el('button', { type: 'button', class: 'b plain', onclick: () => show(to) }, text), leave = () => cancel ? el('button', { type: 'button', class: 'b', onclick: cancel }, 'Not now') : null;
  const code = ({ name, code }) => {
    const text = code.match(/.{5}/g).join('-'), said = el('span', { role: 'status' });
    box.replaceChildren(el('h2', {}, 'Keep this code'), el('p', {}, 'It is the only way back in if you forget your password. We have no e-mail address of yours and cannot help without it.'),
      el('p', { class: 'code' }, text),
      el('div', { class: 'line' }, el('button', { class: 'b', onclick: async () => { try { await navigator.clipboard.writeText(text); said.textContent = 'Copied.'; } catch { said.textContent = 'Select it to copy.'; } } }, 'Copy'),
        el('button', { class: 'b main', onclick: () => done(name) }, 'I have kept it'), said));
  };
  const views = {
    signup: () => [el('h2', {}, 'Make an account'), el('p', {}, why || 'Keep your pieces and open them on any device.'),
      form([nameField(true), secret('Password', 'pass', true, 'At least 8 characters.')], 'Create account', async v => code(await api('POST', '/signup', { name: v('who'), proof: await proof(v('who'), v('pass')) })), other('I have one', 'login'), leave())],
    login: () => [el('h2', {}, 'Log in'),
      form([nameField(false), secret('Password', 'pass', false)], 'Log in', async v => done((await api('POST', '/login', { name: v('who'), proof: await proof(v('who'), v('pass')) })).name), other('New here', 'signup'), other('Forgot it', 'recover'), leave())],
    recover: () => [el('h2', {}, 'Choose a new password'), el('p', {}, 'With the recovery code you got when you made the account. You will get a new one.'),
      form([nameField(false), field('Recovery code', { id: 'code', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, maxlength: '40' }), secret('New password', 'pass', true, 'At least 8 characters.')], 'Set password', async v => code(await api('POST', '/recover', { name: v('who'), code: v('code'), proof: await proof(v('who'), v('pass')) })), other('Back', 'login'), leave())],
  };
  const show = v => { box.replaceChildren(...views[v]()); box.querySelector('input').focus(); };
  show(first);
}

// ---------- drafts: changed, but not saved to an account ----------
const SHELF = 'asciiflora.drafts';
export const drafts = {
  all() { try { const d = JSON.parse(localStorage.getItem(SHELF)); return Array.isArray(d) ? d.filter(x => x && typeof x.code === 'string') : []; } catch { return []; } },
  write(list) { list = list.slice(0, 12); for (; list.length; list = list.slice(0, -1)) try { localStorage.setItem(SHELF, JSON.stringify(list)); return; } catch { /* full: the oldest goes */ } try { localStorage.removeItem(SHELF); } catch { /* blocked */ } },
  /** { key, id of the saved piece or null, code, title, cover, at } */
  keep(d) { this.write([d, ...this.all().filter(x => x.key !== d.key)]); },
  drop(key) { this.write(this.all().filter(x => x.key !== key)); },
};
export const ago = seconds => {
  const s = Date.now() / 1000 - seconds, f = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  return s < 60 ? 'just now' : s < 3600 ? f.format(-Math.floor(s / 60), 'minute') : s < 86400 ? f.format(-Math.floor(s / 3600), 'hour') : s < 30 * 86400 ? f.format(-Math.floor(s / 86400), 'day') : new Date(seconds * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
