// A piece as a gift: { to, note, from, lang } travels with it under "gift". It belongs to the page, the engine never sees it (bridge.clean). wrap: an envelope although nothing is written on it.
// The link opens on an envelope set in the name of the person. A tap opens it, the letters scatter, the flower grows and stays, and the note comes up from below.
const cut = (v, n) => typeof v === 'string' ? v.replace(/[^\P{C}\n]/gu, '').trim().slice(0, n) : '';
export const MOST = { to: 40, note: 400, from: 40 };
/** -> a gift that is safe to show, or null when there is no envelope */
export function gift(piece) {
  const g = piece?.gift, r = g && typeof g === 'object' ? { to: cut(g.to, MOST.to).replace(/\s+/g, ' '), note: cut(g.note, MOST.note), from: cut(g.from, MOST.from).replace(/\s+/g, ' '), lang: g.lang === 'tr' ? 'tr' : 'en' } : null;
  return r && (r.to || r.note || r.from || g.wrap === true) ? r : null;
}
/** Which page a link leads to. All four are the same page, but a messenger previews a gift as an envelope and everything else as a flower, each in its language. lang: of a piece that says nothing about it. */
export const doorOf = (piece, lang) => { const tr = (piece?.gift?.lang || lang) === 'tr'; return gift(piece) ? tr ? 'hediye' : 'gift' : tr ? 'cicek' : 'v'; };
export const SAYS = {
  en: { waits: 'Something for you', open: 'Tap to open', grows: 'It is still growing', soon: n => `It is still growing, about ${n} s`, name: n => n ? `Something for ${n}` : 'Something for you',
    note: 'The note', read: 'Read the note', hide: 'Put the note away', answer: 'Answer with a flower', again: 'Watch again', keep: 'Save as video',
    sees: n => `This is how ${n || 'they'} will see it`, share: 'Send the link', copy: 'Copy the link', copied: 'Copied. Now paste it into a message.', byHand: 'Copy the address of this page and paste it into a message.',
    code: 'QR code', print: 'To print on a card or put next to real flowers.', film: 'An MP4 for a story, a post or a message. Only the flower, without envelope and note.', shut: 'Close',
    someone: 'Send it to someone', words: 'Change the words', editor: 'Open the editor', send: 'Send it', change: 'Change', back: 'Back', look: 'See it as they will', bare: 'Without an envelope', video: 'Download video',
    speaks: { en: ['The envelope speaks English.', 'Turkish instead'], tr: ['The envelope speaks Turkish.', 'English instead'] },
    ask: { to: ['Who is it for?', 'Nora'], note: ['A note inside', 'open before your coffee gets cold'], from: ['Signed', 'me'] } },
  tr: { waits: 'Sana bir şey var', open: 'Açmak için dokun', grows: 'Hâlâ büyüyor', soon: n => `Hâlâ büyüyor, ${n} saniye kadar`, name: n => n ? `${n}, sana bir şey var` : 'Sana bir şey var',
    note: 'Not', read: 'Notu oku', hide: 'Notu kapat', answer: 'Çiçekle cevap ver', again: 'Yeniden izle', keep: 'Videoyu kaydet',
    sees: n => `${n || 'Karşındaki'} bunu böyle görecek`, share: 'Linki gönder', copy: 'Linki kopyala', copied: 'Kopyalandı. Şimdi bir mesaja yapıştır.', byHand: 'Bu sayfanın adresini kopyala, bir mesaja yapıştır.',
    code: 'QR kod', print: 'Karta basmak ya da gerçek çiçeğin yanına koymak için.', film: 'Hikâye, gönderi ya da mesaj için bir MP4. Sadece çiçek, zarf ve not yok.', shut: 'Kapat',
    someone: 'Birine gönder', words: 'Cümleyi değiştir', editor: 'Editörü aç', send: 'Gönder', change: 'Değiştir', back: 'Geri', look: 'Onun göreceği gibi bak', bare: 'Zarfsız gönder', video: 'Videoyu indir',
    speaks: { en: ['Zarfın dili İngilizce.', 'Türkçe olsun'], tr: ['Zarfın dili Türkçe.', 'İngilizce olsun'] },
    ask: { to: ['Kime?', 'Elif'], note: ['İçindeki not', 'kahven soğumadan aç'], from: ['İmza', 'ben'] } },
};
const NOBODY = /^(me|myself|i|us|someone|a friend|anonymous|guess who|you know who|x+|xo(xo)*|ben|benden|bendeniz|biz|bizden|kendim|biri|birisi|bir dost|anonim|isimsiz|bil bakalım|sen bilirsin)$/u;
/** A signature as the name on the answer: "love, Mia ♥" is Mia. Nobody is called "me", so that gives ''. */
export const called = from => {
  const n = from.replace(/^((with )?love|from|yours|sevgiler|sevgilerle|sevgiyle|sevgimle)\s*[,:]\s*/i, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, '').trim(), bare = n.replace(/\.+$/, '');
  return NOBODY.test(bare.toLowerCase()) || NOBODY.test(bare.toLocaleLowerCase('tr')) ? '' : n;
};

