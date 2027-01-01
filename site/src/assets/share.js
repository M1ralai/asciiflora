// A piece travels inside its link: JSON -> deflate -> base64url, after the #. That part of an address is never sent to a server.
const MAX = 64 * 1024;                                       // a link that unpacks to more than this is not one of ours

/** The title a sentence gives a piece. */
export const titled = words => words.length > 40 ? words.slice(0, 40).replace(/\s\S*$/, '') + ' …' : words;

/** What a phone puts into a sentence as a coloured picture. The font has none of these. The few behind ?! it does have, and a heart, a star or a note is a sign like any other */
export const EMOJI = /(?![\u25fd\u25fe\u2614\u2615\u2648-\u2653\u267f\u2693\u26a1])\p{Emoji_Presentation}|[\u{1f000}-\u{1ffff}]/u;

/** The links this tab has made itself. Whoever opens one of them here has not received it but is about to send it (view.js). */
const own = () => { try { return (sessionStorage.getItem('made') || '').split('\n'); } catch { return []; } };
export const isMine = hash => own().includes(hash);
export const made = hash => { try { sessionStorage.setItem('made', [...own().filter(h => h !== hash), hash].slice(-20).join('\n')); } catch { /* only the button for sending is missing then */ } };

async function through(stream, bytes, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { reader.cancel(); throw new Error('This link is too large.'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function pack(state) {
  const b = await through(new CompressionStream('deflate-raw'), new TextEncoder().encode(JSON.stringify(state)));
  let s = '';
  for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096));
  return '1' + btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function unpack(code) {
  code = code.replace(/^#/, '');
  if (!/^1[\w-]{8,}$/.test(code)) throw new Error('This link is incomplete. Ask for it again, it may have been cut off.');
  try {
    const s = atob(code.slice(1).replaceAll('-', '+').replaceAll('_', '/'));
    const json = new TextDecoder().decode(await through(new DecompressionStream('deflate-raw'), Uint8Array.from(s, c => c.charCodeAt(0)), MAX));
    const state = JSON.parse(json);
    if (!state || typeof state !== 'object' || !Array.isArray(state.actor)) throw 0;
    return state;
  } catch (e) {
    throw e instanceof Error && /too large/.test(e.message) ? e : new Error('This link is damaged. Ask for it again, it may have been cut off.');
  }
}
