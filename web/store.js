// Where progress lives and where games come from.
// As a website: progress stays in this browser, and games come straight from chess.com's public API.
// On your own computer (node serve.js): progress is a file in data/, and the small server fetches the games.
const home = ['127.0.0.1', 'localhost'].includes(location.hostname);
export const local = home && await fetch('/api/ping').then((r) => r.json()).then((j) => j.app === 'stratagem', () => false);
export class Oops extends Error {}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- progress ---------- */
let db; const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('stratagem', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); });
const kv = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
export async function load() {
  if (!local) return (await kv('readonly', (s) => s.get('state'))) || {};
  const r = await fetch('/api/state'); if (!r.ok) throw new Error('load'); return r.json();
}
export async function save(state) {
  if (!local) { await kv('readwrite', (s) => s.put(JSON.parse(JSON.stringify(state)), 'state')); navigator.storage?.persist?.().catch(() => {}); return; }
  const body = JSON.stringify(state), r = await fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body, keepalive: body.length < 6e4 }); if (!r.ok) throw new Error('save');
}

/* ---------- games ---------- */
const NONE = 'Chess.com doesn’t have a player with that name. Check the spelling.', NET = 'Couldn’t reach chess.com. Check your internet and try again.';
async function chesscom(path) { // chess.com sometimes drops a request for no reason, so try a few times before giving up
  for (let i = 0; ; i++) {
    let r = null; try { r = await fetch('https://api.chess.com/pub/player/' + path, { signal: AbortSignal.timeout(20000) }); } catch { if (i >= 3 || navigator.onLine === false) throw new Oops(NET); }
    if (r?.ok) return r.json(); if (r?.status === 404) throw new Oops(NONE); if (r?.status === 410) throw new Oops('Chess.com has no games for that account.');
    if (i >= 3) throw new Oops(r?.status === 429 ? 'Chess.com is busy. Try again in a minute.' : 'Chess.com isn’t answering properly. Try again in a minute.');
    await wait(900 * (i + 1));
  }
}
export async function games(user, want = 40) { // newest months first, one request at a time
  user = user.toLowerCase();
  if (local) { const r = await fetch(`/api/games?user=${encodeURIComponent(user)}&n=${want}`).catch(() => { throw new Oops('Stratagem isn’t running. Close this window and open it again.'); }), j = await r.json(); if (!r.ok) throw new Oops(j.error); return j.games; }
  const months = (await chesscom(user + '/games/archives')).archives || [], out = [];
  for (const m of months.reverse().slice(0, 12)) { const t = /\/games\/(\d{4}\/\d{2})$/.exec(m); if (!t) continue; out.push(...((await chesscom(`${user}/games/${t[1]}`)).games || []).filter((g) => g.rules === 'chess').reverse()); if (out.length >= want) break; }
  return out.slice(0, want);
}
