// Against a running local copy: wrangler d1 migrations apply DB --local && wrangler pages dev, then node api/test.mjs http://127.0.0.1:8788
import assert from 'node:assert/strict';
const B = process.argv[2] || 'http://127.0.0.1:8788', tag = Date.now().toString(36), P = c => c.repeat(64);
class Person {
  cookie = '';
  async go(method, path, body, headers = {}) {
    const r = await fetch(B + path, { method, headers: { origin: B, 'content-type': 'application/json', cookie: this.cookie, ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const c = r.headers.get('set-cookie'); if (c) { this.cookie = c.split(';')[0]; this.raw = c; }
    return [r.status, await r.json()];
  }
}
const a = new Person(), b = new Person(), nobody = new Person(), piece = { piece: { title: 'Çiçek 🌷' }, actor: [{ type: 'rose' }] };
const is = async (what, promise, status, more) => { const [s, body] = await promise; assert.equal(s, status, `${what}: ${JSON.stringify(body)}`); more?.(body); console.log('ok', what); return body; };

const made = await is('sign up', a.go('POST', '/api/signup', { name: `A_${tag}`, proof: P('a') }), 200, x => assert.match(x.code, /^[a-z2-9]{20}$/));
assert.match(a.raw, /HttpOnly/); assert.match(a.raw, /SameSite=Lax/);
await is('name is taken, in any case', b.go('POST', '/api/signup', { name: `a_${tag}`, proof: P('b') }), 409);
await is('bad name', b.go('POST', '/api/signup', { name: "a'; --", proof: P('b') }), 400);
await is('password in clear is refused', b.go('POST', '/api/signup', { name: `c_${tag}`, proof: 'hunter22' }), 400);
await is('second account', b.go('POST', '/api/signup', { name: `b_${tag}`, proof: P('b') }), 200);
await is('who', a.go('GET', '/api/me'), 200, x => assert.equal(x.name, `a_${tag}`));
await is('nobody', nobody.go('GET', '/api/me'), 200, x => assert.equal(x.name, null));
await is('saving needs a login', nobody.go('POST', '/api/pieces', { piece }), 401);
await is('other site', a.go('POST', '/api/pieces', { piece }, { origin: 'https://evil.example' }), 403);
const { id } = await is('save', a.go('POST', '/api/pieces', { piece, cover: 'data:image/jpeg;base64,AAAA' }), 200);
await is('not a piece', a.go('POST', '/api/pieces', { piece: [] }), 400);
await is('too large', a.go('POST', '/api/pieces', { piece: { actor: ['x'.repeat(70000)] } }), 413);
await is('cover that is no picture is dropped', a.go('PUT', `/api/pieces/${id}`, { piece, cover: 'javascript:alert(1)' }), 200);
await is('list', a.go('GET', '/api/pieces'), 200, x => { assert.equal(x.pieces.length, 1); assert.equal(x.pieces[0].cover, ''); assert.equal(x.pieces[0].title, 'Çiçek 🌷'); });
await is('others cannot read', b.go('GET', `/api/pieces/${id}`), 404);
await is('others cannot change', b.go('PUT', `/api/pieces/${id}`, { piece }), 404);
await is('others cannot share', b.go('POST', `/api/pieces/${id}/share`, { on: true }), 404);
await is('others cannot delete', b.go('DELETE', `/api/pieces/${id}`), 200);
await is('still there', a.go('GET', `/api/pieces/${id}`), 200, x => assert.deepEqual(x.piece, piece));
await is('private at first', nobody.go('GET', `/api/p/${id}`), 404);
await is('share', a.go('POST', `/api/pieces/${id}/share`, { on: true }), 200);
await is('everyone reads it', nobody.go('GET', `/api/p/${id}`), 200, x => assert.deepEqual(x, { piece }));
const mcp = async () => (await (await fetch(B + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'open_piece', arguments: { link: `https://asciiflora.com/p/${id}` } } }) })).json()).result;
assert.ok((await mcp()).content[0].text.includes('Çiçek')); console.log('ok MCP opens a short link');
for (const what of ['form', 'mp4']) await is(`written down: ${what}`, nobody.go('POST', '/api/did', { what, lang: 'tr' }), 200);
await is('only what has a name', nobody.go('POST', '/api/did', { what: 'mcp' }), 400);
await is('not from another site', nobody.go('POST', '/api/did', { what: 'form' }, { origin: 'https://evil.example' }), 403);
await is('take back', a.go('POST', `/api/pieces/${id}/share`, { on: false }), 200);
await is('link is dead', nobody.go('GET', `/api/p/${id}`), 404);
assert.ok((await mcp()).isError); console.log('ok MCP too');
const a2 = new Person();
await is('wrong password', a2.go('POST', '/api/login', { name: `a_${tag}`, proof: P('c') }), 403);
await is('log in', a2.go('POST', '/api/login', { name: `a_${tag}`, proof: P('a') }), 200);
await is('password: wrong old one', a.go('POST', '/api/password', { old: P('c'), proof: P('d') }), 403);
await is('password', a.go('POST', '/api/password', { old: P('a'), proof: P('d') }), 200);
await is('other device is out', a2.go('GET', '/api/pieces'), 401);
await is('this one is not', a.go('GET', '/api/pieces'), 200);
await is('wrong recovery code', a2.go('POST', '/api/recover', { name: `a_${tag}`, code: 'x', proof: P('e') }), 403);
const again = await is('recover', a2.go('POST', '/api/recover', { name: `a_${tag}`, code: made.code.toUpperCase().match(/.{5}/g).join('-'), proof: P('e') }), 200);
assert.notEqual(again.code, made.code);
await is('a code works once', b.go('POST', '/api/recover', { name: `a_${tag}`, code: made.code, proof: P('f') }), 403);
await is('deleting needs the password', a2.go('POST', '/api/leave', { proof: P('a') }), 403);
await is('delete the account', a2.go('POST', '/api/leave', { proof: P('e') }), 200);
await is('gone', nobody.go('POST', '/api/login', { name: `a_${tag}`, proof: P('e') }), 403);
await is('log out', b.go('POST', '/api/logout', {}), 200);
await is('out', b.go('GET', '/api/pieces'), 401);
let last; for (let i = 0; i < 12; i++) [last] = await nobody.go('POST', '/api/login', { name: `b_${tag}`, proof: P('0') });
assert.equal(last, 429); console.log('ok guessing is slowed down');

