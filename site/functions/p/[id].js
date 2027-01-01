// A short link, asciiflora.com/p/abc: the page of a shared piece. The page itself asks /api/p/abc for the recipe.
// Messengers read only the head of a page, so its title and picture are filled in here. A gift shows an envelope and never gives the flower away.
import { preview } from '../../api/app.js';
import { SAYS, doorOf, gift } from '../../src/assets/gift.js';

export async function onRequest({ request, env, params }) {
  const p = await preview(env.DB, params.id).catch(() => null), g = p && gift(p.piece);
  const page = await env.ASSETS.fetch(new Request(new URL(`/${doorOf(p?.piece)}/`, request.url), { headers: g || !p ? request.headers : {} }));
  if (!p || page.status !== 200) return page;
  const title = g ? SAYS[g.lang].name(g.to) : p.title, picture = !g && p.cover ? new URL(`/api/p/${params.id}/cover.jpg`, request.url).href : null;
  const put = v => ({ element: e => { e.setAttribute('content', v); } });
  let rewriter = new HTMLRewriter().on('title', { element: e => { e.setInnerContent(`${title} · asciiflora`); } }).on('meta[property="og:title"]', put(title));
  if (picture) rewriter = rewriter.on('meta[property="og:image"]', put(picture));
  // The page would ask for the recipe only when its scripts are here, so it asks at once and view.js takes the answer. The recipe is not written into the page: a messenger that reads all of it must not find the words of a gift
  rewriter = rewriter.on('link[rel="stylesheet"]', { element: e => { e.before(`<script>var recipe = fetch('/api/p/${params.id}')</script>\n`, { html: true }); } });
  const out = rewriter.transform(page);
  const headers = new Headers(out.headers);
  headers.delete('etag'); headers.set('cache-control', 'no-cache');                     // the piece behind it can change, or be taken back
  return new Response(out.body, { status: 200, headers });
}
