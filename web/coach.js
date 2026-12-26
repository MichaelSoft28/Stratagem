// The coach: grades games, names each mistake in plain words, and schedules puzzles. No page code in here.
import { Chess } from 'chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const other = (c) => c === 'w' ? 'b' : 'w';
export const uci = (m) => m.from + m.to + (m.promotion || '');
export const fromUci = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
const DAY = 864e5;

/* Scores are always from White's side, in centipawns. Mate in n is stored as +/-(100000 - n). */
export const mateIn = (s) => Math.abs(s) > 90000 ? 100000 - Math.abs(s) : null;
export function win(s, c = 'w') { const v = c === 'w' ? s : -s; if (Math.abs(v) > 90000) return v > 0 ? 100 : 0; return 100 / (1 + Math.exp(-.00368208 * v)); }

/* What a capture really wins once every recapture has been played. */
export function see(ch, mv) {
  ch.move(mv); let g = (mv.captured ? VAL[mv.captured] : 0) + (mv.promotion ? VAL[mv.promotion] - 1 : 0);
  const re = ch.moves({ verbose: true }).filter((m) => m.to === mv.to && m.captured).sort((a, b) => VAL[a.piece] - VAL[b.piece])[0];
  if (re) g -= Math.max(0, see(ch, re)); ch.undo(); return g;
}
/* The same position with the other side to move, or null when that makes no sense (someone is in check). */
export function flip(fen) {
  const ch = new Chess(fen); if (ch.isCheck()) return null;
  const p = fen.split(' '); p[1] = other(p[1]); p[3] = '-';
  try { return new Chess(p.join(' ')); } catch { return null; }
}
export const captures = (ch, min = 1) => ch.moves({ verbose: true }).filter((m) => m.captured).map((m) => ({ ...m, gain: see(ch, m) })).filter((m) => m.gain >= min).sort((a, b) => b.gain - a.gain);
/* What the side that just moved would do if you did nothing. */
export function threats(fen) {
  const ch = flip(fen); if (!ch) return { mate: null, caps: [] };
  return { mate: ch.moves({ verbose: true }).find((m) => m.san.endsWith('#')) || null, caps: captures(ch) };
}

export function sayMove(m) {
  const end = m.san.endsWith('#') ? ', checkmate' : m.san.endsWith('+') ? ', check' : '';
  if (m.san.startsWith('O-O-O')) return 'Castles queenside' + end;
  if (m.san.startsWith('O-O')) return 'Castles kingside' + end;
  return cap(NAME[m.piece]) + (m.captured ? ' takes ' : ' to ') + m.to + (m.promotion ? ', becomes a ' + NAME[m.promotion] : '') + end;
}
export const sayUci = (fen, u) => { try { return sayMove(new Chess(fen).move(fromUci(u))); } catch { return ''; } };
const mid = (s) => s[0].toLowerCase() + s.slice(1);

export const KINDS = {
  hang: ['Left a piece hanging', 'You moved a piece, or left one, where it could be taken for less than it’s worth.', 'Before you let go of a piece, ask: can they take it there?'],
  free: ['Missed a free piece', 'They left something for you and you played somewhere else.', 'Before every move, check every capture you have.'],
  threat: ['Missed their threat', 'Their last move attacked something and you didn’t deal with it.', 'After every move they make, ask: what does that attack?'],
  mate: ['Allowed a checkmate', 'You left your king where they could finish the game.', 'Look at every check they have before you move.'],
  finish: ['Missed a checkmate', 'You had a forced win on the board and played something else.', 'Look at every check you have before anything else.'],
  drift: ['Walked into a tactic', 'Nothing hung right away, but the next few moves cost you.', 'Look one move further: what will they do after this?'],
};

/* Why was this move bad? a = your move, before/after = fens, best and reply = engine moves. */
export function classify({ before, after, move, best, reply, sBefore, sAfter, me }) {
  const them = other(me), mAfter = mateIn(sAfter), mBefore = mateIn(sBefore), dist = (s, n) => win(s, me) === (n ? 100 : 0);
  const pre = threats(before);
  if (mAfter !== null && dist(sAfter, 0) && mAfter <= 3 && (mAfter === 1 || !(mBefore !== null && dist(sBefore, 0)))) {
    const hit = reply ? reply.slice(2, 4) : new Chess(after).board().flat().find((p) => p && p.type === 'k' && p.color === me).square;
    return { kind: 'mate', sq: hit, seen: pre.mate ? pre.mate.to : null };
  }
  if (mBefore !== null && dist(sBefore, 1) && mBefore <= 3) return { kind: 'finish', sq: best.slice(2, 4), seen: null };
  const pr = new Chess(before), b = pr.moves({ verbose: true }).find((m) => uci(m) === best), take = b && b.captured ? see(pr, b) : 0;
  const post = new Chess(after), r = reply && post.moves({ verbose: true }).find((m) => uci(m) === reply);
  if (r && r.captured) { const g = see(post, r);
    if (g >= 1 && g >= take) { const was = r.to !== move.to && pre.caps.find((c) => c.to === r.to); return { kind: was ? 'threat' : 'hang', sq: r.to, seen: was ? r.to : null, lost: r.captured }; } }
  if (take >= 1) return { kind: 'free', sq: b.to, seen: null, lost: b.captured };
  return { kind: 'drift', sq: move.to, seen: null, them };
}

