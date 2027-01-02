// A shared piece: read it from the link, let the engine draw it again, play it.
// Out of a form or in an envelope it is a gift: it plays once and stays open, and the note comes up from below. Every other piece goes round and round, with its buttons underneath.
// Whoever has just made it sees the flower first. Then the envelope: a name, a note, and the link goes out. history.state says where they are: 'write' on the envelope, 'look' at it as the other person will.
import { did } from './did.js';
import facts from './engine/facts.js';
import { DRAFT, Engine, Player, info, save, show, filename } from './engine.js';
import { showQR } from './qr.js';
import { isMine, made, pack, unpack } from './share.js';
import { SAYS, called, doorOf, envelope, gift, inks, letter, noted } from './gift.js';
import { button, desk, post, small } from './send.js';

const $ = id => document.getElementById(id), touch = matchMedia('(pointer: coarse)').matches;
let S, given = false, film = null, making = null, present = null, wrap = null, card = null, low = 1;
const TR = { Pause: 'Durdur', Play: 'Oynat', 'Download video': 'Videoyu indir', 'Make your own': 'Sen de yap', 'opening': 'açılıyor', 'getting ready to play': 'hazırlanıyor', 'casting type': 'harfler dökülüyor', 'setting the first picture': 'ilk resim diziliyor',
  'fetching the engine, only slow the first time': 'motor yükleniyor, sadece ilk seferinde yavaş',
  'This link is too large.': 'Bu link çok büyük.', 'This link is incomplete. Ask for it again, it may have been cut off.': 'Bu link eksik. Yeniden iste, yarıda kesilmiş olabilir.', 'This link is damaged. Ask for it again, it may have been cut off.': 'Bu link bozulmuş. Yeniden iste, yarıda kesilmiş olabilir.',
  'This link does not lead to a piece any more. Whoever made it has taken it back.': 'Bu link artık bir yere götürmüyor. Yapan kişi geri almış.', 'This link cannot be opened just now. Try again in a moment.': 'Bu link şu an açılamıyor. Birazdan tekrar dene.', 'There is nothing at this address.': 'Bu adreste bir şey yok.',
  'Emoji and some alphabets cannot be drawn. Please write it with other letters.': 'Emojiler ve bazı alfabeler çizilemiyor. Cümleyi başka harflerle yazalım.' };