const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null;
/** The colours of an envelope are those of the flower in it. looks: data.js */
export function inks(piece, looks) {
  const look = looks[piece.look?.name] || looks.nocturne, m = piece.look?.materials || {}, ground = hex(piece.look?.ground) || look.ground;
  const light = [1, 3, 5].reduce((n, i) => n + parseInt(ground.slice(i, i + 2), 16), 0) > 380, stops = k => m[k] || look.materials[k] || m.default || look.materials.default, tint = k => hex(stops(k).at(light ? 0 : -1));
  return { ground, text: light ? '#1f1f21' : '#e9e6de', paper: tint('petal') || 'currentColor', seal: tint('petal_alt') || '#8a2f24' };
}

const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t), H = .64, TIP = .40;                    // the envelope is 1 wide and H tall, its flap comes down to TIP
const CELL = [6.4, 9.5];
/** The envelope on a canvas. f: flap 0..1, g: letter 0..1, d: letters scatter 0..1. flat: it stays closed and fills the canvas, without room for the letter above it */
export function draw(canvas, { words, note, paper, seal, text, flat }, f, g, d) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, T = canvas.clientHeight, c = canvas.getContext('2d');
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(T * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(T * dpr); }
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, T); c.textBaseline = 'top';
  const size = flat ? Math.min(W, (T - 16) / H) : Math.min(W * .84, T / 1.45), x0 = (W - size) / 2, y0 = flat ? 4 : T - size * H - 24, tip = TIP + (-TIP * 1.05 - TIP) * f, up = .05 - .5 * g, a = [...words], b = [...note], near = CELL[1] / size * .55;
  for (let row = Math.floor((y0 - size * .52) / CELL[1]); row * CELL[1] < T; row++) for (let col = 0; col * CELL[0] < W; col++) {
    const x = (col * CELL[0] - x0) / size, y = (row * CELL[1] - y0) / size;
    if (x < 0 || x > 1 || y > H) continue;
    const m = Math.min(x, 1 - x), noise = Math.abs(Math.sin(col * 127.1 + row * 311.7) * 43758.5453) % 1;                       // m: from the nearer side
    const front = y >= 0 && y > m * TIP * 2, foot = H - y < m * (H - TIP * .86) * 2;                                             // the pocket, and its lower fold
    const flap = f < .5 ? y >= 0 && y < m * tip * 2 : y < 0 && y > m * tip * 2, letter = x > .07 && x < .93 && y > up && (y < 0 || !front);
    let tone = 0, color = paper, bold = false, chars = a;
    if (flap && !(letter && f >= .5)) { const rim = Math.abs(m * tip * 2 - y) < near * 1.5; tone = rim ? 1 : f < .5 ? .74 : .36; bold = rim; }
    else if (letter && f > .3) { chars = b; color = text; const line = Math.round((y - up) / (CELL[1] / size)); tone = line % 3 === 1 && x > .14 && x < .86 - (line % 4) * .06 ? .85 : .12; }
    else if (y >= 0 && !front) tone = .16;
    else if (front) { const fold = Math.abs(y - m * TIP * 2) < near || Math.abs((H - y) - m * (H - TIP * .86) * 2) < near; tone = fold ? .95 : foot ? .5 : .36; bold = fold; }
    if (!tone) continue;
    if (y >= 0 && (m < .012 || y < .015 || H - y < .022)) { tone = Math.max(tone, .8); }
    if (f < .5 && Math.hypot(x - .5, y - TIP) < .052) { color = seal; tone = 1; bold = true; }                                   // the seal
    const gone = ease((d * 1.6 - noise * .6));
    if (gone >= 1) continue;
    c.globalAlpha = tone * (1 - gone); c.fillStyle = color; c.font = `${bold ? 700 : 400} 9.6px Mono, monospace`;
    c.fillText(chars[(col + row * 5) % chars.length], col * CELL[0] + (noise - .5) * 90 * gone, row * CELL[1] - (30 + 150 * noise) * gone * gone);
  }
}

