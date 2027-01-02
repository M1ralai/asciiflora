// Tells the site that something was made, opened or taken away: what, and in which language of the page. Nothing about the piece and nothing about who it was (WHAT in site/api/app.js).
// A beacon still goes out when the page is left in the same moment. Whether it arrives changes nothing for the visitor.
export const did = what => { try { navigator.sendBeacon('/api/did', JSON.stringify({ what, lang: document.documentElement.lang })); } catch { /* then it is not counted */ } };
