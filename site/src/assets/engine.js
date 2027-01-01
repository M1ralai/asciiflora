// A few workers that share the drawing. The first one starts at once, the others when there is a lot to do. Each draws with the graphics card if there is one
// (js/raster.js), otherwise with a processor core of its own. ?slow in the address leaves the card out.
import { record } from './mp4.js';

export const DRAFT = 540;

/** What the engine needs is on its way since the page began (early() in site/build.py). Safari fetches once more whatever a thread asks for while it is still coming, so the first thread waits until it is here. */
const arrived = () => {
  const links = document.createElement('link').relList.supports('modulepreload') ? [...document.querySelectorAll('link[rel=modulepreload], link[rel=preload][as=font]')].filter(l => !performance.getEntriesByName(l.href).length) : [];
  return Promise.race([Promise.all(links.map(l => new Promise(ok => { l.onload = l.onerror = ok; }))), new Promise(ok => setTimeout(ok, 3000))]);
};

export class Engine {
  constructor({ step, broken } = {}) {
    this.workers = []; this.queue = []; this.waiting = new Map(); this.id = 0;
    this.step = step || (() => {}); this.broken = broken || (() => {});
    const memory = navigator.deviceMemory || 4, phone = matchMedia('(pointer: coarse)').matches;
    this.most = Math.max(1, Math.min(phone || memory < 4 ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1));
    arrived().then(() => { this.hire(); if (this.many) this.more(); });
  }

  hire() {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module', name: /[?&]slow\b/.test(location.search) ? 'slow' : '' });
    const me = { w, job: null, ready: false };
    const first = !this.workers.length;
    w.onmessage = ({ data }) => {
      if ('card' in data && !data.id) { this.card = data.card; if (data.card) this.most = Math.min(this.most, 2); }      // two keep a card busy, more only wait for each other
      if (data.step) { if (first) this.step(data.step); return; }
      if (data.ready) { me.ready = true; if (first) this.step(null); return this.next(); }
      if (data.broken) return this.lose(me, first, data.broken);
      if (data.sure && !this.sure) { this.sure = true; for (const x of this.workers) if (x !== me) x.w.postMessage({ kind: 'sure' }); }      // the card draws what the processor draws. Compared once, that holds for every thread
      const { resolve, reject } = me.job;
      me.job = null;
      data.error ? reject(new Error(data.error)) : resolve(data);
      this.next();
    };
    w.onerror = e => this.lose(me, first, e.message || 'the engine could not be loaded');
    if (this.sure) w.postMessage({ kind: 'sure' });
    this.workers.push(me);
  }

  lose(me, first, why) {
    this.workers = this.workers.filter(x => x !== me);
    me.job?.reject(new Error(why));
    me.w.terminate();
    if (first || !this.workers.length) this.broken(why);
  }

  more() { this.many = true; while (this.workers.length && this.workers.length < this.most) this.hire(); }

  /** urgent jobs go to the front. signal: an AbortSignal, waiting jobs are dropped when it fires. */
  run(job, { urgent = false, signal } = {}) {
    return new Promise((resolve, reject) => {
      const entry = { job, resolve, reject, signal };
      urgent ? this.queue.unshift(entry) : this.queue.push(entry);
      this.next();
    });
  }

  next() {
    for (const w of this.workers) {
      if (!w.ready || w.job) continue;
      let e;
      while ((e = this.queue.shift()) && e.signal?.aborted) e.reject(new DOMException('stopped', 'AbortError'));
      if (!e) return;
      w.job = e;
      w.w.postMessage(e.job);
    }
  }

  async video(state, info, { progress, signal } = {}) {
    this.more();
    const json = JSON.stringify(state), total = Math.ceil(info.seconds * info.cadence), jobs = new Map();
    const ask = k => { if (k < total && !jobs.has(k)) { const p = this.run({ kind: 'full', state: json, t: (k + .01) / info.cadence, width: 1080, film: true }, { signal }); p.catch(() => {}); jobs.set(k, p); } };
    return record({
      w: info.w, h: info.h, seconds: info.seconds, cadence: info.cadence, progress, signal,
      next: async k => {
        for (let i = k; i < k + this.most * 2; i++) ask(i);    // a little ahead, never the whole video in memory
        const p = await jobs.get(k);
        jobs.delete(k);
        return p;
      },
    });
  }
}

