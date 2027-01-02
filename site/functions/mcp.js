// https://asciiflora.com/mcp: a program that posts gets the MCP server, a person with a browser gets the page site/src/mcp/index.html.
import { happened, shared } from '../api/app.js';
import { answer } from '../mcp/server.js';

export const onRequest = ({ request, next, env, waitUntil }) =>
  (request.method === 'GET' || request.method === 'HEAD') && !(request.headers.get('accept') || '').includes('text/event-stream') ? next() : answer(request, id => shared(env.DB, id), (what, lang) => waitUntil(happened(env.DB, what, lang)));