/** The letter in the envelope shows that something is written there, not what: the letters of the note, in another order. */
const muddle = s => { const a = [...s.replace(/\s+/g, '')], n = a.length; return a.map((_, i) => a[(i * 7 + (i * i) % 5) % n]).join('').replace(/(.{4})/gu, '$1 ') + ' '; };
const el = (tag, cls, t) => { const e = document.createElement(tag); e.className = cls; if (t) e.textContent = t; return e; };
/** A name as the thread an envelope is woven from. */
export const thread = (name, lang) => name.toLocaleLowerCase(lang).replace(/\s+/g, '·') + '·';
/** What was last written on an envelope in this tab. The next one begins with it: whoever goes back to change a word finds the name and the note again. noted(g) keeps it, noted() asks for it. */
export const noted = g => { try { return g ? sessionStorage.setItem('gift', JSON.stringify(g)) : JSON.parse(sessionStorage.getItem('gift')); } catch { return null; } };
/** Lays the envelope over the place of the flower. -> { say, opened, leave }: opened resolves after the tap, leave() scatters it */
export function envelope(g, place, { paper, seal, text }) {
  const says = SAYS[g.lang];
  const box = el('button', 'gift'), canvas = el('canvas', ''), hint = el('span', 'hint', says.open), ink = { words: thread(g.to || says.waits, g.lang), note: muddle(g.note || says.waits), paper, seal, text };
  canvas.setAttribute('aria-hidden', 'true'); hint.setAttribute('role', 'status');
  box.lang = g.lang; box.append(el('span', 'to', g.to || says.waits), canvas, hint);
  if (g.to) box.querySelector('.to').after(el('span', 'sub', says.waits));
  place.append(box); document.body.classList.add('wrapped');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let f = 0, p = 0, d = 0;
  const paint = () => draw(canvas, ink, f, p, d);
  const run = (ms, step) => new Promise(done => {
    if (calm) { step(1); paint(); return done(); }
    const t0 = performance.now(), end = setTimeout(() => { step(1); done(); }, ms + 400);                                        // a tab in the background draws no frames
    const tick = now => { const t = Math.min(1, (now - t0) / ms); step(Math.max(0, t)); paint(); if (t < 1) requestAnimationFrame(tick); else { clearTimeout(end); done(); } };
    requestAnimationFrame(tick);
  });
  addEventListener('resize', paint); document.fonts.ready.then(paint); paint();
  const opened = new Promise(done => box.addEventListener('click', async () => {
    box.disabled = true; hint.textContent = '';
    await run(1900, t => { f = ease(t / .5); p = ease((t - .4) / .6); });
    done();
  }, { once: true }));
  const remove = () => { removeEventListener('resize', paint); box.remove(); document.body.classList.remove('wrapped'); };
  return { opened, remove, say: s => { if (box.disabled) hint.textContent = s; }, async leave() { box.classList.add('leaving'); await run(1300, t => { d = t; }); remove(); } };
}

/** What comes up from below when the flower is open: the note, the answer, and small ways on ([[words, action], ...]). It can be pulled down again or tapped away.
    moved() is called whenever it starts to move, so that the flower can make room. -> { box, rise, sink, turn }: turn() puts the note away or brings it back */
export function letter(g, place, { lang, answer, more, moved }) {
  const says = SAYS[lang], box = el('section', 'letter'), ways = el('p', 'links');
  let page = null, from = null, by = 0;
  const fold = away => { by = 0; box.classList.toggle('shut', away); moved(); if (!away) page.focus({ preventScroll: true }); };
  if (g?.note || g?.from) {
    const part = el('div', 'fold'), inner = el('div', ''), grip = el('button', 'grip');
    page = el('article', g.note.length + 30 * g.note.split('\n').length > 120 ? 'page long' : 'page');
    page.tabIndex = -1; page.setAttribute('aria-label', says.note); grip.setAttribute('aria-label', says.hide);
    if (g.to) page.append(el('p', 'dear', `${g.to},`));
    if (g.note) page.append(el('p', 'said', g.note));
    if (g.from) page.append(el('p', 'by', g.from));
    const rest = () => page.classList.toggle('on', page.scrollHeight - page.scrollTop - page.clientHeight > 6);                      // more to read below
    page.onscroll = rest; new ResizeObserver(rest).observe(page);
    grip.onpointerdown = e => { from = e.clientY; by = 0; grip.setPointerCapture(e.pointerId); box.classList.add('held'); };
    grip.onpointermove = e => { if (from === null) return; by = Math.max(0, e.clientY - from); box.style.transform = `translateY(${by}px)`; moved(); };
    grip.onpointerup = grip.onpointercancel = () => { from = null; box.classList.remove('held'); box.style.transform = ''; by > 40 ? fold(true) : moved(); };
    grip.onclick = () => { if (by < 6) fold(true); };
    inner.append(grip, page); part.append(inner); box.append(part);
    const read = el('button', 'read', says.read); read.onclick = () => fold(false); ways.append(read);
  }
  if (answer) { const a = el('a', 'b main', says.answer); a.href = answer; box.append(a); }
  for (const [words, action] of more) { const b = el('button', '', words); b.onclick = () => action(b); ways.append(b); }
  box.lang = lang; box.append(ways); place.append(box);
  return {
    box,
    rise() { box.classList.remove('shut'); box.classList.add('up'); moved(); if (page && (!document.activeElement || document.activeElement === document.body)) page.focus({ preventScroll: true }); },
    sink() { box.classList.remove('up'); moved(); },
    turn() { if (page) fold(!box.classList.contains('shut')); },
  };
}
