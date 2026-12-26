// A shared piece: read it from the link, let the engine draw it again, play it.
import D from './data.js';
import { Engine, Player, info, save, filename } from './engine.js';
import { unpack } from './share.js';

const $ = id => document.getElementById(id);
const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null;
let S, film = null, making = null;

const fail = why => { $('boot').hidden = true; $('note').textContent = why; $('note').hidden = false; $('state').textContent = ''; $('play').hidden = $('get').hidden = true; };
const fit = () => {
  if (!S) return;
  const { w, h } = info(S), b = $('stage').getBoundingClientRect(), k = Math.min(b.width / w, b.height / h);
  Object.assign($('sheet').style, { width: `${w * k}px`, height: `${h * k}px` });
};
addEventListener('resize', fit);
addEventListener('hashchange', () => location.reload());

try {
  if (location.hash.length < 2) { location.replace('../editor/'); throw new Error('No piece in this link.'); }
  S = await unpack(location.hash);
  const look = D.looks[S.look?.name] || D.looks.nocturne, ground = hex(S.look?.ground) || look.ground;
  const light = [1, 3, 5].reduce((n, i) => n + parseInt(ground.slice(i, i + 2), 16), 0) > 380;
  document.body.style.setProperty('--ground', ground);
  document.body.style.setProperty('--text', light ? '#1f1f21' : '#e9e6de');
  $('title').textContent = String(S.piece?.title || 'Untitled').slice(0, 60);
  document.title = `${$('title').textContent} · glyphgarden`;
  $('remix').href = '../editor/' + location.hash;
  fit();

  const engine = new Engine({
    step: s => { if (s) $('step').textContent = s; else begin(); },
    broken: why => fail(`This piece could not be drawn: ${why}. Reload the page to try again.`),
  });
  const player = new Player(engine, $('canvas'), {
    time() {
      if (player.failed) { player.pause(); return fail(player.failed.message); }
      if (player.frames.size) $('boot').hidden = true;
      $('state').textContent = player.share < 1 ? `setting type, ${Math.round(player.share * 100)}%` : '';
      if (player.share === 1 && !making && !film && !matchMedia('(pointer: coarse)').matches) make().catch(() => {});   // then once more in full size
    },
  });
  const begin = () => {
    player.load(S);
    $('step').textContent = 'setting type'; $('play').hidden = $('get').hidden = false;
    player.t = 0; player.play();
  };

  const make = () => making ||= engine.video(S, info(S), { progress: p => { $('get').textContent = p < 1 ? `Preparing video, ${Math.round(p * 100)}%` : 'Download video'; } }).then(blob => {
    film = blob;
    const v = document.createElement('video');
    Object.assign(v, { src: URL.createObjectURL(blob), loop: true, muted: true, playsInline: true });
    v.addEventListener('playing', () => { player.pause(); $('sheet').append(v); $('state').textContent = ''; }, { once: true });
    if (player.playing) { v.currentTime = player.t; v.play().catch(() => {}); }
    return blob;
  }).catch(e => { making = null; $('get').textContent = 'Download video'; throw e; });

  $('get').onclick = async () => {
    try { $('get').disabled = true; save(film || await make(), filename(S) + '.mp4'); } catch (e) { $('note').textContent = e.message; $('note').hidden = false; } finally { $('get').disabled = false; $('get').textContent = 'Download video'; }
  };
  $('play').onclick = () => {
    const v = document.querySelector('video'), on = v ? !v.paused : player.playing;
    v ? (on ? v.pause() : v.play()) : on ? player.pause() : player.play();
    $('play').textContent = on ? 'Play' : 'Pause';
  };
} catch (e) { fail(e.message); }
