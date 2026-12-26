// Stratagem: a small local server. No installs, only Node. It serves the app, keeps your progress in data/, and fetches your public games from chess.com.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFile } from 'node:child_process';
const ROOT = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(ROOT, 'web'), DATA = process.env.STRATAGEM_DATA || path.join(ROOT, 'data'), FILE = path.join(DATA, 'state.json');
const PORT = +process.env.PORT || 5204, API = process.env.CHESSCOM || 'https://api.chess.com';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };
// Sent with every answer. The page has the same Content-Security-Policy built in, for when it runs as a website.
const SAFE = { 'content-security-policy': "frame-ancestors 'none'", 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
class Oops extends Error { constructor(code, msg) { super(msg); this.code = code; } }

async function chesscom(p) {
  for (let i = 0; ; i++) {
    let r; try { r = await fetch(API + p, { headers: { 'user-agent': 'Stratagem/1.0 (personal chess trainer)', accept: 'application/json' }, signal: AbortSignal.timeout(20000) }); } catch { throw new Oops(502, 'Couldn’t reach chess.com. Check your internet and try again.'); }
    if (r.status === 429 && i < 3) { await wait(2000 * (i + 1)); continue; }
    if (r.status === 404) throw new Oops(404, 'Chess.com doesn’t have a player with that name.');
    if (r.status === 429) throw new Oops(503, 'Chess.com asked us to slow down. Try again in a minute.');
    if (!r.ok) throw new Oops(502, 'Chess.com answered with an error (' + r.status + '). Try again in a minute.');
    return r.json();
  }
}
async function pull(user, want) { // newest months first, one request at a time
  const months = (await chesscom(`/pub/player/${user}/games/archives`)).archives || [], games = [];
  for (const m of months.reverse().slice(0, 12)) { const t = /\/games\/(\d{4})\/(\d{2})$/.exec(m); if (!t) continue; const g = (await chesscom(`/pub/player/${user}/games/${t[1]}/${t[2]}`)).games || []; games.push(...g.reverse()); if (games.filter((x) => x.rules === 'chess').length >= want) break; }
  return games.filter((x) => x.rules === 'chess').slice(0, want);
}
function load() { for (const f of [FILE, FILE + '.bak']) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { console.log('Could not read', f, e.message); try { fs.copyFileSync(f, f + '.broken-' + Date.now()); } catch {} } } } return {}; }
async function save(text) {
  const o = JSON.parse(text); if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Oops(400, 'That isn’t progress.'); fs.mkdirSync(DATA, { recursive: true }); const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, text);
  if (fs.existsSync(FILE)) fs.copyFileSync(FILE, FILE + '.bak');
  for (let i = 0; ; i++) { try { return fs.renameSync(tmp, FILE); } catch (e) { if (i > 8) throw e; await wait(60); } } // Windows can hold a file for a moment
}
const body = (req) => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > 40e6) { no(new Oops(413, 'Too big')); req.destroy(); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); req.on('error', no); });
function shortcut() { return new Promise((ok, no) => {
  if (process.platform !== 'win32') return no(new Oops(400, 'Desktop icons only work on Windows.'));
  const ps = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'Stratagem.lnk'));$s.TargetPath=\"$env:WINDIR\\System32\\wscript.exe\";$s.Arguments='\"'+$env:STRAT_VBS+'\"';$s.IconLocation=$env:STRAT_ICO;$s.WorkingDirectory=$env:STRAT_DIR;$s.Save()";
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 20000, env: { ...process.env, STRAT_VBS: path.join(ROOT, 'Start Stratagem.vbs'), STRAT_ICO: path.join(ROOT, 'windows', 'stratagem.ico'), STRAT_DIR: ROOT } }, (e) => e ? no(new Oops(500, 'Windows wouldn’t make the icon.')) : ok()); }); }

const hosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
http.createServer({ requestTimeout: 60e3, headersTimeout: 15e3 }, async (req, res) => {
  for (const [k, v] of Object.entries(SAFE)) res.setHeader(k, v);
  try {
    if (!hosts.has(req.headers.host)) throw new Oops(403, 'No'); // only this computer
    if (req.method !== 'GET' && (!req.headers.origin || ![...hosts].some((h) => req.headers.origin === 'http://' + h))) throw new Oops(403, 'No'); // no other website may write here
    if (req.method !== 'GET' && !/^application\/json\b/.test(req.headers['content-type'] || '')) throw new Oops(415, 'Send JSON.');
    if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']) && req.url.startsWith('/api/')) throw new Oops(403, 'No'); // or read it
    const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname);
    if (p === '/api/ping') return json(res, 200, { app: 'stratagem' });
    if (p === '/api/state' && req.method === 'GET') return json(res, 200, load());
    if (p === '/api/state' && req.method === 'PUT') { await save(await body(req)); return json(res, 200, { ok: true }); }
    if (p === '/api/games') { const user = (u.searchParams.get('user') || '').toLowerCase(); if (!/^[a-z0-9_-]{2,40}$/.test(user)) throw new Oops(400, 'That doesn’t look like a chess.com username.'); return json(res, 200, { games: await pull(user, Math.min(100, +u.searchParams.get('n') || 40)) }); }
    if (p === '/api/shortcut' && req.method === 'POST') { await shortcut(); return json(res, 200, { ok: true }); }
    if (req.method !== 'GET' || p.startsWith('/api/')) throw new Oops(404, 'Not found');
    const f = path.join(WEB, p === '/' ? 'index.html' : p); if (!f.startsWith(WEB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) throw new Oops(404, 'Not found');
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); fs.createReadStream(f).pipe(res);
  } catch (e) { if (!res.headersSent) json(res, e instanceof URIError || e instanceof SyntaxError ? 400 : e.code > 0 ? e.code : 500, { error: e instanceof Oops ? e.message : 'Something went wrong.' }); if (!(e instanceof Oops)) console.log(new Date().toISOString(), e); }
}).listen(PORT, '127.0.0.1', () => console.log('Stratagem is running: http://127.0.0.1:' + PORT));
