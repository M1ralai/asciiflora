// The API of asciiflora.com: accounts, saved pieces, short links. Hono on Cloudflare Pages, D1 as database (site/migrations).
// The password never arrives here. The browser stretches it (src/assets/account.js) and sends the result, the "proof"; a salted hash of that is kept.
import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

const DAY = 86400, STAY = 90 * DAY, PIECES = 300, RECIPE = 64 * 1024, COVER = 40 * 1024;
const NAME = /^[a-z0-9_]{3,20}$/, PROOF = /^[0-9a-f]{64}$/, LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789';      // no l, o, 0, 1: codes get copied by hand
const now = () => Math.floor(Date.now() / 1000);
const random = n => { let s = ''; while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 256 - 256 % LETTERS.length && s.length < n) s += LETTERS[b % LETTERS.length]; return s; };
const hash = async (...parts) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\n'))))].map(b => b.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length); return d === 0; };

class Refuse extends Error { constructor(status, message) { super(message); this.status = status; } }
const refuse = (status, message) => { throw new Refuse(status, message); };

const app = new Hono().basePath('/api');
app.onError((e, c) => {
  if (e instanceof Refuse) return c.json({ error: e.message }, e.status);
  console.error(e);
  return c.json({ error: 'Something went wrong on our side. Try again in a moment.' }, 500);
});
app.notFound(c => c.json({ error: 'There is nothing at this address.' }, 404));
app.use('*', async (c, next) => {
  if (!['GET', 'HEAD'].includes(c.req.method)) {                                     // only our own pages may change something
    if (c.req.header('origin') !== new URL(c.req.url).origin) refuse(403, 'This request did not come from the site.');
    if (Number(c.req.header('content-length') || 0) > 256 * 1024) refuse(413, 'This is too large.');
  }
  await next();
  c.header('cache-control', 'no-store');
  c.header('x-content-type-options', 'nosniff');
});

const body = async c => {
  const text = await c.req.text();
  if (text.length > 256 * 1024) refuse(413, 'This is too large.');
  let b;
  try { b = JSON.parse(text); } catch { refuse(400, 'Not valid JSON.'); }
  return b && typeof b === 'object' ? b : refuse(400, 'Not valid JSON.');
};

/** Counts one try and refuses when there were too many. */
async function count(c, what, most, seconds) {
  const db = c.env.DB, t = now(), day = Math.floor(t / DAY);
  await db.prepare('INSERT OR IGNORE INTO salts VALUES (?, ?)').bind(day, random(32)).run();
  const { salt } = await db.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first(), key = await hash(salt, what);
  const { n } = await db.prepare('INSERT INTO tries VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET n = iif(until < ?3, 1, n + 1), until = iif(until < ?3, ?2, until) RETURNING n').bind(key, t + seconds, t).first();
  if (n === 1) await db.batch([db.prepare('DELETE FROM tries WHERE until < ?').bind(t), db.prepare('DELETE FROM salts WHERE day < ?').bind(day)]);
  if (n > most) refuse(429, 'Too many tries. Wait a while and try again.');
}
const from = c => {                                                                    // an IPv6 household has a whole /64
  const ip = c.req.header('cf-connecting-ip') || 'local';
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
};

// ---------- who is it ----------
const jar = c => new URL(c.req.url).protocol === 'https:' ? '__Host-flora' : 'flora';
async function enter(c, user) {
  const token = random(40), db = c.env.DB;
  await db.batch([db.prepare('DELETE FROM sessions WHERE expires < ?').bind(now()), db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(await hash(token), user, now() + STAY)]);
  setCookie(c, jar(c), token, { path: '/', httpOnly: true, secure: new URL(c.req.url).protocol === 'https:', sameSite: 'Lax', maxAge: STAY });
}
async function whoami(c) {
  const token = getCookie(c, jar(c));
  return token ? c.env.DB.prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user WHERE token = ? AND expires > ?').bind(await hash(token), now()).first() : null;
}
const me = async c => await whoami(c) || refuse(401, 'Log in first.');
const names = b => { const n = String(b.name || '').trim().toLowerCase(); return NAME.test(n) ? n : refuse(400, 'A name has 3 to 20 letters, digits or underscores.'); };
const proofs = p => typeof p === 'string' && PROOF.test(p) ? p : refuse(400, 'The password is missing.');
const right = async (user, proof) => same(user.proof, await hash(user.salt, proof));