export function info(state) {
  const p = state.piece || {};
  return { w: p.width || 1080, h: p.height || 1920, seconds: Math.min(30, Math.max(2, p.seconds || 10)), cadence: Math.min(15, Math.max(5, Math.trunc(p.cadence || 15))) };
}

/** Plays small drawings. Whatever is not drawn yet is drawn on the way, starting where the playhead is. */
export class Player {
  constructor(engine, canvas, { time } = {}) {
    this.engine = engine; this.canvas = canvas; this.onTime = time || (() => {});
    this.t = 0; this.playing = false; this.frames = new Map(); this.key = null;
  }

  /** until: it plays once and stays on the drawing at that second. Without it, round and round. */
  load(state, { until = 0 } = {}) {
    const key = JSON.stringify(state);
    if (key === this.key) return;
    this.stop?.abort();
    this.key = key; this.info = info(state); this.frames.clear(); this.failed = null; this.stop = null;
    this.until = until; this.total = Math.ceil((until || this.info.seconds) * this.info.cadence);
    this.t = Math.min(this.t, this.info.seconds - .01);
  }

  get share() { return this.total ? this.frames.size / this.total : 0; }

  fetch() {
    if (this.stop) return;
    this.engine.more();
    const stop = this.stop = new AbortController(), { cadence } = this.info, start = Math.floor(this.t * cadence), key = this.key;
    let n = 0;
    const lane = async () => {
      while (n < this.total && !stop.signal.aborted) {
        const k = (start + n++) % this.total;
        if (this.frames.has(k)) continue;
        try {
          const r = await this.engine.run({ kind: 'small', state: key, t: (k + .01) / cadence, width: DRAFT }, { signal: stop.signal });
          const bitmap = r.blob;
          if (!stop.signal.aborted) { this.frames.set(k, bitmap); this.onTime(this.t); }
        } catch (e) { if (e.name !== 'AbortError') { this.failed = e; stop.abort(); this.onTime(this.t); } }
      }
    };
    for (let i = 0; i < this.engine.most + 1; i++) lane();
  }

  play() { this.playing = true; this.fetch(); this.last = performance.now(); this.shown = -1; cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => this.tick()); }

  pause() { this.playing = false; cancelAnimationFrame(this.raf); this.stop?.abort(); this.stop = null; }

  async tick() {
    if (!this.playing) return;
    const now = performance.now(), gap = (now - this.last) / 1000, { cadence, seconds } = this.info;
    const step = gap < 2 ? gap : 0;                            // a slow device skips drawings but keeps the speed; after a hidden tab it goes on where it was
    this.last = now;
    const t = this.until ? Math.min(this.t + step, this.until) : (this.t + step) % seconds, k = Math.min(this.total - 1, Math.floor(t * cadence)), blob = this.frames.get(k);
    if (blob) {                                                // otherwise wait on this drawing until it exists
      this.t = t;
      if (k !== this.shown) {
        const key = this.key, bitmap = await createImageBitmap(blob);
        if (key === this.key && this.playing) { show(this.canvas, bitmap); this.shown = k; }
        bitmap.close();
      }
      this.onTime(this.t);
      if (this.until && this.playing && t >= this.until) { this.pause(); return this.onEnd?.(); }
    }
    if (this.playing) this.raf = requestAnimationFrame(() => this.tick());
  }
}

export function show(canvas, picture) {
  const w = picture.w || picture.width, h = picture.h || picture.height;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const c = canvas.getContext('2d');
  picture.rgba ? c.putImageData(new ImageData(picture.rgba, w, h), 0, 0) : c.drawImage(picture, 0, 0);
}

export function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}

export const filename = state => (state.piece?.title || 'flower').normalize('NFKD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'flower';
