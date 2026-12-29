// The other half of bench.py: draws every case with the compiled engine and compares the points in space.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [, , folder, out, fonts, width] = process.argv, at = f => join(resolve(out), f);
const F = await import(at('font.js')), P = await import(at('piece.js'));
for (const f of F.fontFiles) { const b = readFileSync(join(fonts, f + '.ttf')); F.addFont(f, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
let sources = {}; try { sources = { engine: readFileSync(at('engine.txt'), 'utf8') }; } catch { /* only for scroll.text = "engine" */ }
const answer = [];
for (const key of JSON.parse(readFileSync(join(folder, 'key.json')))) {
  const notes = [], times = [];
  try {
    await P.prepare(JSON.parse(key.state));
    const p = P.load(key.state, +width, sources);
    key.frames.forEach((f, k) => {
      const stats = {}, a = performance.now(), px = p.frame(f.t, stats); times.push(performance.now() - a);
      if (key.error) return;
      if (p.W !== f.w || p.H !== f.h) { notes.push(`size ${p.W}x${p.H}, not ${f.w}x${f.h}`); return; }
      const rgb = new Uint8Array(f.w * f.h * 3); for (let i = 0, j = 0; i < px.length; i += 4) { rgb[j++] = px[i]; rgb[j++] = px[i + 1]; rgb[j++] = px[i + 2]; }
      writeFileSync(join(folder, `${key.i}_${k}.js.rgb`), rgb);
      const parts = stats.scene.parts, n = parts.reduce((s, q) => s + q.tone.length, 0);
      if (n !== f.n) { if (Math.abs(n - f.n) > 2 + f.n / (/"type": "cards?"/.test(key.state) ? 50 : 500)) notes.push(`t ${f.t}: ${n} points, not ${f.n}`); return; }
      if (n > 1000 && !(n & n - 1) || /"type": "cards?"/.test(key.state)) return;                                    // on its way to another thing: there the pairs are drawn by lot, only the picture counts. The print of a card has its own drawing board, so it differs at the edges
      let i = 0, from = 0, far = 0, bent = 0, tone = 0, mat = 0;
      f.at.forEach((id, s) => {
        while (id >= from + parts[i].tone.length) from += parts[i++].tone.length;
        const q = parts[i], j = id - from; for (let c = 0; c < 3; c++) { far = Math.max(far, Math.abs(q.pos[3 * j + c] - f.pos[3 * s + c])); bent += Math.abs(q.nrm[3 * j + c] - f.nrm[3 * s + c]) > .02; }
        tone = Math.max(tone, Math.abs(q.tone[j] - f.tone[s])); mat += p.names[typeof q.mat === 'number' ? q.mat : q.mat[j]] !== f.mat[s];
      });
      if (!(far < 2e-3)) notes.push(`t ${f.t}: points ${far.toFixed(3)} apart`); if (bent > 6) notes.push(`t ${f.t}: ${bent} normals differ`); if (!(tone < .01)) notes.push(`t ${f.t}: tone ${tone.toFixed(3)} apart`); if (mat) notes.push(`t ${f.t}: ${mat} materials differ`);
    });
    if (!key.error) {
      const mine = p.handles(key.frames.at(-1).t), same = (a, b) => typeof b === 'number' ? Math.abs(a - b) < 2e-3 * Math.max(1, Math.abs(b)) : typeof b !== 'object' || b === null ? a === b : a && Object.keys(b).length === Object.keys(a).length && Object.keys(b).every(k => same(a[k], b[k]));
      if (!same(mine, key.handles)) notes.push('handles differ');
      if (P.toml(JSON.parse(key.state)) !== key.toml) notes.push('toml differs');
    }
    answer.push({ notes, ms: Math.round(times.reduce((a, b) => a + b) / times.length) });
  } catch (e) { answer.push({ error: `${e.message} ${key.error ? '' : e.stack.split('\n').slice(1, 4).map(s => s.trim().replace(/file:.*\//, '')).join(' < ')}`, ms: 0 }); }
}
writeFileSync(join(folder, 'answer.json'), JSON.stringify(answer));
