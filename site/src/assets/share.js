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

// An assistant does not copy a link, it writes it out again, five hundred characters, and now and then one of them is wrong. So its links begin with a 2 and
// six characters that are calculated from the rest: with them unpack() finds the one character that was changed, lost, added or swapped with its neighbour.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', PRIME = 67108859, BASES = [31415927, 27182819];      // small enough for exact products
const digits = v => ABC[v >> 12 & 63] + ABC[v >> 6 & 63] + ABC[v & 63], add = (h, c, base) => (h * base + c.charCodeAt(0)) % PRIME;
const sum = s => BASES.map(b => { let h = 0; for (const c of s) h = add(h, c, b); return digits(h); }).join('');
export const seal = code => '2' + sum(code.slice(1)) + code.slice(1);

/** What stands behind the 2 -> the code as it was sealed, or null */
function mend(body) {
  const want = body.slice(0, 6), s = body.slice(6), n = s.length;
  if (sum(s) === want) return '1' + s;
  const tables = BASES.map(b => {                                                                       // of everything before and after each character, so that a guess costs one step
    const before = [0], after = Array(n + 1).fill(0), power = [1];
    for (let i = 0; i < n; i++) { before.push(add(before[i], s[i], b)); power.push(power[i] * b % PRIME); }
    for (let i = n - 1; i >= 0; i--) after[i] = (s.charCodeAt(i) * power[n - 1 - i] + after[i + 1]) % PRIME;
    return [b, before, after, power, want.slice(b === BASES[0] ? 0 : 3).slice(0, 3)];
  });
  const fits = (i, put, j) => tables.every(([b, before, after, power, goal]) => { let h = before[i]; for (const c of put) h = add(h, c, b); return digits((h * power[n - j] + after[j]) % PRIME) === goal; });
  for (let i = 0; i <= n; i++) {
    const tries = [...(i < n ? [['', i + 1]] : []), ...(i < n - 1 ? [[s[i + 1] + s[i], i + 2]] : [])];
    for (const c of ABC) { tries.push([c, i]); if (i < n) tries.push([c, i + 1]); }
    for (const [put, j] of tries) if (fits(i, put, j)) return '1' + s.slice(0, i) + put + s.slice(j);
  }
  for (const k of [6, 5, 7]) {                                                                          // or the slip is in the six characters themselves
    const rest = body.slice(k), given = body.slice(0, k), right = sum(rest);
    let a = 0, z = 0;
    while (a < Math.min(k, 6) && given[a] === right[a]) a++;
    while (z < Math.min(k, 6) - a && given[k - 1 - z] === right[5 - z]) z++;
    if (a + z >= (k === 6 ? 4 : Math.min(k, 6))) return '1' + rest;
  }
  const turned = body[5] + body.slice(7);                                                              // the last of the six and the first after them, swapped
  return sum(turned) === body.slice(0, 5) + body[6] ? '1' + turned : null;
}

export async function unpack(code) {
  code = code.replace(/^#/, '');
  if (!/^[12][\w-]{8,}$/.test(code)) throw new Error('This link is incomplete. Ask for it again, it may have been cut off.');
  if (code[0] === '2') code = mend(code.slice(1)) || '1';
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
