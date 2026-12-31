// Accounts: talking to the API, the forms to sign up and log in, and what stays on this device: the drafts, and the language.
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && typeof v !== 'string' ? (e[k] = v) : e.setAttribute(k, v);
  e.append(...kids.flat(9).filter(k => k != null));
  return e;
};

/** A page in another language brings its words along (me-tr.js). # is what the sentence is about. */
let words = {};
export const speak = table => { words = { ...words, ...table }; };
export const say = (s, ...about) => { const w = words[s] ?? s; return typeof w === 'function' ? w(...about) : w.replace(/#/g, m => about.length ? about.shift() : m); };

export async function api(method, path, body) {
  let r;
  try { r = await fetch('/api' + path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error(say('No connection. Your work is still here, try again in a moment.')); }
  const answer = await r.json().catch(() => ({ error: 'The server did not answer properly. Try again in a moment.' }));
  if (!r.ok || answer.error) throw Object.assign(new Error(say(answer.error || 'That did not work.')), { status: r.status });
  return answer;
}

/** The password stays in the browser: only the result of 600,000 rounds is sent, and the server keeps a salted hash of that. */
export async function proof(name, password) {
  const bytes = s => new TextEncoder().encode(s), key = await crypto.subtle.importKey('raw', bytes(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: bytes('asciiflora:' + name.trim().toLowerCase()) }, key, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export const field = (label, props, hint) => el('label', { class: 'ask' }, el('span', {}, label), el('input', { required: true, ...props }), hint ? el('small', { class: 'hint' }, hint) : null);
const secret = (label, id, fresh) => field(say(label), { type: 'password', id, autocomplete: fresh ? 'new-password' : 'current-password', minlength: fresh ? '8' : '1', maxlength: '200' }, fresh ? say('At least 8 characters.') : null);
const nameField = fresh => field(say('Name'), { id: 'who', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, maxlength: '20', pattern: '[A-Za-z0-9_]{3,20}', title: say('3 to 20 letters, digits or underscores') }, fresh ? say('3 to 20 letters, digits or underscores. Only you see it.') : null);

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
  const other = (text, to) => el('button', { type: 'button', class: 'b plain', onclick: () => show(to) }, say(text)), leave = () => cancel ? el('button', { type: 'button', class: 'b', onclick: cancel }, say('Not now')) : null, head = (title, text) => [el('h2', {}, say(title)), text ? el('p', {}, say(text)) : null].filter(Boolean);
  const code = ({ name, code }) => {
    const text = code.match(/.{5}/g).join('-'), said = el('span', { role: 'status' });
    box.replaceChildren(...head('Keep this code', 'It is the only way back in if you forget your password. We have no e-mail address of yours and cannot help without it.'),
      el('p', { class: 'code' }, text),
      el('div', { class: 'line' }, el('button', { class: 'b', onclick: async () => { try { await navigator.clipboard.writeText(text); said.textContent = say('Copied.'); } catch { said.textContent = say('Select it to copy.'); } } }, say('Copy')),
        el('button', { class: 'b main', onclick: () => done(name) }, say('I have kept it')), said));
  };
  const views = {
    signup: () => [...head('Make an account', why || 'Keep your pieces and open them on any device.'),
      form([nameField(true), secret('Password', 'pass', true)], say('Create account'), async v => code(await api('POST', '/signup', { name: v('who'), proof: await proof(v('who'), v('pass')) })), other('I have one', 'login'), leave())],
    login: () => [...head('Log in'),
      form([nameField(false), secret('Password', 'pass', false)], say('Log in'), async v => done((await api('POST', '/login', { name: v('who'), proof: await proof(v('who'), v('pass')) })).name), other('New here', 'signup'), other('Forgot it', 'recover'), leave())],
    recover: () => [...head('Choose a new password', 'With the recovery code you got when you made the account. You will get a new one.'),
      form([nameField(false), field(say('Recovery code'), { id: 'code', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, maxlength: '40' }), secret('New password', 'pass', true)], say('Set password'), async v => code(await api('POST', '/recover', { name: v('who'), code: v('code'), proof: await proof(v('who'), v('pass')) })), other('Back', 'login'), leave())],
  };
  const show = v => { box.replaceChildren(...views[v]()); box.querySelector('input').focus(); };
  show(first);
}

// ---------- drafts: changed, but not saved to an account ----------
const SHELF = 'asciiflora.drafts';
export const drafts = {
  all() { try { const d = JSON.parse(localStorage.getItem(SHELF)); return Array.isArray(d) ? d.filter(x => x && typeof x.code === 'string') : []; } catch { return []; } },
  write(list) { list = list.slice(0, 12); for (; list.length; list = list.slice(0, -1)) try { localStorage.setItem(SHELF, JSON.stringify(list)); return true; } catch { /* full: the oldest goes */ } try { localStorage.removeItem(SHELF); } catch { /* blocked */ } return false; },
  /** { key, id of the saved piece or null, code, title, cover, at } -> true when it is there */
  keep(d) { return this.write([d, ...this.all().filter(x => x.key !== d.key)]); },
  drop(key) { this.write(this.all().filter(x => x.key !== key)); },
};
export const ago = seconds => {
  const s = Date.now() / 1000 - seconds, lang = document.documentElement.lang, f = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  return s < 60 ? say('just now') : s < 3600 ? f.format(-Math.floor(s / 60), 'minute') : s < 86400 ? f.format(-Math.floor(s / 3600), 'hour') : s < 30 * 86400 ? f.format(-Math.floor(s / 86400), 'day') : new Date(seconds * 1000).toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Whoever reads the site in Turkish goes on in Turkish. A page that exists in both languages is a choice, and this device remembers it. The other pages are English: their ways home, to the editor and to the shelf (data-tr, build.py) follow the choice. */
export function tongue() {
  const follow = document.querySelectorAll('a[data-tr]');
  try {
    if (!follow.length) localStorage.setItem('asciiflora.lang', document.documentElement.lang);
    else if (localStorage.getItem('asciiflora.lang') === 'tr') for (const a of follow) a.href = a.dataset.tr;
  } catch { /* blocked: then they stay English */ }
}
