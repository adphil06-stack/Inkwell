// Notes what the app was doing, on this device only. If iPadOS shuts the app down unexpectedly, the next start
// knows where it happened (Settings shows it), and index.html offers a recovery screen if it can't get past opening.
const put = (k, v) => { try { localStorage.setItem('inkwell.' + k, v); } catch {} };
const get = k => { try { return localStorage.getItem('inkwell.' + k); } catch { return null; } };

export function bootOK() { put('boot', '0'); }
export function doing(what) { put('doing', JSON.stringify({ what, at: Date.now() })); }
const closed = () => { put('doing', ''); bootOK(); };   // put away normally

const last = get('doing');
if (last) put('crash', last);                 // the last visit never closed properly
doing('opening the library');
window.addEventListener('pagehide', closed);
document.addEventListener('visibilitychange', () => { if (document.hidden) closed(); else doing(now); });
let now = 'in the library';
export function nowIn(what) { now = what; doing(what); }
export function lastCrash() { try { return JSON.parse(get('crash')); } catch { return null; } }