export const grade = (drop) => drop >= 20 ? 'blunder' : drop >= 10 ? 'mistake' : drop >= 5 ? 'slip' : 'ok';

/* Turn one downloaded game into something the app can keep. Returns null for games it can't use. */
export function intake(raw, user) {
  if (raw.rules !== 'chess' || !raw.pgn) return null;
  const u = user.toLowerCase(), me = raw.white.username.toLowerCase() === u ? 'w' : raw.black.username.toLowerCase() === u ? 'b' : null; if (!me) return null;
  const mine = me === 'w' ? raw.white : raw.black, opp = me === 'w' ? raw.black : raw.white, ch = new Chess();
  try { ch.loadPgn(raw.pgn); } catch { return null; }
  const h = ch.getHeaders(); if (h.SetUp === '1' || h.FEN) return null;
  const moves = ch.history({ verbose: true }).map(uci); if (moves.length < 4) return null;
  const eco = (h.ECOUrl || raw.eco || '').split('/openings/')[1] || '';
  const how = mine.result === 'win' ? opp.result : mine.result;
  return { id: raw.url, at: raw.end_time * 1000, cls: raw.time_class, rated: raw.rated !== false, me, rating: mine.rating, opp: opp.username, oppRating: opp.rating, result: mine.result === 'win' ? 'win' : opp.result === 'win' ? 'loss' : 'draw', how, opening: eco.replace(/-\d.*$/, '').replace(/\.\.\..*$/, '').split('-').slice(0, 4).join(' ') || 'Unnamed opening', moves };
}
export const HOW = { checkmated: 'checkmate', resigned: 'resignation', timeout: 'time', abandoned: 'leaving early', stalemate: 'stalemate', repetition: 'repetition', agreed: 'agreement', insufficient: 'too few pieces', timevsinsufficient: 'time', '50move': 'the fifty-move rule' };

export function positions(g) { const ch = new Chess(), out = [{ fen: ch.fen(), move: null }]; for (const u of g.moves) { const m = ch.move(fromUci(u)); out.push({ fen: ch.fen(), move: m }); } return out; }

/* ask(fen) -> {s, best, pv}. Fills in g.ev, g.best, g.moments and g.loose. */
export async function analyse(g, ask, tick = () => {}) {
  const pos = positions(g), ev = [], best = [];
  for (let i = 0; i < pos.length; i++) {
    const ch = new Chess(pos[i].fen);
    if (ch.isCheckmate()) { ev.push(ch.turn() === 'w' ? -100000 : 100000); best.push(null); }
    else if (ch.isDraw()) { ev.push(0); best.push(null); }
    else { const r = await ask(pos[i].fen); ev.push(r.s); best.push(r.best); }
    tick(i / pos.length);
  }
  g.ev = ev; g.best = best; g.moments = []; g.loose = [];
  for (let i = 0; i < g.moves.length; i++) {
    if (pos[i + 1].move.color !== g.me) continue;
    const free = captures(new Chess(pos[i].fen), 3); if (free.length) g.loose.push([i, [...new Set(free.map((m) => m.to))]]);
    let drop = win(ev[i], g.me) - win(ev[i + 1], g.me);
    if (mateIn(ev[i + 1]) === 1 && win(ev[i + 1], g.me) === 0 && !(mateIn(ev[i]) !== null && mateIn(ev[i]) <= 2)) drop = Math.max(drop, 20); // walking into mate next move always counts
    if (drop < 10 || g.moves[i] === best[i]) continue;
    const c = classify({ before: pos[i].fen, after: pos[i + 1].fen, move: pos[i + 1].move, best: best[i], reply: best[i + 1], sBefore: ev[i], sAfter: ev[i + 1], me: g.me });
    g.moments.push({ ply: i + 1, drop: Math.round(drop), kind: c.kind, sq: c.sq, seen: c.seen, lost: c.lost || null });
  }
  g.done = true; return g;
}
export const clean = (g) => !g.moments.some((m) => m.drop >= 20);
export const worst = (g) => g.moments.reduce((a, m) => !a || m.drop > a.drop ? m : a, null);

