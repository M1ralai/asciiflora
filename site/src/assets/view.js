// A shared piece: read it from the link, let the engine draw it again, play it.
import D from './data.js';
import { DRAFT, Engine, Player, info, save, show, filename } from './engine.js';
import { pack, unpack } from './share.js';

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
  const brief = /^\/p\/([^/]+)/.exec(location.pathname);
  if (!brief && location.hash.length < 2) { location.replace('../editor/'); throw new Error('No piece in this link.'); }
  if (brief) {
    const r = await fetch(`/api/p/${brief[1]}`), answer = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(answer.error || 'This link cannot be opened just now. Try again in a moment.');
    S = answer.piece;
  } else S = await unpack(location.hash);
  const look = D.looks[S.look?.name] || D.looks.nocturne, ground = hex(S.look?.ground) || look.ground;
  const light = [1, 3, 5].reduce((n, i) => n + parseInt(ground.slice(i, i + 2), 16), 0) > 380;
  document.body.style.setProperty('--ground', ground);
  document.body.style.setProperty('--text', light ? '#1f1f21' : '#e9e6de');
  $('title').textContent = String(S.piece?.title || 'Untitled').slice(0, 60);
  document.title = `${$('title').textContent} · asciiflora`;
  $('remix').href = '../editor/#' + (brief ? await pack(S) : location.hash.slice(1));
  fit();

  // While the engine loads: the name of the piece. Then its finished picture. Then, once enough is drawn to run without stopping, the piece.
  const steps = { 'fetching the engine': [.12, 'fetching the engine, only slow the first time'], 'casting type': [.55, 'casting type'] };
  $('name').textContent = $('title').textContent;
  const creep = setInterval(() => { const b = $('bar'); b.value += (.9 - b.value) * .012; }, 200);
  const engine = new Engine({
    step: s => { if (s) { $('bar').value = Math.max($('bar').value, steps[s]?.[0] || 0); $('step').textContent = steps[s]?.[1] || s; } else begin(); },
    broken: why => fail(`This piece could not be drawn: ${why}. Reload the page to try again.`),
  });
  let started = false, since = 0;
  const player = new Player(engine, $('canvas'), {
    time() {
      if (player.failed) { player.pause(); return fail(player.failed.message); }
      if (!started) {
        const drawn = player.frames.size, left = (player.total - drawn) / (drawn / ((performance.now() - since) / 1000)), { seconds } = player.info;
        if (drawn === player.total || (drawn > player.total * .25 && left < seconds * .7)) return start();
        $('state').textContent = drawn > 12 ? `starts in about ${Math.max(1, Math.ceil(Math.max(left - seconds * .7, (player.total * .25 - drawn) * left / (player.total - drawn))))} s` : 'getting ready to play';
        return;
      }
      $('state').textContent = '';
      if (player.share === 1 && !making && !film && !matchMedia('(pointer: coarse)').matches) make().catch(() => {});   // then once more in full size
    },
  });
  const begin = async () => {
    const { seconds } = info(S);
    $('step').textContent = 'setting the first picture';
    try {
      const r = await engine.run({ kind: 'full', state: JSON.stringify(S), t: Math.min(seconds * .74, seconds - 2.2), width: DRAFT }, { urgent: true });
      show($('canvas'), r);
    } catch (e) { return fail(e.message); }
    clearInterval(creep);
    $('boot').hidden = true; $('get').hidden = false;
    player.load(S); player.t = 0; since = performance.now(); player.fetch();
  };
  const start = () => {
    started = true;
    $('state').textContent = '';
    $('canvas').style.opacity = 0;
    setTimeout(() => { player.play(); $('canvas').style.opacity = 1; $('play').hidden = false; }, 700);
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
