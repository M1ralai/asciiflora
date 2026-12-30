// The command line's way to the graphics card: asciiflora/card.py opens this file in a browser that nobody sees. One thread; it asks for the next moment, draws it, sends it back.
import { addFont, setRole } from './font.js';
import { Piece, plug } from './piece.js';
import { close, open } from './card.js';
import { paint, ready, video } from './raster.js';

const say = why => fetch('broken', { method: 'POST', body: String(why?.message || why) });
try {
  if (!ready()) throw new Error('no graphics card that the browser can use');
  const { piece: raw, faces, roles, plugins, sources } = await (await fetch('job')).json(), files = new Map();
  await Promise.all([...new Set(Object.values(faces).map(([file]) => file))].map(async f => files.set(f, await (await fetch(f)).arrayBuffer())));
  for (const [name, [file, index]] of Object.entries(faces)) addFont(name, files.get(file), index); for (const [role, name] of Object.entries(roles)) setRole(role, name);
  for (const name of plugins) await plug(`./${name}`);
  const piece = new Piece(raw, sources);
  for (let job; job = await (await fetch('next')).json();) { const [k, t] = job, data = video(paint(piece, t)); if (open()?.lost !== false) throw new Error('the graphics card was taken away'); await fetch(`${k}`, { method: 'POST', body: data }); }
} catch (e) { close('film'); say(e); }
