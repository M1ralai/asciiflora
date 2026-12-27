// QR codes (ISO 18004), byte mode, all 40 sizes. A code that is printed on a card gets damaged, so it takes the stronger correction M where that keeps it small.
const PER = { L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28] };          // check bytes in a block
const BLOCKS = { L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49] };
const marks = v => { if (v === 1) return []; const n = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6]; for (let p = v * 4 + 10; r.length < n; p -= step) r.splice(1, 0, p); return r; };
const room = v => { let n = (16 * v + 128) * v + 64; if (v > 1) { const m = Math.floor(v / 7) + 2; n -= (25 * m - 10) * m - 55; if (v > 6) n -= 36; } return n >> 3; };       // bytes in a code of this size
const holds = (v, e) => room(v) - PER[e][v - 1] * BLOCKS[e][v - 1];
const times = (a, b) => { let z = 0; for (let i = 7; i >= 0; i--) z = (z << 1) ^ ((z >>> 7) * 0x11d) ^ (((b >>> i) & 1) * a); return z; };
function divisor(n) { const r = Array(n).fill(0); r[n - 1] = 1; let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = times(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = times(root, 2); } return r; }
function rest(data, d) { const r = Array(d.length).fill(0); for (const b of data) { const f = b ^ r.shift(); r.push(0); d.forEach((c, i) => { r[i] ^= times(c, f); }); } return r; }

/** -> { n, at(x, y), level } or null when the text is too long */
export function qr(text) {
  const bytes = new TextEncoder().encode(text), need = v => Math.ceil((4 + (v < 10 ? 8 : 16) + bytes.length * 8) / 8), size = e => { for (let v = 1; v <= 40; v++) if (need(v) <= holds(v, e)) return v; return 0; };
  const m = size('M'), l = size('L'), e = m && m <= 12 ? 'M' : 'L', v = e === 'M' ? m : l;
  if (!v) return null;
  const bits = [], push = (x, k) => { for (let i = k - 1; i >= 0; i--) bits.push((x >>> i) & 1); }, full = holds(v, e) * 8;
  push(4, 4); push(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) push(b, 8);
  push(0, Math.min(4, full - bits.length)); push(0, (8 - bits.length % 8) % 8);
  for (let p = 0xec; bits.length < full; p ^= 0xec ^ 0x11) push(p, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const count = BLOCKS[e][v - 1], per = PER[e][v - 1], raw = room(v), short = count - raw % count, len = Math.floor(raw / count), div = divisor(per), blocks = [];
  for (let i = 0, k = 0; i < count; i++) { const d = data.slice(k, k + len - per + (i < short ? 0 : 1)); k += d.length; const c = rest(d, div); if (i < short) d.push(null); blocks.push([...d, ...c]); }
  const stream = []; for (let i = 0; i < blocks[0].length; i++) for (const b of blocks) if (b[i] !== null) stream.push(b[i]);

  const n = v * 4 + 17, grid = Array.from({ length: n }, () => Array(n).fill(false)), fixed = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (x, y, on) => { grid[y][x] = !!on; fixed[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4); }
  const at = marks(v), last = at.length - 1;
  at.forEach((y, i) => at.forEach((x, j) => { if (!(i === 0 && j === 0 || i === 0 && j === last || i === last && j === 0)) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const format = mask => {
    const d = (e === 'L' ? 1 : 0) << 3 | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = (d << 10 | r) ^ 0x5412, bit = i => (b >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = v << 12 | r; for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, c = Math.floor(i / 3); set(a, c, (b >>> i) & 1); set(c, a, (b >>> i) & 1); } }
  let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let step = 0; step < n; step++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - step : step; if (!fixed[y][x] && k < stream.length * 8) { grid[y][x] = !!((stream[k >>> 3] >>> (7 - (k & 7))) & 1); k++; } } }
  const MASK = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  const flip = f => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && f(x, y) === 0) grid[y][x] = !grid[y][x]; };
  const bad = () => {                                                                // long runs, squares, look-alikes of the corners, too much of one colour
    let p = 0, dark = 0;
    for (const get of [(a, b) => grid[a][b], (a, b) => grid[b][a]]) for (let a = 0; a < n; a++) {
      let run = 1, line = '';
      for (let b = 0; b < n; b++) { line += get(a, b) ? 1 : 0; if (b && get(a, b) === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; }
      for (let b = 0; b + 11 <= n; b++) { const s = line.slice(b, b + 11); if (s === '10111010000' || s === '00001011101') p += 40; }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += grid[y][x]; if (x && y && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y - 1][x - 1]) p += 3; }
    return p + 10 * Math.max(0, Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1);
  };
  let best = 0, least = Infinity;
  for (let i = 0; i < 8; i++) { flip(MASK[i]); format(i); const p = bad(); if (p < least) { least = p; best = i; } flip(MASK[i]); }
  flip(MASK[best]); format(best);
  return { n, version: v, level: e, at: (x, y) => grid[y][x] };
}

/** A card to print: the code, and a line below it. -> canvas, or null when the link is too long for phones to read */
export function qrCard(url, line = '') {
  const code = qr(url);
  if (!code || code.version > 25) return null;
  const quiet = 4, step = Math.max(8, Math.floor(1080 / (code.n + quiet * 2))), W = step * (code.n + quiet * 2), foot = line ? 130 : 0, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = W; c.height = W + foot; g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, W + foot); g.fillStyle = '#1f1f21';
  for (let y = 0; y < code.n; y++) for (let x = 0; x < code.n; x++) if (code.at(x, y)) g.fillRect((x + quiet) * step, (y + quiet) * step, step, step);
  if (line) { g.textAlign = 'center'; g.textBaseline = 'middle'; let size = 74; do g.font = `italic ${size}px Serif, serif`; while (g.measureText(line).width > W * .9 && --size > 20); g.fillText(line, W / 2, W + foot / 2 - 24); }
  c.className = 'qr'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code of the link');
  c.dense = code.version > 12;
  return c;
}

const TELL = {
  en: { title: 'As a QR code', how: 'Print it on a card or put it next to real flowers. A phone camera opens the link.', dense: 'This link is long, so the dots are small. Print the code at least 6 cm wide, or make a short link in the editor for larger dots.', long: 'This link is too long for a code that phones can read. Make a short link in the editor first.', save: 'Save the picture', close: 'Close' },
  tr: { title: 'QR kod olarak', how: 'Bir karta bas ya da gerçek çiçeğin yanına koy. Telefonun kamerası linki açar.', dense: 'Link uzun olduğu için kod ince çıktı. En az 6 cm genişlikte bas, ya da editörde kısa link yapıp daha iri bir kod al.', long: 'Bu link, telefonların okuyabileceği bir kod için çok uzun. Önce editörde kısa link yap.', save: 'Resmi indir', close: 'Kapat' },
};
/** Shows the code in a dialog. */
export function showQR(box, url, { line = '', lang = 'en', file = 'qr' } = {}) {
  const t = TELL[lang], card = qrCard(url, line), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }, acts = el('div', 'line'), done = el('button', 'b', t.close);
  done.onclick = () => box.close();
  if (card) { const save = el('button', 'b main', t.save); save.onclick = () => card.toBlob(b => { const a = el('a'); a.href = URL.createObjectURL(b); a.download = `${file}-qr.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }); acts.append(save); }
  acts.append(done);
  box.lang = lang; box.replaceChildren(el('h2', '', t.title), ...(card ? [card] : []), el('p', 'hint', !card ? t.long : card.dense ? t.dense : t.how), acts);
  if (!box.open) box.showModal();
}