/* An envelope has a language of its own, and so have its two addresses and the one of a Turkish flower. A piece without one speaks the language in which this device reads the site (account.js). */
let lang = (() => { try { return /^\/(gift|hediye|cicek)\//.test(location.pathname) ? document.documentElement.lang : localStorage.getItem('asciiflora.lang'); } catch { return 'en'; } })() === 'tr' ? 'tr' : 'en';
const say = s => lang === 'tr' && TR[s] || s, editor = () => lang === 'tr' ? '../tr/cicek-editoru/' : '../editor/';
const LABELS = ['remix', 'play', 'get', 'step'].map(id => [$(id), $(id).textContent]), speak = () => { document.documentElement.lang = lang; for (const [e, s] of LABELS) e.textContent = say(s); $('remix').href = editor(); };
speak();

const fail = why => { wrap?.remove(); $('boot').hidden = true; $('note').textContent = say(why); $('note').hidden = false; $('state').textContent = ''; $('play').hidden = $('get').hidden = true; $('foot').hidden = given; if (present && card) { card.box.classList.add('bare'); card.rise(); } };      // the note arrives, even where the flower cannot be drawn
/** The picture, as large as the stage allows. Where there is room the note stands beside it. Otherwise it comes up from below and pushes the picture away, but only what has to stay in sight (low): a stem may end behind the note. */
const fit = () => {
  if (!S) return;
  const { w, h } = info(S), { clientWidth: W, clientHeight: H } = $('stage'), k = Math.min(W / w, H / h), up = card?.box.classList.contains('up'), beside = !!card && W - w * k >= 440;
  $('stage').classList.toggle('beside', beside);
  const free = card && !beside ? Math.max(1, Math.min(H, card.box.getBoundingClientRect().top - $('stage').getBoundingClientRect().top)) : H, scale = Math.min(k, free / (h * low));
  const left = (W - w * k - 48 - 340) / 2, x = beside && up ? left : (W - w * scale) / 2, y = Math.min((H - h * k) / 2, free - low * h * scale);
  if (beside) card.box.style.setProperty('--left', `${left + w * k + 48}px`);
  Object.assign($('sheet').style, { width: `${w * k}px`, height: `${h * k}px`, transform: `translate(${x}px, ${y}px) scale(${scale / k})` });
};
let till = 0, going = false;
const go = () => { fit(); going = performance.now() < till; if (going) requestAnimationFrame(go); };
const follow = () => { $('stage').classList.add('glide'); till = performance.now() + 1100; if (!going) go(); };
addEventListener('resize', () => { $('stage').classList.remove('glide'); fit(); });
let writes = () => {}; const same = new Set();                          // for whoever made it: shows the envelope or puts it away, and the addresses that are this same flower, only with another name on its envelope
addEventListener('popstate', () => writes());
addEventListener('hashchange', () => { if (!same.has(location.hash)) location.reload(); });

/** How far down the picture reaches what has to stay in sight, 0..1: flower heads, figures, a moon, the lines of text. Not the stems, and not what the weather brings. */
const SCENERY = ['petals', 'motes', 'feathers', 'snow', 'rain', 'fireflies', 'stars', 'water'];
const reach = things => {
  const { w, h } = info(S), ends = things.filter(t => t.point === 'at' && !SCENERY.includes(S.actor[t.i]?.type)).map(t => t.cy + t.size * t.unit * w / h);
  return Math.min(1, Math.max(.3, ...ends, ...(S.caption || []).map(c => c.at?.[1] ?? .93)) + .06) || 1;
};

/** The paper of a picture is a little darker at its sides than the colour of its look. The page takes that tone, so that no edge shows when the flower makes room. */
const paper = ({ rgba, w, h }) => {
  const side = c => { const a = []; for (let y = 0; y < h; y++) a.push(rgba[4 * w * y + c], rgba[4 * (w * y + w - 1) + c]); return a.sort((x, y) => x - y)[h]; };
  document.body.style.setProperty('--ground', `rgb(${side(0)} ${side(1)} ${side(2)})`);
};

let open = false, player = null;
try {
  const brief = /^\/p\/([^/]+)/.exec(location.pathname);
  if (!brief && location.hash.length < 2) { location.replace(editor()); throw new Error('No piece in this link.'); }
  if (brief) {
    const r = await (globalThis.recipe || fetch(`/api/p/${brief[1]}`)), answer = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(answer.error || 'This link cannot be opened just now. Try again in a moment.');
    S = answer.piece;
  } else S = await unpack(location.hash);
  const written = gift(S), mine = !!S.gift && !brief && isMine(location.hash), preview = mine && history.state?.step === 'look';
  if (!isMine(location.hash) || brief) did('open');
  given = !!S.gift; present = mine && !preview ? null : written; if (S.gift) lang = S.gift.lang === 'tr' ? 'tr' : 'en'; delete S.gift;
  const ink = inks(S, facts.looks), says = SAYS[lang], { seconds, cadence } = info(S);
  document.body.style.setProperty('--ground', ink.ground);
  document.body.style.setProperty('--text', ink.text);
  $('title').textContent = String(S.piece?.title || 'Untitled').slice(0, 60);
  document.title = `${present ? says.name(present.to) : $('title').textContent} · asciiflora`;
  speak();
  if (given) { $('title').className = 'unseen'; $('stage').append($('title'), $('state'), $('play')); }
  else { $('remix').href += '#' + await pack(S); $('foot').hidden = false; }
  if (present) {
    wrap = envelope(present, $('stage'), ink);
    wrap.opened.then(() => { if (!preview) did('envelope'); open = true; player?.onTime(player.t); });
  }

  // A gift ends before its letters dissolve. A video of it still has that ending, and so do pieces that go round.
  const end = Object.fromEntries(['mode', 'seconds'].map(k => [k, S.ending?.[k] ?? facts.sections.ending[k]])), until = given ? Math.max(seconds / 2, end.mode === 'cut' ? seconds - .05 : seconds - end.seconds) : 0;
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
        const drawn = player.frames.size, left = (player.total - drawn) / (drawn / ((performance.now() - since) / 1000));
        if (drawn === player.total || (drawn > player.total * .25 && left < seconds * .7)) { if (!present || open) { started = true; wrap?.leave(); play(); } return; }
        const wait = drawn > 12 && Math.max(1, Math.ceil(Math.max(left - seconds * .7, (player.total * .25 - drawn) * left / (player.total - drawn))));
        $('state').textContent = wait ? lang === 'tr' ? `${wait} saniye kadar sonra başlıyor` : `starts in about ${wait} s` : say('getting ready to play');
        if (open) wrap.say(wait ? says.soon(wait) : says.grows);
        return;
      }
      $('state').textContent = '';
      if (!given && player.share === 1 && !making && !film && !touch) make().catch(() => {});   // then once more in full size
    },
  });
  const whole = until ? (Math.ceil(until * cadence) - .99) / cadence : Math.min(seconds * .74, seconds - 2.2);     // a gift stays on the last drawing the player shows
  const picture = width => engine.run({ kind: 'full', state: JSON.stringify(S), t: whole, width, handles: given }, { urgent: true });
  const begin = async () => {
    $('step').textContent = say('setting the first picture');
    try { const r = await picture(DRAFT); show($('canvas'), r); if (given) { low = reach(r.handles); paper(r); } } catch (e) { return fail(e.message); }
    clearInterval(creep);
    $('boot').hidden = true; $('get').hidden = false;
    player.load(S, { until }); player.t = 0; since = performance.now(); player.fetch();
  };
  let turn = 0;                                                         // which time it plays: what was meant for the last time comes too late
  const play = () => {
    const now = ++turn;
    $('state').textContent = ''; $('canvas').style.opacity = 0;
    setTimeout(() => { if (now !== turn) return; player.t = 0; player.play(); $('canvas').style.opacity = 1; $('play').textContent = say('Pause'); $('play').hidden = false; }, 700);
  };

  /** -> the film as a file, made only once. told: hears how far it is */
  let told = () => {};
  const make = () => making ||= engine.video(S, info(S), { progress: p => told(p) }).then(blob => {
    film = blob;
    if (given) return blob;
    const v = document.createElement('video');
    Object.assign(v, { src: URL.createObjectURL(blob), loop: true, muted: true, playsInline: true });
    v.addEventListener('playing', () => { player.pause(); $('sheet').append(v); $('state').textContent = ''; }, { once: true });
    if (player.playing) { v.currentTime = player.t; v.play().catch(() => {}); }
    return blob;
  }).catch(e => { making = null; throw e; });
  const watch = b => { const words = b.textContent; told = p => { b.textContent = p < 1 ? `${lang === 'tr' ? 'Video hazırlanıyor, %' : 'Preparing video, '}${Math.round(p * 100)}${lang === 'tr' ? '' : '%'}` : words; }; return words; };
  const download = async b => {
    const words = watch(b);
    b.disabled = true;
    try { save(film || await make(), filename(S) + '.mp4'); did('mp4'); } catch (e) { $('note').textContent = e.message; $('note').hidden = false; } finally { b.disabled = false; b.textContent = words; }
  };

  if (given) {
    // the end: the last drawing stays, once more in full size. It stands for a moment, then the note comes up
    const to = called(present?.from || '');
    card = letter(present, $('stage'), { lang, moved: follow, answer: mine ? null : `${lang === 'tr' ? '../tr/' : '../'}${to && `#to=${encodeURIComponent(to)}`}`, more: [[says.again, () => { card.sink(); play(); }], ...(preview ? [] : [[says.keep, download]])] });
    fit();
    player.onEnd = () => {
      const now = turn;
      $('play').hidden = true;
      picture(1080).then(r => { if (now === turn) show($('canvas'), r); }, () => {});
      setTimeout(() => { if (now === turn) card.rise(); }, 1200);
    };
    // a touch on the picture brings the button that stops it. When it has finished, the note goes and comes with it
    let hide = 0;
    const peek = () => { $('play').classList.add('on'); clearTimeout(hide); hide = setTimeout(() => { if (player.playing) $('play').classList.remove('on'); }, 3000); };
    $('stage').onclick = e => { if (e.target.closest('button, a, .letter')) return; if (!$('play').hidden) peek(); else if (card.box.classList.contains('up') && !$('stage').classList.contains('beside')) card.turn(); };
    $('play').onclick = () => { player.playing ? player.pause() : player.play(); $('play').textContent = say(player.playing ? 'Pause' : 'Play'); peek(); };
  } else {
    watch($('get'));
    $('get').onclick = () => download($('get'));
    $('play').onclick = () => {
      const v = document.querySelector('video'), on = v ? !v.paused : player.playing;
      v ? (on ? v.pause() : v.play()) : on ? player.pause() : player.play();
      $('play').textContent = say(on ? 'Play' : 'Pause');
    };
  }

  // Whoever made it. First the flower, with one filled button. That one leads to the envelope: a name and a note, or neither, and the link goes out.
  const video = () => { const b = button('b', says.video, download); if (making && !film) watch(b); return b; }, out = (url, to) => post({ url, to, lang, file: filename(S), video });
  if (preview) {
    $('tell').textContent = says.sees(written?.to); $('tell').hidden = $('own').hidden = false;
    $('own').append(button('b main', says.send, () => out(location.href, written?.to ?? null)), button('b', says.change, () => { history.replaceState({ step: 'write' }, ''); location.reload(); }));
  } else if (mine) {
    const address = async g => { const p = { ...S, gift: g }, url = new URL(`../${doorOf(p)}/`, location.href); url.hash = await pack(p); return url.href; };
    const go = (step, url) => { const { hash } = new URL(url); made(hash); same.add(hash); history.replaceState({ step }, '', url); };
    let table = null;
    writes = () => {
      const on = history.state?.step === 'write';
      if (on) table ||= desk({ start: written || noted(), lang, ink, address, back: () => history.back(), send: (url, g) => { go('write', url); out(url, g?.to ?? null); }, look: url => { go('look', url); location.reload(); } });
      table?.show(on);
    };
    const back = () => { history.length > 1 ? history.back() : location.assign(lang === 'tr' ? '../tr/' : '../'); };      // the form keeps the words
    const build = document.createElement('a'); build.textContent = says.editor; build.href = editor() + location.hash;
    same.add(location.hash); $('own').append(button('b main', says.someone, () => { history.pushState({ step: 'write' }, ''); writes(); }), small(button('', says.words, back), build)); $('own').hidden = false;
    writes();
  }
} catch (e) { fail(e.message); }
