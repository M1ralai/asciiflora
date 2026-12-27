// A short link, asciiflora.com/p/abc: the page of a shared piece. The page itself asks /api/p/abc for the recipe.
export const onRequest = ({ request, env }) => env.ASSETS.fetch(new Request(new URL('/v/', request.url), { headers: request.headers }));
