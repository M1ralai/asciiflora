// A shared piece: read it from the link, let the engine draw it again, play it.
import D from './data.js';
import { DRAFT, Engine, Player, info, save, show, filename } from './engine.js';
import { showQR } from './qr.js';
import { pack, unpack } from './share.js';
import { SAYS, envelope, gift, letter } from './gift.js';

const $ = id => document.getElementById(id);
const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null;
let S, film = null, making = null, present = null, wrap = null;
const TR = { Pause: 'Durdur', Play: 'Oynat', 'Download video': 'Videoyu indir', 'Make your own': 'Sen de yap', 'Send it': 'Gönder', 'Link copied': 'Link kopyalandı', Change: 'Değiştir', 'opening': 'açılıyor', 'getting ready to play': 'hazırlanıyor', 'casting type': 'harfler dökülüyor', 'setting the first picture': 'ilk resim diziliyor',
  'fetching the engine, only slow the first time': 'motor yükleniyor, sadece ilk seferinde yavaş' };
let lang = 'en';
const say = s => lang === 'tr' && TR[s] || s;

const fail = why => { wrap?.remove(); $('boot').hidden = true; $('note').textContent = why; $('note').hidden = false; $('state').textContent = ''; $('play').hidden = $('get').hidden = true; };
const fit = () => {
  if (!S) return;
  const { w, h } = info(S), b = $('stage').getBoundingClientRect(), k = Math.min(b.width / w, b.height / h);
  Object.assign($('sheet').style, { width: `${w * k}px`, height: `${h * k}px` });
};
addEventListener('resize', fit);
addEventListener('hashchange', () => location.reload());