// previews of short links
const c = new Person(); await is('third account', c.go('POST', '/api/signup', { name: `c_${tag}`, proof: P('c') }), 200);
const jpeg = 'data:image/jpeg;base64,/9j/4AAQ', page = async id => { const r = await fetch(`${B}/p/${id}`); return [r.status, await r.text()]; };
const open_ = await c.go('POST', '/api/pieces', { piece: { ...piece, piece: { title: 'A "rose" <b>' } }, cover: jpeg }), wrapped = await c.go('POST', '/api/pieces', { piece: { ...piece, gift: { to: 'Elif "<script>', note: 'secret', lang: 'tr' } }, cover: jpeg });
const asks = p => `<script>var recipe = fetch('/api/p/${p.id}')</script>\n<link rel="stylesheet"`;
let [, before] = await page(open_[1].id); assert.ok(!before.includes('rose') && !before.includes('/api/p/')); console.log('ok nothing shows before it is shared');
for (const [, p] of [open_, wrapped]) await c.go('POST', `/api/pieces/${p.id}/share`, { on: true });
const [s1, h1] = await page(open_[1].id); assert.equal(s1, 200); assert.match(h1, /og:title" content="A &quot;rose&quot; /); assert.match(h1, new RegExp(`/api/p/${open_[1].id}/cover.jpg`)); assert.ok(h1.includes('<title>A "rose" &lt;b&gt; · asciiflora</title>')); console.log('ok preview has title and picture');
const [, h2] = await page(wrapped[1].id); assert.match(h2, /Elif &quot;/); assert.match(h2, /sana bir şey var/); assert.match(h2, /envelope\.jpg/); assert.ok(!h2.includes('secret') && !h2.includes('cover.jpg') && h2.includes('<title>Elif "&lt;script&gt;, sana') && h2.includes('content="Elif &quot;<script>, sana')); console.log('ok preview of a gift shows the envelope and no note');
assert.equal((await fetch(`${B}/api/p/${open_[1].id}/cover.jpg`)).headers.get('content-type'), 'image/jpeg'); assert.equal((await fetch(`${B}/api/p/${wrapped[1].id}/cover.jpg`)).status, 404); console.log('ok cover, and none for a gift');
const plain = await c.go('POST', '/api/pieces', { piece: { ...piece, piece: { title: 'iyi ki varsın' }, gift: { to: '', note: '', from: '', lang: 'tr' } }, cover: jpeg }); await c.go('POST', `/api/pieces/${plain[1].id}/share`, { on: true });
const [, h3] = await page(plain[1].id); assert.match(h3, /<html lang="tr">/); assert.match(h3, /og:title" content="iyi ki varsın"/); assert.match(h3, /Aç da büyüsün\./); assert.match(h1, /<html lang="en">/); console.log('ok a Turkish flower without an envelope has a Turkish preview');
assert.ok(h1.includes(asks(open_[1])) && h2.includes(asks(wrapped[1])) && h3.includes(asks(plain[1]))); console.log('ok the browser asks for the piece at once');
await c.go('POST', '/api/leave', { proof: P('c') });