app.get('/me', async c => c.json({ name: (await whoami(c))?.name ?? null }));

app.post('/signup', async c => {
  const b = await body(c), name = names(b), proof = proofs(b.proof);
  await count(c, `signup ${from(c)}`, 10, 3600);
  const salt = random(24), code = random(20);
  const made = await c.env.DB.prepare('INSERT INTO users (name, salt, proof, recovery, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT(name) DO NOTHING RETURNING id')
    .bind(name, salt, await hash(salt, proof), await hash(code), now()).first();
  if (!made) refuse(409, 'This name is taken.');
  await enter(c, made.id);
  return c.json({ name, code });
});

app.post('/login', async c => {
  const b = await body(c), name = names(b), proof = proofs(b.proof);
  await count(c, `login ${from(c)}`, 30, 900);
  await count(c, `login ${from(c)} ${name}`, 10, 900);
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE name = ?').bind(name).first();
  if (!user || !await right(user, proof)) refuse(403, 'Name or password is wrong.');
  await enter(c, user.id);
  return c.json({ name });
});

app.post('/recover', async c => {
  const b = await body(c), name = names(b), proof = proofs(b.proof), given = String(b.code || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  await count(c, `recover ${from(c)}`, 10, 900);
  const db = c.env.DB, user = await db.prepare('SELECT * FROM users WHERE name = ?').bind(name).first();
  if (!user || !same(user.recovery, await hash(given))) refuse(403, 'Name or recovery code is wrong.');
  const salt = random(24), code = random(20);
  await db.batch([db.prepare('UPDATE users SET salt = ?, proof = ?, recovery = ? WHERE id = ?').bind(salt, await hash(salt, proof), await hash(code), user.id), db.prepare('DELETE FROM sessions WHERE user = ?').bind(user.id)]);
  await enter(c, user.id);
  return c.json({ name, code });
});

app.post('/logout', async c => {
  const token = getCookie(c, jar(c));
  if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(await hash(token)).run();
  deleteCookie(c, jar(c), { path: '/', secure: new URL(c.req.url).protocol === 'https:' });
  return c.json({});
});

/** Deleting an account and changing the password need the password once more. */
async function sure(c, given) {
  const user = await me(c);
  await count(c, `sure ${user.id}`, 10, 900);
  return await right(user, proofs(given)) ? user : refuse(403, 'The password is wrong.');
}
app.post('/password', async c => {
  const b = await body(c), user = await sure(c, b.old), salt = random(24), db = c.env.DB;
  await db.batch([db.prepare('UPDATE users SET salt = ?, proof = ? WHERE id = ?').bind(salt, await hash(salt, proofs(b.proof)), user.id), db.prepare('DELETE FROM sessions WHERE user = ?').bind(user.id)]);
  await enter(c, user.id);
  return c.json({});
});
app.post('/leave', async c => {
  const user = await sure(c, (await body(c)).proof), db = c.env.DB;
  await db.batch([...['pieces', 'sessions'].map(t => db.prepare(`DELETE FROM ${t} WHERE user = ?`).bind(user.id)), db.prepare('DELETE FROM users WHERE id = ?').bind(user.id)]);
  deleteCookie(c, jar(c), { path: '/', secure: new URL(c.req.url).protocol === 'https:' });
  return c.json({});
});

// ---------- pieces ----------
function recipe(b) {
  const p = b.piece, data = JSON.stringify(p ?? null);
  if (!p || typeof p !== 'object' || !Array.isArray(p.actor)) refuse(400, 'This is not a piece.');
  if (new TextEncoder().encode(data).length > RECIPE) refuse(413, 'This piece is too large to be saved.');
  const cover = typeof b.cover === 'string' && b.cover.length <= COVER && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.cover) ? b.cover : '';
  return { data, cover, title: String(p.piece?.title || 'Untitled').slice(0, 60) };
}
const gone = 'This piece does not exist any more.';

