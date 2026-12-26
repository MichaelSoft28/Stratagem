// Backup files come from outside, so nothing in one is trusted. This rebuilds the progress from scratch,
// field by field, and leaves out anything that isn't a real game, a legal move or a sensible number.
import { Chess } from 'chess.js';
import { KINDS, HOW, DRILLS, GAPS, LEVELS, uci, fromUci } from './coach.js';

export const MAX_FILE = 20e6;
const MAX_GAMES = 5000, MAX_MOVES = 600;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const list = (x, n) => Array.isArray(x) ? x.slice(0, n) : [];
const num = (x, lo, hi, or = 0) => typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or;
const int = (x, lo, hi, or = 0) => Math.round(num(x, lo, hi, or));
const text = (x, n, or = '') => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, n) : or;
const one = (x, ok, or) => ok.includes(x) ? x : or;
const square = (x) => typeof x === 'string' && /^[a-h][1-8]$/.test(x) ? x : null;
const move = (x) => typeof x === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x) ? x : null;
const time = (x, or = 0) => num(x, 0, 8e14, or);
const legal = (fen, u) => { try { return !!new Chess(fen).move(fromUci(u)); } catch { return false; } };

/* Plays the moves on a real board. Returns the position after each one, or null if any move is illegal. */
function replay(moves) {
  if (!Array.isArray(moves) || moves.length > MAX_MOVES) return null;
  const ch = new Chess(), fens = [ch.fen()], out = [];
  try { for (const u of moves) { if (!move(u)) return null; out.push(uci(ch.move(fromUci(u)))); fens.push(ch.fen()); } } catch { return null; }
  return { moves: out, fens };
}

function game(g, ids) {
  if (!isObj(g)) return null;
  const id = text(g.id, 200), r = replay(g.moves), me = one(g.me, ['w', 'b'], null);
  if (!id || ids.has(id) || !r || r.moves.length < 4 || !me) return null; ids.add(id);
  const n = r.moves.length, out = { id, at: time(g.at), cls: one(g.cls, ['bullet', 'blitz', 'rapid', 'daily', 'practice'], 'rapid'), rated: g.rated !== false, me, rating: int(g.rating, 0, 5000), opp: text(g.opp, 60, 'Unknown') || 'Unknown', oppRating: int(g.oppRating, 0, 5000), result: one(g.result, ['win', 'loss', 'draw'], 'draw'), how: Object.hasOwn(HOW, g.how) ? g.how : 'agreed', opening: text(g.opening, 80, 'Unnamed opening') || 'Unnamed opening', moves: r.moves };
  // Engine notes are only kept when they fit the game exactly. Otherwise the app just reads the game again.
  const whole = g.done === true && Array.isArray(g.ev) && g.ev.length === n + 1 && g.ev.every((v) => Number.isFinite(v)) && Array.isArray(g.best) && g.best.length === n + 1 && Array.isArray(g.moments);
  if (!whole) return { game: out, fens: r.fens };
  out.ev = g.ev.map((v) => num(v, -100000, 100000)); out.best = g.best.map((u, i) => move(u) && legal(r.fens[i], u) ? u : null);
  out.moments = list(g.moments, n).filter((m) => isObj(m) && Object.hasOwn(KINDS, m.kind) && square(m.sq) && Number.isInteger(m.ply) && m.ply >= 1 && m.ply <= n).map((m) => ({ ply: m.ply, drop: int(m.drop, 0, 100), kind: m.kind, sq: m.sq, seen: square(m.seen), lost: one(m.lost, ['p', 'n', 'b', 'r', 'q'], null) }));
  out.loose = list(g.loose, n).filter((l) => Array.isArray(l) && Number.isInteger(l[0]) && l[0] >= 0 && l[0] < n && Array.isArray(l[1])).map((l) => [l[0], l[1].filter(square).slice(0, 32)]).filter((l) => l[1].length);
  out.done = true; return { game: out, fens: r.fens };
}

/* A puzzle has to point at a game in the same file, and its positions are rebuilt from that game. */
function puzzle(p, games, ids) {
  if (!isObj(p) || typeof p.game !== 'string') return null;
  const hit = games.get(p.game); if (!hit) return null; const { game: g, fens } = hit, n = p.ply;
  if (!Number.isInteger(n) || n < 1 || n > g.moves.length || !Object.hasOwn(KINDS, p.kind)) return null;
  const id = g.id + '#' + n, fen = fens[n - 1], best = move(p.best);
  if (ids.has(id) || fen.split(' ')[1] !== g.me || !best || !legal(fen, best)) return null;
  const seen = square(p.seen), at = seen && new Chess(fen).get(seen); ids.add(id);
  return { id, game: g.id, ply: n, kind: p.kind, sq: square(p.sq) || best.slice(2, 4), seen: at && at.color === g.me || seen && p.kind === 'mate' ? seen : null, fen, prev: n > 1 ? g.moves[n - 2] : null, prevFen: n > 1 ? fens[n - 2] : null, played: g.moves[n - 1], best, me: g.me, opp: g.opp, at: g.at, box: int(p.box, 0, GAPS.length), due: time(p.due), tries: int(p.tries, 0, 1e6), right: int(p.right, 0, 1e6) };
}

/* Returns clean progress, or null when the file isn't a Stratagem copy at all. */
export function tidy(d, looks = ['day', 'night', 'gilded', 'silk']) {
  if (!isObj(d) || d.v !== 1 || !Array.isArray(d.games) || !Array.isArray(d.puzzles)) return null;
  const ids = new Set(), kept = new Map(); for (const raw of list(d.games, MAX_GAMES)) { const g = game(raw, ids); if (g) kept.set(g.game.id, g); }
  if (d.games.length && !kept.size) return null;
  const pids = new Set(), puzzles = list(d.puzzles, MAX_GAMES * 3).map((p) => puzzle(p, kept, pids)).filter(Boolean), days = {};
  if (isObj(d.days)) for (const [k, v] of Object.entries(d.days).slice(-4000)) if (/^\d{4}-\d{2}-\d{2}$/.test(k)) days[k] = int(v, 0, 1e5);
  const out = { v: 1, user: typeof d.user === 'string' && /^[\w-]{2,40}$/.test(d.user) ? d.user : '', look: one(d.look, looks, 'day'), daylight: 1, sound: d.sound !== false, high: d.high === true, coach: d.coach !== false, guest: d.guest === true,
    games: [...kept.values()].map((g) => g.game), puzzles, days, sprintBest: int(d.sprintBest, 0, 1000), finish: {}, threatRun: int(d.threatRun, 0, 1e6), threatBest: int(d.threatBest, 0, 1e6), lastPull: Math.min(time(d.lastPull), Date.now()), rev: int(d.rev, 0, 1e12) };
  for (const k of Object.keys(DRILLS)) if (isObj(d.finish) && Object.hasOwn(d.finish, k)) out.finish[k] = int(d.finish[k], 0, 1e6);
  if (isObj(d.pick)) out.pick = { lvl: int(d.pick.lvl, 0, LEVELS.length - 1), me: one(d.pick.me, ['w', 'b', 'r'], 'w') };
  const p = isObj(d.play) && replay(d.play.moves); if (p) out.play = { moves: p.moves, lvl: int(d.play.lvl, 0, LEVELS.length - 1), me: one(d.play.me, ['w', 'b'], 'w'), at: time(d.play.at) };
  return out;
}