/* Up to three puzzles a game: only real blunders, and only where the game was still worth saving. */
export function puzzlesFrom(g, now = Date.now()) {
  const pos = positions(g);
  return g.moments.filter((m) => m.drop >= 20 && win(g.ev[m.ply - 1], g.me) >= 20).sort((a, b) => b.drop - a.drop).slice(0, 3).map((m) => ({
    id: g.id + '#' + m.ply, game: g.id, ply: m.ply, kind: m.kind, sq: m.sq, seen: m.seen, fen: pos[m.ply - 1].fen, prev: m.ply > 1 ? g.moves[m.ply - 2] : null, prevFen: m.ply > 1 ? pos[m.ply - 2].fen : null, played: g.moves[m.ply - 1], best: g.best[m.ply - 1], me: g.me, opp: g.opp, at: g.at, box: 0, due: now, tries: 0, right: 0 }));
}
export const GAPS = [1, 3, 7, 16, 35];
export function review(p, ok, now = Date.now()) {
  p.tries++; if (ok) { p.right++; p.box = Math.min(p.box + 1, GAPS.length); } else p.box = 0;
  const d = ok ? GAPS[p.box - 1] : 1, t = new Date(now + d * DAY); t.setHours(4, 0, 0, 0); p.due = t.getTime(); return d;
}
export const due = (ps, now = Date.now()) => ps.filter((p) => p.due <= now).sort((a, b) => a.due - b.due || b.at - a.at);

/* The words beside the board in Replay. */
export function explain(g, pos, i) {
  if (!i) return { title: 'Opening position', tag: '', bad: false, text: 'Press play, or drag the line to move through the game.' };
  const m = pos[i].move, mine = m.color === g.me, mo = g.moments.find((x) => x.ply === i), drop = win(g.ev[i - 1], m.color) - win(g.ev[i], m.color), best = g.best[i - 1];
  const title = mine ? 'You: ' + mid(sayMove(m)) : 'They: ' + mid(sayMove(m)), over = m.san.endsWith('#');
  if (over) return { title, tag: 'Checkmate', bad: !mine, text: mine ? 'That’s the game. Nothing can block it, take it, or run.' : 'Your king has nowhere to go. Step back a few moves to see where it was still fixable.' };
  if (mine && mo) { const was = NAME[mo.lost] || 'piece', fix = best ? ' Better was ' + mid(sayUci(pos[i - 1].fen, best)) + '.' : '';
    const t = { hang: `This leaves your ${was} on ${mo.sq} where they can take it and come out ahead.`, threat: `Their last move attacked your ${was} on ${mo.sq}, and it’s still sitting there.`, free: `Their ${was} on ${mo.sq} was free to take.`, mate: mateIn(g.ev[i]) === 1 ? `Now they have checkmate next move, on ${mo.sq}.` : `Now they can force checkmate in ${mateIn(g.ev[i])}.`, finish: mateIn(g.ev[i - 1]) === 1 ? 'You had checkmate in one move here.' : `You had checkmate in ${mateIn(g.ev[i - 1])} here.`, drift: 'Nothing falls right away, but it gives them a strong next move.' }[mo.kind];
    return { title, tag: mo.drop >= 20 ? KINDS[mo.kind][0] : 'A small mistake', bad: mo.drop >= 20, text: t + fix }; }
  if (mine) { const b = g.moves[i - 1] === best, val = m.captured ? cap(NAME[m.captured]) + ' in hand. ' : '';
    return { title, tag: b ? 'Best move' : drop >= 5 ? 'Fine, but there was better' : 'Good', bad: false, text: b ? val + 'Exactly what the engine would play.' : drop >= 5 ? val + 'A stronger choice was ' + mid(sayUci(pos[i - 1].fen, best)) + '.' : val + (m.san.startsWith('O-O') ? 'Your king is tucked away and your rook joins in.' : 'Nothing is left hanging and nothing is lost.') }; }
  const t = threats(pos[i].fen), ch = new Chess(pos[i].fen), gift = drop >= 15 && captures(ch, 2)[0];
  if (ch.isCheck()) return { title, tag: 'You’re in check', bad: false, text: 'Move the king, block it, or take the piece that’s checking you.' };
  if (t.mate) return { title, tag: 'Watch out', bad: true, text: `They’re threatening checkmate on ${t.mate.to}. Stop that before anything else.` };
  if (gift) return { title, tag: 'A gift', bad: false, text: `Their ${NAME[gift.captured]} on ${gift.to} can be taken. Did you see it?` };
  if (t.caps[0]) return { title, tag: 'A threat', bad: false, text: `They want your ${NAME[t.caps[0].captured]} on ${t.caps[0].to}.` };
  return { title, tag: drop >= 15 ? 'Their mistake' : '', bad: false, text: drop >= 15 ? 'That was a slip. You have a strong answer here.' : 'No immediate threat. Your turn to build.' };
}