let open = false, player = null;
try {
  const brief = /^\/p\/([^/]+)/.exec(location.pathname);
  if (!brief && location.hash.length < 2) { location.replace('../editor/'); throw new Error('No piece in this link.'); }
  if (brief) {
    const r = await fetch(`/api/p/${brief[1]}`), answer = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(answer.error || 'This link cannot be opened just now. Try again in a moment.');
    S = answer.piece;
  } else S = await unpack(location.hash);
  present = gift(S); lang = S.gift?.lang === 'tr' ? 'tr' : 'en'; delete S.gift;
  const look = D.looks[S.look?.name] || D.looks.nocturne, ground = hex(S.look?.ground) || look.ground;
  const light = [1, 3, 5].reduce((n, i) => n + parseInt(ground.slice(i, i + 2), 16), 0) > 380;
  document.body.style.setProperty('--ground', ground);
  document.body.style.setProperty('--text', light ? '#1f1f21' : '#e9e6de');
  $('title').textContent = String(S.piece?.title || 'Untitled').slice(0, 60);
  document.title = `${present ? SAYS[present.lang].name(present.to) : $('title').textContent} · asciiflora`;
  const mine = !brief && sessionStorage.getItem('made') === location.hash;                  // whoever just made it goes on to send it
  $('remix').href = '../editor/#' + (mine ? location.hash.slice(1) : await pack(S));         // the note stays between the two of them
  if (mine) { $('remix').textContent = 'Change'; $('remix').classList.remove('main'); $('send').hidden = $('qr').hidden = false; }
  document.documentElement.lang = lang;
  for (const id of ['remix', 'send', 'play', 'get', 'step']) $(id).textContent = say($(id).textContent);
  if (present) {
    const m = S.look?.materials || {}, stops = k => m[k] || look.materials[k] || m.default || look.materials.default, tint = (k, i) => hex(stops(k).at(i));
    wrap = envelope(present, { paper: tint('petal', light ? 0 : -1) || 'currentColor', seal: tint('petal_alt', light ? 0 : -1) || '#8a2f24', text: light ? '#1f1f21' : '#e9e6de' });
    wrap.opened.then(() => { open = true; player?.onTime(player.t); });
  }
  fit();

  // While the engine loads: the name of the piece. Then its finished picture. Then, once enough is drawn to run without stopping, the piece.
  const steps = { 'fetching the engine': [.12, 'fetching the engine, only slow the first time'], 'casting type': [.55, 'casting type'] };
  $('name').textContent = $('title').textContent;
  const creep = setInterval(() => { const b = $('bar'); b.value += (.9 - b.value) * .012; }, 200);
  const engine = new Engine({
    step: s => { if (s) { $('bar').value = Math.max($('bar').value, steps[s]?.[0] || 0); $('step').textContent = say(steps[s]?.[1] || s); } else begin(); },
    broken: why => fail(`This piece could not be drawn: ${why}. Reload the page to try again.`),
  });
  let started = false, since = 0;
  player = new Player(engine, $('canvas'), {
    time() {
      if (player.failed) { player.pause(); return fail(player.failed.message); }
      if (!started) {
        const drawn = player.frames.size, left = (player.total - drawn) / (drawn / ((performance.now() - since) / 1000)), { seconds } = player.info;
        if (drawn === player.total || (drawn > player.total * .25 && left < seconds * .7)) { if (!present || open) start(); return; }
        const wait = drawn > 12 && Math.max(1, Math.ceil(Math.max(left - seconds * .7, (player.total * .25 - drawn) * left / (player.total - drawn))));
        $('state').textContent = wait ? lang === 'tr' ? `${wait} saniye kadar sonra başlıyor` : `starts in about ${wait} s` : say('getting ready to play');
        if (open) wrap.say(wait ? SAYS[present.lang].soon(wait) : SAYS[present.lang].grows);
        return;
      }
      $('state').textContent = '';
      if (player.share === 1 && !making && !film && !matchMedia('(pointer: coarse)').matches) make().catch(() => {});   // then once more in full size
    },
  });
  const begin = async () => {
    const { seconds } = info(S);
    $('step').textContent = say('setting the first picture');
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
    wrap?.leave();
    setTimeout(() => { player.play(); $('canvas').style.opacity = 1; $('play').hidden = false; if (present?.note || present?.from) read(); }, 700);
  };
  /** When the piece has played once, the note opens by itself. After that there is a button. */
  const read = () => {
    const at = () => document.querySelector('.sheet video')?.currentTime ?? player.t, { seconds } = info(S);
    const card = letter(present, () => { const v = document.querySelector('.sheet video'); v ? v.currentTime = 0 : player.t = 0; if ($('play').textContent !== say('Pause')) $('play').click(); });
    let before = 0;
    const watch = setInterval(() => { const t = at(); if (t > seconds - .9 || t < before - 1) { clearInterval(watch); $('read').hidden = false; if (!card.open) card.showModal(); } before = t; }, 150);
    $('read').textContent = SAYS[present.lang].read;
    $('read').onclick = () => card.showModal();
  };

  const make = () => making ||= engine.video(S, info(S), { progress: p => { $('get').textContent = p < 1 ? `${lang === 'tr' ? 'Video hazırlanıyor, %' : 'Preparing video, '}${Math.round(p * 100)}${lang === 'tr' ? '' : '%'}` : say('Download video'); } }).then(blob => {
    film = blob;
    const v = document.createElement('video');
    Object.assign(v, { src: URL.createObjectURL(blob), loop: true, muted: true, playsInline: true });
    v.addEventListener('playing', () => { player.pause(); $('sheet').append(v); $('state').textContent = ''; }, { once: true });
    if (player.playing) { v.currentTime = player.t; v.play().catch(() => {}); }
    return blob;
  }).catch(e => { making = null; $('get').textContent = say('Download video'); throw e; });

  $('get').onclick = async () => {
    try { $('get').disabled = true; save(film || await make(), filename(S) + '.mp4'); } catch (e) { $('note').textContent = e.message; $('note').hidden = false; } finally { $('get').disabled = false; $('get').textContent = say('Download video'); }
  };
  $('play').onclick = () => {
    const v = document.querySelector('video'), on = v ? !v.paused : player.playing;
    v ? (on ? v.pause() : v.play()) : on ? player.pause() : player.play();
    $('play').textContent = say(on ? 'Play' : 'Pause');
  };
  $('qr').onclick = () => { const box = document.createElement('dialog'); document.body.append(box); box.onclose = () => box.remove(); showQR(box, location.href, { line: present ? SAYS[lang].name(present.to) : '', lang, file: filename(S) }); };
  $('send').onclick = async () => {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ url: location.href }).catch(() => {});
    try { await navigator.clipboard.writeText(location.href); $('send').textContent = say('Link copied'); } catch { $('note').textContent = 'Copy the address of this page and send it.'; $('note').hidden = false; }
  };
} catch (e) { fail(e.message); }
