// The menu. On phones the browser opens and closes it without this script: here it learns how many pieces this device keeps, and closes when nobody needs it any more. And its links learn in which language somebody reads.
import { drafts, tongue } from './account.js';

const menu = document.getElementById('menu'), kept = document.getElementById('kept'), n = drafts.all().length, close = () => menu.hidePopover?.();
if (kept && n) kept.textContent = kept.dataset.say.replace('#', n);
menu.addEventListener('click', e => { if (e.target.closest('[href*="#"]')) close(); });                                      // a place on this very page
menu.addEventListener('focusout', e => { if (e.relatedTarget && !menu.parentNode.contains(e.relatedTarget)) close(); });    // the keyboard has gone past the last link
tongue();
addEventListener('pagehide', close);                                                                                        // or whoever comes back finds it open