app.get('/pieces', async c => {
  const user = await me(c), { results } = await c.env.DB.prepare('SELECT id, title, cover, shared, updated FROM pieces WHERE user = ? ORDER BY updated DESC').bind(user.id).all();
  return c.json({ pieces: results.map(p => ({ ...p, shared: !!p.shared })) });
});
app.post('/pieces', async c => {
  const user = await me(c), r = recipe(await body(c)), id = random(10), t = now();
  await count(c, `save ${user.id}`, 100, 3600);
  const made = await c.env.DB.prepare('INSERT INTO pieces (id, user, title, data, cover, created, updated) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?6 WHERE (SELECT count(*) FROM pieces WHERE user = ?2) < ?7 RETURNING id')
    .bind(id, user.id, r.title, r.data, r.cover, t, PIECES).first();
  if (!made) refuse(409, `You have ${PIECES} saved pieces, which is the most. Delete one first.`);
  return c.json({ id, shared: false });
});
app.get('/pieces/:id', async c => {
  const user = await me(c), p = await c.env.DB.prepare('SELECT id, data, shared FROM pieces WHERE id = ? AND user = ?').bind(c.req.param('id'), user.id).first() || refuse(404, gone);
  return c.json({ id: p.id, shared: !!p.shared, piece: JSON.parse(p.data) });
});
app.put('/pieces/:id', async c => {
  const user = await me(c), r = recipe(await body(c));
  await count(c, `change ${user.id}`, 600, 3600);
  const p = await c.env.DB.prepare('UPDATE pieces SET title = ?, data = ?, cover = ?, updated = ? WHERE id = ? AND user = ? RETURNING id, shared').bind(r.title, r.data, r.cover, now(), c.req.param('id'), user.id).first() || refuse(404, gone);
  return c.json({ id: p.id, shared: !!p.shared });
});
app.post('/pieces/:id/share', async c => {
  const user = await me(c), b = await body(c), on = b.on === true;
  const p = await c.env.DB.prepare('UPDATE pieces SET shared = ? WHERE id = ? AND user = ? RETURNING id').bind(+on, c.req.param('id'), user.id).first() || refuse(404, gone);
  if (on) await happened(c.env.DB, 'short', b.lang);
  return c.json({ id: p.id, shared: on });
});
app.delete('/pieces/:id', async c => {
  const user = await me(c);
  await c.env.DB.prepare('DELETE FROM pieces WHERE id = ? AND user = ?').bind(c.req.param('id'), user.id).run();
  return c.json({});
});

// ---------- what happened ----------
/** What the pages report (src/assets/did.js). The MCP server adds mcp_try and mcp, a short link adds short. */
const WHAT = ['form', 'done', 'open', 'envelope', 'link', 'mp4', 'png', 'toml', 'ascii', 'plain'];
/** Writes down that something happened, and when. It never stands in the way of what happened. */
export const happened = (db, what, lang) => db.prepare('INSERT INTO events (at, what, lang) VALUES (?, ?, ?)').bind(now(), what, lang === 'tr' ? 'tr' : 'en').run().catch(e => console.error('not counted', what, e));
app.post('/did', async c => {
  const b = await body(c);
  if (!WHAT.includes(b.what)) refuse(400, 'Nothing has this name.');
  await count(c, `did ${from(c)}`, 300, 3600);
  await happened(c.env.DB, b.what, b.lang);
  return c.json({});
});

/** A piece behind a short link, for everyone. -> recipe as JSON text, or null */
export const shared = async (db, id) => /^[a-z0-9]{10}$/.test(id) ? (await db.prepare('SELECT data FROM pieces WHERE id = ? AND shared = 1').bind(id).first())?.data ?? null : null;
/** What a messenger may show of it. -> { title, cover, piece } or null */
export const preview = async (db, id) => {
  const p = /^[a-z0-9]{10}$/.test(id) && await db.prepare('SELECT title, cover, data FROM pieces WHERE id = ? AND shared = 1').bind(id).first();
  return p ? { title: p.title, cover: p.cover, piece: JSON.parse(p.data) } : null;
};
app.get('/p/:id/cover.jpg', async c => {
  const p = await preview(c.env.DB, c.req.param('id'));
  if (!p?.cover || p.piece.gift) refuse(404, 'There is no picture.');                    // the flower in a gift stays a surprise
  return c.body(Uint8Array.from(atob(p.cover.split(',')[1]), x => x.charCodeAt(0)), 200, { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' });
});
app.get('/p/:id', async c => {
  const data = await shared(c.env.DB, c.req.param('id'));
  return data ? c.body(`{"piece":${data}}`, 200, { 'content-type': 'application/json' }) : refuse(404, 'This link does not lead to a piece any more. Whoever made it has taken it back.');
});

export default app;