/* Habits over the last n analysed games, compared with the n before. */
export function habits(games, n = 20) {
  const list = games.filter((g) => g.done).sort((a, b) => b.at - a.at), now = list.slice(0, n), old = list.slice(n, 2 * n);
  return Object.keys(KINDS).map((k) => { const pick = (gs) => gs.flatMap((g) => g.moments.filter((m) => m.kind === k && m.drop >= 20).map((m) => ({ g, m }))), a = pick(now), b = pick(old), sq = {};
    a.forEach(({ m }) => sq[m.sq] = (sq[m.sq] || 0) + 1);
    return { kind: k, n: a.length, per: now.length ? a.length / now.length : 0, was: old.length >= 5 ? b.length / old.length : null, sq, hits: a }; }).sort((a, b) => b.n - a.n);
}
export function openings(games) {
  const o = {}; for (const g of games) { const k = g.me + g.opening, r = o[k] ||= { me: g.me, name: g.opening, n: 0, w: 0, l: 0 }; r.n++; if (g.result === 'win') r.w++; if (g.result === 'loss') r.l++; }
  return Object.values(o).sort((a, b) => b.n - a.n);
}

/* Lone-king practice positions: the engine defends, you finish. */
export const DRILLS = { rr: ['Two rooks', ['r', 'r']], q: ['King and queen', ['q']], r: ['King and rook', ['r']] };
export function drillFen(type, rnd = Math.random) {
  for (;;) { const ch = new Chess(); ch.clear(); const put = (t, c) => { for (;;) { const s = 'abcdefgh'[rnd() * 8 | 0] + (1 + (rnd() * 8 | 0)); if (!ch.get(s)) { ch.put({ type: t, color: c }, s); return s; } } };
    const k = put('k', 'b'), w = put('k', 'w'); if (!/[c-f][3-6]/.test(k)) continue; if (Math.max(Math.abs(k.charCodeAt(0) - w.charCodeAt(0)), Math.abs(k[1] - w[1])) < 3) continue;
    DRILLS[type][1].forEach((t) => put(t, 'w')); const f = ch.fen().split(' ')[0]; let a, b; try { a = new Chess(f + ' w - - 0 1'); b = new Chess(f + ' b - - 0 1'); } catch { continue; }
    if (b.isCheck() || b.isGameOver() || b.moves({ verbose: true }).some((m) => m.captured)) continue; return a.fen(); }
}

export const RANKS = [
  { k: 'n', name: 'Pawn', to: 'Knight', need: 10, text: 'Stop giving pieces away. Play 10 clean games out of your last 20, with no big blunders.', got: (s) => s.clean },
  { k: 'b', name: 'Knight', to: 'Bishop', need: 25, text: 'See the threat first. Name what their last move attacked 25 times in a row.', got: (s) => s.threatBest },
  { k: 'r', name: 'Bishop', to: 'Rook', need: 15, text: 'Learn to finish. Win five times each with two rooks, a queen, and a single rook.', got: (s) => ['rr', 'q', 'r'].reduce((a, k) => a + Math.min(5, s.finish[k] || 0), 0) },
  { k: 'q', name: 'Rook', to: 'Queen', need: 40, text: 'Fix your own mistakes for good. Solve 40 of your puzzles after they’ve come back at least once.', got: (s) => s.fixed },
  { k: 'k', name: 'Queen', to: 'King', need: 800, text: 'Put it together in real games and reach a rating of 800.', got: (s) => s.rating },
];

/* Opponents. slip = how often it plays without looking; deep = how far it looks when it does. */
export const LEVELS = [
  { name: 'Pawn', slip: .55, deep: 2, text: 'Just learning. It leaves pieces hanging and misses yours, so practice grabbing what’s free.' },
  { name: 'Knight', slip: .32, deep: 3, text: 'Sees simple captures but still slips a few times a game.' },
  { name: 'Bishop', slip: .16, deep: 5, text: 'Punishes most hanging pieces. You’ll need to check every move.' },
  { name: 'Rook', slip: .05, deep: 8, text: 'Solid. It rarely gives anything away for free.' },
  { name: 'Queen', slip: 0, deep: 14, text: 'The engine at full focus. Nobody beats this one, so play it to see how it squeezes.' },
];
export async function reply(fen, lvl, ask, rnd = Math.random) {
  const L = LEVELS[lvl], ms = new Chess(fen).moves({ verbose: true });
  if (rnd() < L.slip) { const calm = ms.filter((m) => m.piece !== 'k' || m.san.startsWith('O-O')), from = calm.length ? calm : ms; return uci(from[rnd() * from.length | 0]); }
  return (await ask(fen, L.deep, 400000)).best;
}
