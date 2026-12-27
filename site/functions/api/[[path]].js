import app from '../../api/app.js';

export const onRequest = c => app.fetch(c.request, c.env, c);
