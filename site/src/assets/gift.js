// A piece as a gift: { to, note, from, lang } travels with it under "gift". It belongs to the page, the engine never sees it (bridge.clean).
// The link opens on an envelope set in the name of the person. A tap opens it, the letters scatter, the flower grows, and at the end the note appears.
const cut = (v, n) => typeof v === 'string' ? v.replace(/[^\P{C}\n]/gu, '').trim().slice(0, n) : '';
export const MOST = { to: 40, note: 400, from: 40 };
/** -> a gift that is safe to show, or null */
export function gift(piece) {
  const g = piece?.gift, r = g && typeof g === 'object' ? { to: cut(g.to, MOST.to).replace(/\s+/g, ' '), note: cut(g.note, MOST.note), from: cut(g.from, MOST.from).replace(/\s+/g, ' '), lang: g.lang === 'tr' ? 'tr' : 'en' } : null;
  return r && (r.to || r.note || r.from) ? r : null;
}
/** Which page a link leads to. All three are the same page, but a messenger previews a gift as an envelope, in its language. */
export const doorOf = piece => { const g = gift(piece); return g ? g.lang === 'tr' ? 'hediye' : 'gift' : 'v'; };
export const SAYS = {
  en: { waits: 'Something for you', open: 'Tap to open', grows: 'It is still growing', soon: n => `It is still growing, about ${n} s`, read: 'Read the note', again: 'Watch again', name: n => n ? `Something for ${n}` : 'Something for you' },
  tr: { waits: 'Sana bir şey var', open: 'Açmak için dokun', grows: 'Hâlâ büyüyor', soon: n => `Hâlâ büyüyor, ${n} saniye kadar`, read: 'Notu oku', again: 'Yeniden izle', name: n => n ? `${n}, sana bir şey var` : 'Sana bir şey var' },
};

const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t), H = .64, TIP = .40;                    // the envelope is 1 wide and H tall, its flap comes down to TIP
const CELL = [6.4, 9.5];
/** The envelope on a canvas. f: flap 0..1, g: letter 0..1, d: letters scatter 0..1 */
export function draw(canvas, { words, note, paper, seal, text }, f, g, d) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, T = canvas.clientHeight, c = canvas.getContext('2d');
  if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(T * dpr); }
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, T); c.textBaseline = 'top';
  const size = Math.min(W * .84, T / 1.45), x0 = (W - size) / 2, y0 = T - size * H - 24, tip = TIP + (-TIP * 1.05 - TIP) * f, up = .05 - .5 * g, a = [...words], b = [...note], near = CELL[1] / size * .55;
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
/** Lays the envelope over the page. -> { say, opened, leave }: opened resolves after the tap, leave() scatters it */
export function envelope(g, { paper, seal, text }) {
  const says = SAYS[g.lang], el = (tag, cls, t) => { const e = document.createElement(tag); e.className = cls; if (t) e.textContent = t; return e; };
  const box = el('button', 'gift'), canvas = el('canvas', ''), hint = el('span', 'hint', says.open), ink = { words: (g.to || says.waits).toLocaleLowerCase(g.lang).replace(/\s+/g, '·') + '·', note: muddle(g.note || says.waits), paper, seal, text };
  canvas.setAttribute('aria-hidden', 'true'); hint.setAttribute('role', 'status');
  box.lang = g.lang; box.append(el('span', 'to', g.to || says.waits), canvas, hint);
  if (g.to) box.querySelector('.to').after(el('span', 'sub', says.waits));
  document.body.append(box); document.body.classList.add('wrapped');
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

/** The note, as a card over the piece. */
export function letter(g, again) {
  const box = document.createElement('dialog'), p = document.createElement('p'), by = document.createElement('p'), acts = document.createElement('div');
  box.className = 'letter'; box.lang = g.lang; p.className = 'words'; p.textContent = g.note; by.className = 'by'; by.textContent = g.from; acts.className = 'line';
  const b = document.createElement('button'); b.className = 'b main'; b.textContent = SAYS[g.lang].again; b.onclick = () => { box.close(); again(); };
  acts.append(b);
  if (g.to) { const to = document.createElement('p'); to.className = 'dear'; to.textContent = `${g.to},`; box.append(to); }
  if (g.note) box.append(p);
  if (g.from) box.append(by);
  box.append(acts); box.onclick = e => { if (e.target === box) box.close(); };
  document.body.append(box);
  return box;
}
