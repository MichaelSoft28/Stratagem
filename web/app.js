import { Chess } from 'chess.js';
import * as S from './scene.js';
import * as C from './coach.js';
import { Engine } from './uci.js';
import * as Store from './store.js';
import { tidy, MAX_FILE } from './tidy.js';

const $ = (i) => document.getElementById(i), DAY = 864e5, me2 = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const today = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const DEMO = location.hash === '#demo'; // sample games: nothing is saved
const DB = { v: 1, user: '', look: 'day', sound: true, high: false, games: [], puzzles: [], days: {}, sprintBest: 0, finish: {}, threatRun: 0, threatBest: 0, lastPull: 0 };
const el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
const words = (t) => matchMedia('(pointer:coarse)').matches ? t.replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap').replace('press Get', 'tap Get') : t;
const lower = (s) => s[0].toLowerCase() + s.slice(1);

/* ---------- saving ---------- */
let saveT = 0, saving = false, dirty = false;
let loaded = false; function save() { if (!loaded) return; dirty = true; clearTimeout(saveT); saveT = setTimeout(flush, 400); }
async function flush() { if (saving || !dirty) return; saving = true; dirty = false; DB.rev = (DB.rev || 0) + 1; try { await Store.save(DB); } catch { dirty = true; toast(Store.local ? 'Couldn’t save. Is Stratagem still running?' : 'Couldn’t save. Your browser may be out of space or in private mode.'); setTimeout(save, 8000); } saving = false; if (dirty) save(); }
addEventListener('pagehide', () => { if (dirty && loaded) { dirty = false; DB.rev = (DB.rev || 0) + 1; Store.save(DB).catch(() => {}); } });
let toastT; function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 4200); }
const trained = () => { const d = today(); DB.days[d] = (DB.days[d] || 0) + 1; save(); };
function streak() { let n = 0, d = new Date(); d.setHours(12); if (!DB.days[today(d)]) d = new Date(d - DAY); while (DB.days[today(d)]) { n++; d = new Date(d - DAY); } return n; }

/* ---------- sound: a small wooden knock, made on the spot ---------- */
let ac; function knock(v = 1) { if (!DB.sound || !navigator.userActivation?.hasBeenActive) return; ac ||= new AudioContext(); const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(230 + Math.random() * 40, t); o.frequency.exponentialRampToValueAtTime(85, t + .07); g.gain.setValueAtTime(.16 * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .13); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .14); }
let knockAt = 0; S.onLand(() => { const n = performance.now(); if (n - knockAt > 70) { knockAt = n; knock(); } });

/* ---------- engine: two for reading games, one always free for you ---------- */
const engine = () => { const w = new Worker('vendor/stockfish/stockfish-19-lite-single.js'), e = new Engine((s) => w.postMessage(s)); w.onmessage = (m) => e.line(m.data); w.onerror = () => toast('The chess engine didn’t load. Close Stratagem and open it again.'); return e; };
const light = matchMedia('(pointer:coarse)').matches || (navigator.hardwareConcurrency || 4) < 6; // go easier on phones and small laptops
let live, readers; const ask = (fen, d = 14, n = 400000) => (live ||= engine()).ask(fen, d, n);
async function judge(fen) { const c = new Chess(fen); if (c.isCheckmate()) return { s: c.turn() === 'w' ? -100000 : 100000, best: null }; if (c.isDraw()) return { s: 0, best: null }; return ask(fen); }

/* ---------- getting games ---------- */
const done = () => DB.games.filter((g) => g.done).sort((a, b) => b.at - a.at);
const real = () => DB.games.filter((g) => g.cls !== 'practice'), last20 = () => done().filter((g) => g.cls !== 'practice').slice(0, 20);
let pulling = false;
const pullText = (t) => { $('pull').textContent = t || (DEMO ? 'Use my own games' : DB.user ? 'Get my games' : 'Connect chess.com'); $('pull').disabled = !!t; };
async function pull(quiet) {
  if (DEMO) { location.hash = ''; return location.reload(); } if (!DB.user) return go('setup');
  if (pulling) return; pulling = true; pullText('Checking chess.com');
  try {
    const raws = await Store.games(DB.user);
    const have = new Set(DB.games.map((g) => g.id)); let fresh = 0; for (const raw of raws) { if (have.has(raw.url)) continue; const g = C.intake(raw, DB.user); if (g) { DB.games.push(g); fresh++; } }
    DB.lastPull = Date.now(); save(); pulling = false; pullText();
    if (!real().length) { toast('No standard games found for ' + DB.user + ' yet.'); if (now === 'home') home(); return true; }
    if (!fresh && !quiet) toast('You’re up to date.'); read(fresh); return true;
  } catch (e) { pulling = false; pullText(); if (now === 'setup') throw e; toast(e.message); return false; }
}
let reading = false;
async function read(fresh) {
  if (reading) return; const todo = DB.games.filter((g) => !g.done).sort((a, b) => b.at - a.at); if (!todo.length) return; reading = true; readers ||= light ? [engine()] : [engine(), engine()];
  if (todo.length > 3) toast('Reading your games. You can look around while it works.');
  let n = 0, made = 0; const total = todo.length, show = () => pullText(`Reading game ${Math.min(n + 1, total)} of ${total}`); show();
  await Promise.all(readers.map(async (e) => { let g; while ((g = todo.shift())) { try { await C.analyse(g, (f) => e.ask(f, ...(light ? [12, 90000] : [14, 200000]))); const ps = C.puzzlesFrom(g).filter((p) => !DB.puzzles.some((q) => q.id === p.id)); DB.puzzles.push(...ps); made += ps.length; } catch (x) { console.error(x); g.done = true; g.ev ||= []; g.best ||= []; g.moments = []; g.loose = []; g.bad = true; DB.games = DB.games.filter((y) => y !== g); }
    n++; if (n < total) show(); save(); if (now === 'home' && (n === 1 || n === total || n % 5 === 0)) home(n > 1); if (now === 'train' && T.empty) train(); } }));
  reading = false; pullText(); toast(`${me2(total, 'game')} read. ${me2(made, 'new puzzle')}.`); if (DB.games.some((g) => !g.done)) read();
}

/* ---------- moving between screens ---------- */
let now = '', timers = []; const later = (f, ms) => timers.push(setTimeout(f, S.calm.matches ? Math.min(ms, 400) : ms)); const stop = () => timers.splice(0).forEach(clearTimeout);
let side = 'w', B = null;
const lookAt = (d) => (S.reserve(now === 'replay' ? 365 : now === 'play' && !$('ylv').hidden ? 385 : 310), S.setSide(side), S.shoot(S.shots.view(DB.high ? 'high' : 'board', side), d));
function clear() { S.select(null); S.setMark(null); S.setBeams(); S.setLast(); S.setDanger(0); B = null; }
function go(n, arg) {
  const old = now && $(now); stop(); endSprint(); clear(); S.setTowers({}); playing = false; const same = n === now; now = n; document.body.dataset.now = n;
  document.querySelectorAll('nav [data-go]').forEach((b) => b.dataset.go === n ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (old && !same) { old.classList.remove('in'); setTimeout(() => old.id !== now && old.classList.remove('on'), S.calm.matches ? 0 : 450); }
  if (n === 'replay' || n === 'train' || n === 'play'); else document.body.removeAttribute('data-stack'); $('nav').hidden = $('pull').hidden = $('prefsBtn').hidden = n === 'setup'; $('boardCtl').hidden = n !== 'replay' && n !== 'train' && n !== 'play'; S.setSide(n === 'habits' ? 'w' : null); S.setCalm(n === 'replay' || n === 'train' || n === 'play');
  $(n).classList.add('on'); void $(n).offsetWidth; $(n).classList.add('in'); ({ setup, home, replay: openReplay, play: openPlay, train, habits: openHabits, path: openPath })[n](arg);
}

function setup() { S.setBoard('r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b', { wave: .025, dur: 1.5, arc: .9 }); S.setDanger(.25, 'f7'); S.shoot(S.shots.king('e8', 'b'), 2.6); $('user').value = DB.user || ''; $('setupMsg').textContent = ''; $('justplay').textContent = DB.user || DB.guest ? 'Back' : 'Just play'; $('sample').hidden = document.querySelector('.or').hidden = !!DB.user; if (!matchMedia('(pointer:coarse)').matches) setTimeout(() => now === 'setup' && $('user').focus({ preventScroll: true }), 900); }
$('justplay').onclick = () => { if (DB.user) return go('home'); const first = !DB.guest; DB.guest = true; save(); pullText(); go(first ? 'play' : 'home'); };
$('sample').onclick = () => { location.hash = '#demo'; location.reload(); };
$('setupForm').onsubmit = async (e) => { e.preventDefault(); const u = $('user').value.trim().replace(/^@/, ''); $('setupMsg').textContent = ''; if (!/^[\w-]{2,40}$/.test(u)) { $('setupMsg').textContent = 'Type the username you use on chess.com.'; return; }
  const was = { user: DB.user, games: DB.games, puzzles: DB.puzzles }; if (u.toLowerCase() !== DB.user.toLowerCase()) { DB.games = []; DB.puzzles = []; DB.lastPull = 0; } DB.user = u; $('setupGo').disabled = true; $('setupGo').textContent = 'Finding your games';
  try { await pull(true); go('home'); } catch (x) { Object.assign(DB, was); $('setupMsg').textContent = x.message; } $('setupGo').disabled = false; $('setupGo').textContent = 'Start'; };

/* ---------- war room ---------- */
const mainClass = () => { const n = {}; real().forEach((g) => n[g.cls] = (n[g.cls] || 0) + 1); return Object.keys(n).sort((a, b) => n[b] - n[a])[0]; };
const rating = () => { const k = mainClass(); return DB.games.filter((g) => g.cls === k).sort((a, b) => b.at - a.at)[0]?.rating || 0; };
function home(soft) {
  document.querySelector('.nums').hidden = !DB.user && !DEMO;
  const g = done().find((x) => x.cls !== 'practice'), d = C.due(DB.puzzles).length, k = mainClass(), top = C.habits(real())[0];
  $('nr').textContent = rating() || '–'; $('nrl').textContent = k ? k[0].toUpperCase() + k.slice(1) + ' rating' : 'Rating'; const l = last20(); $('nc').textContent = l.length ? l.filter(C.clean).length + ' of ' + l.length : '–'; $('nd').textContent = d; $('ns').textContent = streak(); $('nsw').hidden = !streak();
  $('hr').replaceChildren(...(top && top.n ? [el('b', { textContent: 'Today’s rule. ' }), C.KINDS[top.kind][2]] : []));
  const b1 = $('h1b'), b2 = $('h2b'); b2.hidden = false;
  if (!g && !DB.user) { $('ht').textContent = 'Find out why you lose.'; $('hd').textContent = 'Connect your chess.com account and your own mistakes become puzzles. It’s free, and there’s no password.' + (d ? ' Until then, you have puzzles from your games here.' : ''); b1.textContent = 'Connect chess.com'; b1.onclick = () => go('setup'); b2.textContent = d ? `Train ${me2(Math.min(d, 12), 'puzzle')}` : 'Play a game'; b2.onclick = () => go(d ? 'train' : 'play'); side = 'w'; S.setBoard(new Chess().fen(), { wave: .025, dur: 1.5, arc: .9 }); S.shoot(S.shots.king('e1', 'w'), 2.4); return; }
  if (!g) { $('ht').textContent = real().length ? 'Reading your games.' : 'No games yet.'; $('hd').textContent = real().length ? 'The engine is going through every move. Your newest game shows up here first, usually within a minute.' : 'Play a game on chess.com, then press Get my games.'; b1.textContent = 'Practice checkmates'; b1.onclick = () => go('train', { mode: 'finish' }); b2.hidden = true; side = 'w'; S.setBoard(new Chess().fen(), { wave: .025, dur: 1.5, arc: .9 }); S.shoot(S.shots.king('e1', 'w'), 2.4); return; }
  const w = C.worst(g), n = w && Math.ceil(w.ply / 2), pos = C.positions(g), big = w && w.drop >= 20;
  $('ht').textContent = g.result === 'win' ? (big ? `You won, but move ${n} was a gift.` : 'A clean win.') : g.result === 'draw' ? (big ? `It slipped to a draw on move ${n}.` : 'A solid draw.') : big ? `You lost this one on move ${n}.` : 'No big blunders. They just played well.';
  $('hd').textContent = (DEMO ? 'This is a made-up player. ' : '') + `Against ${g.opp}, by ${C.HOW[g.how] || g.how}. ` + (big ? C.explain(g, pos, w.ply).text : 'Step through it to see what went right.');
  b1.textContent = d ? `Train ${me2(Math.min(d, 12), "puzzle")}` : 'Watch what happened'; b1.onclick = () => d ? go('train') : go('replay', { g: g.id, ply: w ? w.ply : 0 }); b2.textContent = d ? 'Watch what happened' : 'Weak spots'; b2.onclick = () => d ? go('replay', { g: g.id, ply: w ? w.ply : 0 }) : go('habits');
  side = g.me; const fen = pos[w ? w.ply : pos.length - 1].fen, K = new Chess(fen).board().flat().find((p) => p && p.type === 'k' && p.color === g.me).square; S.setBoard(fen, { wave: soft ? 0 : .025, dur: 1.5, arc: .9 }); S.setDanger(big ? .25 : .05, w ? w.sq : K); if (!soft) S.shoot(S.shots.king(K, side), 2.4);
}

/* ---------- replay ---------- */
let R = null, ply = 0, playing = false;
function openReplay(a) { const gs = done(); if (!gs.length) { $('gr').textContent = ''; $('mv').textContent = 'Nothing to replay yet.'; $('why').textContent = 'Your games show up here as soon as they’ve been read.'; ['run', 'back', 'fwd', 'jump', 'better', 'ply'].forEach((i) => $(i).disabled = true); S.setBoard(new Chess().fen()); side = 'w'; lookAt(); return; }
  ['run', 'back', 'fwd', 'jump', 'better', 'ply'].forEach((i) => $(i).disabled = false); const g = gs.find((x) => x.id === a?.g) || R?.g && gs.find((x) => x.id === R.g.id) || gs[0]; R = { g, pos: C.positions(g) }; side = g.me; const N = g.moves.length, X = (i) => i / N * 620, Y = (i) => 70 - C.win(g.ev[i], g.me) * .66;
  $('ply').max = N; const l = g.ev.map((_, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(i).toFixed(1)).join(''); $('curve').setAttribute('d', l); $('area').setAttribute('d', l + 'L620,74L0,74Z');
  $('pins').replaceChildren(...g.moments.filter((m) => m.drop >= 20).map((m) => { const c = document.createElementNS('http://www.w3.org/2000/svg', 'line'); for (const [k, v] of Object.entries({ x1: X(m.ply), x2: X(m.ply), y1: Y(m.ply) - 7, y2: Y(m.ply) + 7, stroke: 'var(--hurt)', 'stroke-width': 4, 'vector-effect': 'non-scaling-stroke' })) c.setAttribute(k, v); return c; }));
  setPly(a?.ply ?? (C.worst(g)?.ply || 0), true); }
function setPly(i, first) {
  const g = R.g, N = g.moves.length; ply = Math.max(0, Math.min(N, i)); const x = C.explain(g, R.pos, ply), m = R.pos[ply].move; S.setBeams(); S.select(null);
  S.setBoard(R.pos[ply].fen, { dur: first ? 1.5 : .85, arc: first ? .9 : .55, wave: first ? .025 : 0, hit: first ? 0 : .35 });
  $('gr').textContent = (ply ? 'Move ' + Math.ceil(ply / 2) + ' of ' + Math.ceil(N / 2) : 'Against ' + g.opp) + (x.tag ? '. ' + x.tag : ''); $('gr').className = 'grade' + (x.bad ? ' bad' : ''); $('mv').textContent = x.title; $('why').textContent = x.text; $('ply').value = ply; $('ply').setAttribute('aria-valuetext', x.title); ['x1', 'x2'].forEach((k) => $('head').setAttribute(k, ply / N * 620));
  const mo = g.moments.find((q) => q.ply === ply); $('better').disabled = !(m && m.color === g.me && g.best[ply - 1] && g.best[ply - 1] !== g.moves[ply - 1]); S.setLast(m?.from, m?.to); S.setMark(mo ? mo.sq : null); S.setDanger(Math.max(0, .5 - C.win(g.ev[ply], g.me) / 100) * 1.1, mo ? mo.sq : m?.to);
  if (first) lookAt();
}
function tick() { if (!playing || now !== 'replay') return; if (ply >= R.g.moves.length) { playing = false; $('run').textContent = 'Play again'; return; } setPly(ply + 1); const mo = R.g.moments.find((q) => q.ply === ply); later(tick, mo && mo.drop >= 20 ? 4600 : 1700); }
const halt = () => { playing = false; stop(); $('run').textContent = 'Play it out'; };
$('ply').oninput = (e) => { halt(); setPly(+e.target.value); }; $('back').onclick = () => { halt(); setPly(ply - 1); }; $('fwd').onclick = () => { halt(); setPly(ply + 1); };
$('run').onclick = () => { if (playing) return halt(); stop(); playing = true; $('run').textContent = 'Pause'; if (ply >= R.g.moves.length) setPly(0); later(tick, 700); };
$('jump').onclick = () => { halt(); const ms = R.g.moments.filter((m) => m.drop >= 20), m = ms.find((x) => x.ply > ply) || ms[0]; m ? setPly(m.ply) : toast('No big mistakes in this one.'); };
$('better').onclick = () => { halt(); const p = ply, b = R.g.best[p - 1]; S.setMark(null); S.setBoard(R.pos[p - 1].fen, { dur: .6 }); S.setBeams([[b.slice(0, 2), b.slice(2, 4), 'glow']]); later(() => { const c = new Chess(R.pos[p - 1].fen); $('gr').textContent = 'The better move'; $('gr').className = 'grade'; const m = c.move(C.fromUci(b)); $('mv').textContent = C.sayMove(m); $('why').textContent = praise(R.pos[p - 1].fen, m); S.setBoard(c.fen(), { hit: .35 }); S.setLast(m.from, m.to); }, 1100); };

/* why a move works, from what it does on the board */
function praise(fen, m) {
  const before = new Chess(fen), after = new Chess(fen); after.move(m); if (after.isCheckmate()) return 'That’s checkmate.'; const out = [], g = m.captured ? C.see(before, m) : 0, t = C.threats(fen), nt = after.isCheck() ? { caps: [] } : { caps: C.captures(after) };
  if (g >= 1) out.push(`It wins a ${C.NAME[m.captured]}.`); else if (m.captured) out.push(`It trades off their ${C.NAME[m.captured]}.`);
  if (t.mate && !after.moves({ verbose: true }).some((x) => x.san.endsWith('#'))) out.push(`It stops the checkmate on ${t.mate.to}.`); else if (t.caps[0] && !nt.caps.some((c) => c.gain >= t.caps[0].gain)) out.push(`It deals with their threat to your ${C.NAME[t.caps[0].captured]} on ${t.caps[0].to}.`);
  if (after.isCheck()) out.push('It’s check, so they have to respond to you.'); else { const mine = C.threats(after.fen()); if (mine.mate) out.push(`Now you threaten checkmate on ${mine.mate.to}.`); else if (mine.caps[0] && mine.caps[0].gain >= 2) out.push(`Now you threaten their ${C.NAME[mine.caps[0].captured]} on ${mine.caps[0].to}.`); }
  return out.slice(0, 2).join(' ') || 'It keeps everything protected and improves your position.';
}

/* ---------- moving pieces yourself ---------- */
function hold(ch, color, on) { B = { ch, color, on, from: null }; }
S.listen((q) => {
  if (now === 'habits') return spotTap(q); if (now === 'replay') return; if (now !== 'train' && now !== 'play') return; if (now === 'train' && T.onTap) return T.onTap(q); if (!B) return;
  const p = B.ch.get(q); if (p && p.color === B.color) { B.from = B.from === q ? null : q; S.select(B.from, B.from ? uniq(B.ch.moves({ square: q, verbose: true })) : []); return; }
  if (!B.from) return; const ms = B.ch.moves({ square: B.from, verbose: true }).filter((m) => m.to === q), m = ms.find((x) => !x.promotion || x.promotion === 'q'); if (m && m.promotion && now === 'play') return promote(ms); if (!m) { S.select(null); B.from = null; return; }
  const b = B; B = null; S.select(null); b.on(m);
}, (q) => {
  if (now === 'habits') { const n = H.sq[q]; return n ? { text: `${q}, ${me2(n, 'time')}`, hand: true } : null; } if (now !== 'replay' && now !== 'train' && now !== 'play') return null;
  const ch = now === 'replay' ? R && new Chess(R.pos[ply].fen) : now === 'play' ? P?.ch : T.ch, p = ch && ch.get(q); const act = now !== 'replay' && (now === 'train' && T.onTap || B && (p?.color === B.color || B.from)); if (!p) return act ? { hand: true } : null; return { text: `${p.color === side ? 'Your' : 'Their'} ${C.NAME[p.type]}, ${q}`, hand: act };
}, (q) => { // a hand on a piece: lift it if it's yours to move
  if ((now !== 'train' && now !== 'play') || now === 'train' && T.onTap || !B) return null; const p = B.ch.get(q); if (!p || p.color !== B.color) return null;
  const again = B.from === q; if (!again) { B.from = q; S.select(q, uniq(B.ch.moves({ square: q, verbose: true }))); knock(.35); } return { again };
});
const uniq = (ms) => ms.filter((m, i) => ms.findIndex((x) => x.to === m.to) === i);

/* ---------- train ---------- */
const T = {}; const say = (g, q, m) => { $('tg').textContent = g; $('tg').className = 'grade'; $('tq').textContent = q; $('tm').textContent = words(m); };
const opts = (...a) => $('opts').replaceChildren(...a.filter(Boolean).map(([t, f, main]) => el('button', { className: main ? 'act' : 'ghost', textContent: t, onclick: f })));
function train(a = {}) {
  stop(); endSprint(); clear(); T.onTap = null; T.empty = false; T.ch = null; const mode = a.mode || 'mine', kind = a.kind;
  const M = [['mine', 'My mistakes', {}], ['sprint', 'Free piece sprint', { mode: 'sprint' }], ['finish', 'Checkmate practice', { mode: 'finish' }]]; $('modes').replaceChildren(...M.filter((m) => m[0] !== mode).map((m) => el('button', { className: 'link', textContent: m[1], onclick: () => train(m[2]) })));
  if (mode === 'sprint') return sprint(); if (mode === 'finish') return finish(a.type);
  const all = DB.puzzles.filter((p) => !kind || p.kind === kind); T.queue = a.ahead || kind ? [...C.due(all), ...all.filter((p) => p.due > Date.now()).sort((x, y) => x.due - y.due)].slice(0, 10) : C.due(all).slice(0, 12); T.n = 0; T.total = T.queue.length; T.ok = 0; T.kind = kind;
  if (!T.total) return nothing(); puzzle(T.queue[0]);
}
function when(t) { const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / DAY); return d <= 0 ? 'later today' : d === 1 ? 'tomorrow' : 'in ' + d + ' days'; }
function nothing() { T.empty = true; T.ch = null; side = done()[0]?.me || 'w'; S.setBoard(new Chess().fen(), { wave: .02 }); lookAt(); const nx = DB.puzzles.reduce((a, p) => Math.min(a, p.due), Infinity);
  if (T.kind) say('', 'No puzzles for this one.', 'None of your recent games have a fixable mistake of this kind. That’s good news.'); else if (nx === Infinity) say('', 'No puzzles yet.', reading ? 'Your games are still being read. Puzzles appear here as they’re found.' : DB.user ? 'Puzzles come from your own mistakes. Play a game, then press Get my games.' : 'Puzzles come from your own mistakes. Connect chess.com or play a game here to get some.'); else say('', 'All caught up.', `Your next puzzle comes back ${when(nx)}. Spacing them out is what makes them stick.`);
  opts(nx < Infinity && !T.kind && ['Practice ahead', () => train({ ahead: true }), true], ['Free piece sprint', () => train({ mode: 'sprint' })]); }
const count = () => `Puzzle ${T.n + 1} of ${T.total}`;
function puzzle(p) {
  stop(); clear(); T.p = p; T.miss = false; T.hint = 0; T.onTap = null; side = p.me; T.ch = new Chess(p.fen); T.solved = false; T.before = null;
  S.setBoard(p.prevFen || p.fen, { wave: .015, dur: 1.2, arc: .8 }); lookAt(); say(count(), 'Watch their move.', `From your game against ${p.opp}. You’re ${p.me === 'w' ? 'White' : 'Black'}.`); opts();
  later(() => { S.setBoard(p.fen, { hit: .35 }); if (p.prev) { S.setLast(p.prev.slice(0, 2), p.prev.slice(2, 4)); } later(() => p.seen ? spot(p) : solve(p), p.prev ? 1000 : 100); }, 1700);
}
function spot(p) { // first find the threat, then stop it
  S.setDanger(0); say(count(), 'What are they threatening?', 'Click the square they’re about to hit.');
  const mine = T.ch.board().flat().filter((x) => x && x.color === p.me && x.type !== 'k' && x.square !== p.seen), mate = p.kind === 'mate', wrong = []; while (wrong.length < 2 && mine.length) wrong.push(mine.splice(Math.random() * mine.length | 0, 1)[0].square);
  let first = true; const hit = (q) => { if (q === p.seen) { if (first) { DB.threatRun++; DB.threatBest = Math.max(DB.threatBest, DB.threatRun); save(); } T.onTap = null; const t = C.threats(p.fen), m = mate ? t.mate : t.caps.find((c) => c.to === p.seen); S.setMark(p.seen); if (m) S.setBeams([[m.from, m.to]]); S.setDanger(.45, p.seen); solve(p, mate ? `Yes. ${C.sayMove(m || t.mate)} is coming. Now stop it.` : `Yes, your ${C.NAME[T.ch.get(p.seen).type]} on ${p.seen} is in trouble. Now fix it.`); }
    else { if (first) { first = false; DB.threatRun = 0; save(); } const x = T.ch.get(q); say(count(), 'Look again.', x && x.color === p.me ? `Your ${C.NAME[x.type]} on ${q} isn’t their target. Look at the piece that just moved and follow its lines.` : `Nothing big lands on ${q}. Look at the piece that just moved and follow its lines.`); } };
  T.onTap = hit; opts(...[p.seen, ...wrong].sort().map((q) => [q, () => hit(q)]));
}
function solve(p, lead) {
  T.onTap = null; const was = C.sayUci(p.fen, p.played); say(count(), lead ? 'Now stop it.' : 'Find a better move.', (lead ? lead + ' ' : '') + `In the game you played ${lower(was)}, and it cost you. Pick up a piece, or click it and then where it goes.`); ask(p.fen).then((r) => { if (T.p === p) T.before = r; });
  hold(T.ch, p.me, (m) => answer(p, m)); opts(['Hint', () => hint(p)]);
}
function hint(p) { T.hint++; const f = p.best.slice(0, 2), t = p.best.slice(2, 4); if (T.hint === 1) { $('tm').textContent = { hang: 'Check every one of your pieces. Which one can be taken?', free: 'Look at every capture you have. One of them costs nothing.', threat: 'Move it, guard it, or block the attack.', mate: 'Cover the square, block the line, or give your king a way out.', finish: 'Look at every check you have.', drift: 'Which of your pieces is doing the least? Or which of theirs is loose?' }[p.kind]; return; }
  T.miss = true; S.setMark(f, 'glow'); $('tm').textContent = `Your ${C.NAME[T.ch.get(f).type]} on ${f} has the answer.`; if (T.hint > 2) { S.setBeams([[f, t, 'glow']]); $('tm').textContent = `${C.sayUci(p.fen, p.best)}. Play it on the board.`; opts(); } }
async function answer(p, m) {
  const ch = new Chess(p.fen); ch.move(m); T.ch = ch; S.setBeams(); S.setMark(null); S.setBoard(ch.fen(), { hit: .35 }); S.setLast(m.from, m.to); opts(); say(count(), C.sayMove(m) + '.', 'Checking it.');
  const [a, b] = await Promise.all([T.before || ask(p.fen), judge(ch.fen())]); if (T.p !== p || now !== 'train') return; const loss = C.win(a.s, p.me) - C.win(b.s, p.me), best = C.uci(m) === a.best || C.uci(m) === p.best;
  if (best || loss <= 7) { T.solved = true; const d = C.review(p, !T.miss); T.ok += !T.miss; trained(); S.setDanger(0); later(() => S.ripple(m.to), 700); const last = T.n + 1 >= T.total;
    say(count(), best ? 'That’s the move.' : 'That works too.', praise(p.fen, m) + (best ? '' : ` The engine likes ${lower(C.sayUci(p.fen, a.best))} a touch more.`) + ` This one comes back ${d === 1 ? 'tomorrow' : `in ${d} days`}.`);
    opts([last ? 'Finish' : 'Next puzzle', next, true], ['See it in the game', () => go('replay', { g: p.game, ply: p.ply })]); return; }
  T.miss = true; const r = b.best, c = r && C.classify({ before: p.fen, after: ch.fen(), move: m, best: a.best, reply: r, sBefore: a.s, sAfter: b.s, me: p.me });
  const lost = c && C.NAME[c.lost], txt = !c ? 'That lets the win slip away.' : { mate: 'That still allows checkmate.', hang: `That drops your ${lost} on ${c.sq}.`, threat: `Your ${lost} on ${c.sq} is still under attack.`, free: `It’s playable, but their ${lost} on ${c.sq} was there for the taking.`, finish: 'You had a forced checkmate here.', drift: 'It gives them the better of it.' }[c.kind];
  if (r) later(() => { const c2 = new Chess(ch.fen()), rm = c2.move(C.fromUci(r)); T.ch = c2; S.setBoard(c2.fen(), { hit: .35 }); S.setLast(rm.from, rm.to); S.setMark(rm.to); S.setDanger(.7, rm.to); if (c2.isCheckmate()) later(() => S.topple(c2.board().flat().find((x) => x && x.type === 'k' && x.color === p.me).square), 1000); $('tm').textContent = `${txt} They answer ${lower(C.sayMove(rm))}.`; }, 900);
  say(count(), 'Not quite.', txt); $('tg').className = 'grade bad'; opts(['Take it back', () => { stop(); T.ch = new Chess(p.fen); S.setMark(null); S.setDanger(.15); S.setBoard(p.fen); if (p.prev) S.setLast(p.prev.slice(0, 2), p.prev.slice(2, 4)); say(count(), 'Try again.', 'Before you let go: can they take it, and what do they attack next?'); hold(T.ch, p.me, (x) => answer(p, x)); opts(['Hint', () => hint(p)]); }, true]);
}
function next() { T.n++; if (T.n < T.total) return puzzle(T.queue[T.n]); clear(); T.p = null; const more = C.due(DB.puzzles).length; S.ripple('e4'); say('', T.ok === T.total ? 'Every one, first try.' : `${T.ok} of ${T.total} on the first try.`, 'The ones you missed come back tomorrow. The rest wait longer each time you get them right.'); opts(more ? ['Keep going', () => train(), true] : ['War room', () => go('home'), true], ['Free piece sprint', () => train({ mode: 'sprint' })]); }

/* 60 seconds: spot what's free, using positions from your own games */
let sp = null; function endSprint() { if (sp) { clearInterval(sp.t); sp = null; } }
function sprint() {
  const pool = done().slice(0, 40).flatMap((g) => g.loose.map(([i, sq]) => ({ g, i, sq }))); side = pool[0]?.g.me || 'w'; T.p = null;
  if (pool.length < 5) { S.setBoard(new Chess().fen()); lookAt(); say('', 'Not enough games yet.', 'The sprint uses positions from your own games where something was free. Read a few more games and it opens up.'); opts(); return; }
  S.setBoard(new Chess().fen(), { wave: .015 }); lookAt(); say(DB.sprintBest ? 'Best so far: ' + DB.sprintBest : '', 'What can you take for free?', 'Sixty seconds. Every position is from your games, and one of their pieces is there for the taking. Click it. A wrong click costs three seconds.');
  opts(['Start the clock', () => { const run = pool.sort(() => Math.random() - .5); sp = { left: 60, n: 0, i: 0, run }; $('modes').replaceChildren(); opts(['Stop', () => { sp.left = 0; }]); sp.t = setInterval(() => { if (!sp) return; sp.left -= .1; $('tg').textContent = Math.max(0, Math.ceil(sp.left)) + ' seconds'; if (sp.left <= 0) over(); }, 100); show(); }, true]);
  const show = () => { const x = sp.run[sp.i++ % sp.run.length], fen = C.positions(x.g)[x.i].fen; if (side !== x.g.me) { side = x.g.me; lookAt(1); } T.ch = new Chess(fen); S.setMark(null); S.setBoard(fen, { dur: .45, arc: .2 }); $('tq').textContent = `${sp.n} found`; $('tm').textContent = `You’re ${side === 'w' ? 'White' : 'Black'}. What’s free?`; T.onTap = (q) => { if (!sp) return; if (x.sq.includes(q)) { sp.n++; knock(1.4); S.setMark(q, 'glow'); T.onTap = null; $('tq').textContent = `${sp.n} found`; setTimeout(() => sp && show(), 380); } else { sp.left -= 3; const p = T.ch.get(q); $('tm').textContent = p && p.color !== side ? `Their ${C.NAME[p.type]} on ${q} is guarded, or you can’t reach it.` : 'Click one of their pieces.'; } }; };
  const over = () => { const n = sp.n, rec = n > DB.sprintBest; endSprint(); T.onTap = null; T.ch = null; S.setMark(null); if (rec) DB.sprintBest = n; if (n) trained(); save(); say('Time', me2(n, 'free piece') + ' found.', rec ? 'That’s your best yet.' : `Your best is ${DB.sprintBest}. Speed here is what stops you missing them in real games.`); opts(['Again', () => train({ mode: 'sprint' }), true], ['My mistakes', () => train()]); };
}

/* finish the game: the engine defends with a lone king */
function finish(type) {
  T.p = null; side = 'w'; if (!type) { S.setBoard('8/8/8/3k4/8/8/8/R3K2R w', { wave: .02 }); lookAt(); say('', 'Can you finish it?', 'Being way ahead only counts if you can checkmate. The engine runs with its king, and you hunt it down.'); opts(...Object.entries(C.DRILLS).map(([k, d]) => [d[0] + (DB.finish[k] ? `, ${me2(DB.finish[k], 'win')}` : ''), () => train({ mode: 'finish', type: k })])); return; }
  let ch = new Chess(C.drillFen(type)), n = 0; const tips = { rr: 'Use the rooks like a ladder. One holds a row, the other checks on the next row.', q: 'Keep your queen a knight’s move away from their king to box it in, then walk your king over.', r: 'Cut the king off with your rook, bring your own king up close, then check when the kings face each other.' }, key = T.run = {};
  const turnMe = () => { T.ch = ch; hold(ch, 'w', async (m) => { ch = new Chess(ch.fen()); ch.move(m); n++; T.ch = ch; S.setBoard(ch.fen(), { hit: .35 }); S.setLast(m.from, m.to); $('tg').textContent = me2(n, 'move'); const k = ch.board().flat().find((x) => x && x.type === 'k' && x.color === 'b').square;
      if (ch.isCheckmate()) { DB.finish[type] = (DB.finish[type] || 0) + 1; trained(); later(() => S.topple(k), 900); say(me2(n, 'move'), 'Checkmate.', n <= 12 ? 'Quick and clean.' : 'You got there. Next time, see if you can do it in fewer moves.'); return end(); }
      if (ch.isStalemate()) { S.setMark(k); say(me2(n, 'move'), 'Stalemate.', 'Their king isn’t in check and has nowhere to go, so it’s a draw. Before each move, make sure it has one square left until you’re giving check.'); $('tg').className = 'grade bad'; return end(); }
      const r = await ask(ch.fen(), 10, 60000); if (T.run !== key || now !== 'train') return; later(() => { ch = new Chess(ch.fen()); const b = ch.move(C.fromUci(r.best)); S.setBoard(ch.fen(), { hit: .35 }); S.setLast(b.from, b.to); T.ch = ch; if (b.captured) { say(me2(n, 'move'), `They took your ${C.NAME[b.captured]}.`, 'A lone king can still bite. Keep your pieces out of its reach, or guarded.'); $('tg').className = 'grade bad'; return end(); } if (n >= 50) { say('50 moves', 'Out of moves.', 'Fifty moves without a capture is a draw. ' + tips[type]); return end(); } turnMe(); }, 650); }); };
  const end = () => opts(['Another one', () => train({ mode: 'finish', type }), true], ['Pick a different one', () => train({ mode: 'finish' })]);
  S.setBoard(ch.fen(), { wave: .05, dur: 1.2 }); lookAt(); say('0 moves', C.DRILLS[type][0] + '.', tips[type]); opts(['Start over', () => train({ mode: 'finish', type })]); turnMe();
}

/* ---------- play a full game ---------- */
let P = null, pick = { lvl: 0, me: 'w' };
const yopts = (...a) => $('yo').replaceChildren(...a.filter(Boolean).map(([t, f, main]) => el('button', { className: main ? 'act' : 'ghost', textContent: t, onclick: f })));
const ysay = (g, q, m, bad) => { $('yg').textContent = g; $('yg').className = 'grade' + (bad ? ' bad' : ''); $('yq').textContent = q; $('ym').textContent = words(m); };
const coachText = () => $('ycoach').textContent = DB.coach === false ? 'Blunder warnings are off' : 'Blunder warnings are on';
$('ycoach').onclick = () => { DB.coach = DB.coach === false; coachText(); save(); };
function openPlay() { coachText(); if (DB.play) return resume(); lobby(); }
function lobby() {
  P = null; stop(); clear(); $('ylv').hidden = $('yside').hidden = false; Object.assign(pick, DB.pick); side = pick.me === 'b' ? 'b' : 'w'; S.setBoard(new Chess().fen(), { wave: .02, dur: 1.3, arc: .8 }); lookAt();
  const draw = () => { ysay('', 'Pick your opponent.', C.LEVELS[pick.lvl].text); $('ylv').replaceChildren(...C.LEVELS.map((l, i) => { const b = el('button', { className: 'ghost', textContent: l.name, onclick: () => { pick.lvl = i; draw(); } }); b.setAttribute('aria-pressed', i === pick.lvl); return b; }));
    $('yside').replaceChildren(...[['w', 'White'], ['b', 'Black'], ['r', 'Random']].map(([k, t]) => { const b = el('button', { className: 'ghost', textContent: t, onclick: () => { pick.me = k; if (k !== 'r' && side !== k) { side = k; lookAt(1.6); } draw(); } }); b.setAttribute('aria-pressed', k === pick.me); return b; })); };
  draw(); yopts(['Start the game', () => { DB.pick = { ...pick }; DB.play = { moves: [], lvl: pick.lvl, me: pick.me === 'r' ? 'wb'[Math.random() * 2 | 0] : pick.me, at: Date.now() }; save(); resume(); }, true]);
}
function resume() { stop(); clear(); const g = DB.play, ch = new Chess(); let m = null; for (const u of g.moves) m = ch.move(C.fromUci(u)); P = { ch, me: g.me, lvl: g.lvl }; side = g.me; $('ylv').hidden = $('yside').hidden = true; S.setBoard(ch.fen(), { wave: .015 }); if (m) S.setLast(m.from, m.to); lookAt(); if (over()) return; ch.turn() === g.me ? yours() : theirs(); }
const material = () => { let n = 0; for (const p of P.ch.board().flat()) if (p && p.type !== 'k') n += C.VAL[p.type] * (p.color === P.me ? 1 : -1); return n > 0 ? `You’re up ${n}` : n < 0 ? `You’re down ${-n}` : 'Even material'; };
const keep = () => { DB.play.moves = P.ch.history({ verbose: true }).map(C.uci); save(); };
function yours(lead) {
  const p = P, fen = p.ch.fen(), h = p.ch.history({ verbose: true }), l = h.at(-1), k = p.ch.isCheck(); S.setMark(k ? p.ch.board().flat().find((x) => x && x.type === 'k' && x.color === p.me).square : null); S.setDanger(k ? .3 : 0); S.setBeams(); p.before = ask(fen, 12, 120000);
  ysay(material(), l ? 'They played ' + lower(C.sayMove(l)) + '.' : 'Your move.', lead || (k ? 'You’re in check. Move the king, block it, or take the piece.' : l ? 'What does that attack? Check it before you move.' : 'Pick up a piece and put it where you want it. Bring your knights and bishops out early and castle.'));
  hold(p.ch, p.me, tryMove); yopts(['Hint', () => { p.hint = (p.hint || 0) + 1; p.before.then((r) => { if (P !== p || p.ch.fen() !== fen || !B) return; const t = C.threats(fen), c = t.mate || t.caps[0]; if (p.hint === 1 && c) { S.setBeams([[c.from, c.to]]); $('ym').textContent = t.mate ? `They’re threatening checkmate on ${c.to}.` : `They want your ${C.NAME[c.captured]} on ${c.to}.`; } else { S.setBeams([[r.best.slice(0, 2), r.best.slice(2, 4), 'glow']]); $('ym').textContent = C.sayUci(fen, r.best) + ' is a strong move.'; } }); }], h.length > 1 && ['Take back', back], ['Resign', giveUp]); p.hint = 0;
}
function giveUp(e) { const b = e.target; if (b.dataset.sure) return finishGame('loss', 'resigned'); b.dataset.sure = 1; b.textContent = 'Resign for sure?'; }
function promote(ms) { const b = B; B = null; S.select(null); $('ym').textContent = 'Your pawn made it. What does it become?'; yopts(...['q', 'r', 'b', 'n'].map((k) => [C.NAME[k][0].toUpperCase() + C.NAME[k].slice(1), () => b.on(ms.find((m) => m.promotion === k)), k === 'q'])); }
function put(m) { P.ch.move(m); S.setBeams(); S.setMark(null); S.setBoard(P.ch.fen(), { hit: .35 }); S.setLast(m.from, m.to); }
async function tryMove(m) {
  const p = P, fen = p.ch.fen(); put(m); yopts();
  if (DB.coach !== false && !p.ch.isGameOver()) { ysay(material(), C.sayMove(m) + '.', 'They’re thinking.'); const after = p.ch.fen(), [a, b] = await Promise.all([p.before, ask(after, 12, 120000)]); if (P !== p || now !== 'play' || p.ch.fen() !== after) return;
    const drop = C.win(a.s, p.me) - C.win(b.s, p.me);
    if (drop >= 20 && C.uci(m) !== a.best) { const c = C.classify({ before: fen, after, move: m, best: a.best, reply: b.best, sBefore: a.s, sAfter: b.s, me: p.me }), n = C.NAME[c.lost]; S.setMark(c.sq); S.setDanger(.4, c.sq); if (b.best && (c.kind === 'hang' || c.kind === 'threat' || c.kind === 'mate')) S.setBeams([[b.best.slice(0, 2), b.best.slice(2, 4)]]);
      ysay('Hold on', 'Are you sure?', { hang: `That lets them take your ${n} on ${c.sq}.`, threat: `Your ${n} on ${c.sq} is under attack, and this leaves it there.`, free: `Their ${n} on ${c.sq} is free to take right now.`, mate: 'That lets them force checkmate.', finish: 'You have a forced checkmate here.', drift: 'That gives them a strong reply.' }[c.kind], true);
      yopts(['Take it back', () => { p.ch.undo(); S.setBoard(p.ch.fen()); const l = p.ch.history({ verbose: true }).at(-1); S.setLast(l?.from, l?.to); yours('Look again. What else could you do here?'); }, true], ['Play it anyway', () => { S.setMark(null); S.setDanger(0); S.setBeams(); keep(); if (!over()) theirs(); }]); return; } }
  keep(); if (!over()) theirs();
}
async function theirs() {
  const p = P, fen = p.ch.fen(), t0 = performance.now(); B = null; const l = p.ch.history({ verbose: true }).at(-1); ysay(material(), l ? C.sayMove(l) + '.' : 'They go first.', 'They’re thinking.'); yopts(['Resign', giveUp]);
  const u = await C.reply(fen, p.lvl, ask); if (P !== p || now !== 'play' || p.ch.fen() !== fen) return;
  later(() => { if (P !== p || p.ch.fen() !== fen) return; put(p.ch.moves({ verbose: true }).find((m) => C.uci(m) === u)); keep(); if (!over()) yours(); }, Math.max(150, 900 - (performance.now() - t0)));
}
function back() { B = null; S.select(null); P.ch.undo(); P.ch.undo(); S.setBoard(P.ch.fen()); const l = P.ch.history({ verbose: true }).at(-1); S.setLast(l?.from, l?.to); keep(); yours('Taken back. Try something else.'); }
function over() { const c = P.ch; if (!c.isGameOver()) return false; if (c.isCheckmate()) { const lost = c.turn(); later(() => S.topple(c.board().flat().find((x) => x && x.type === 'k' && x.color === lost).square), 900); finishGame(lost === P.me ? 'loss' : 'win', 'checkmated'); } else finishGame('draw', c.isStalemate() ? 'stalemate' : c.isInsufficientMaterial() ? 'insufficient' : c.isThreefoldRepetition() ? 'repetition' : '50move'); return true; }
function finishGame(result, how) {
  const p = P, moves = p.ch.history({ verbose: true }).map(C.uci), name = C.LEVELS[p.lvl].name; B = null; P = { ch: p.ch, me: p.me, lvl: p.lvl }; S.select(null); S.setBeams(); S.setMark(null); S.setDanger(result === 'loss' ? .3 : 0); DB.play = null; trained(); let id = null;
  if (moves.length >= 4) { id = 'practice-' + Date.now(); DB.games.push({ id, at: Date.now(), cls: 'practice', me: p.me, rating: 0, opp: 'the ' + name, oppRating: 0, result, how, opening: 'Practice game', moves }); save(); read(); }
  ysay(C.HOW[how][0].toUpperCase() + C.HOW[how].slice(1), { win: 'You won.', loss: 'They got this one.', draw: 'A draw.' }[result], id ? { win: 'Go over it anyway. There’s usually a moment where it could have flipped.', loss: 'Your mistakes from this game are turning into puzzles right now.', draw: 'Go over it to see where you could have won.' }[result] : 'Too short to learn from. Go again.');
  yopts(['New game', lobby, true], id && ['Go over the game', (e) => { const b = e.target, open = () => { if (!b.isConnected || now !== 'play') return; if (DB.games.find((x) => x.id === id)?.done) return go('replay', { g: id, ply: 0 }); b.disabled = true; b.textContent = 'Reading the game'; setTimeout(open, 400); }; open(); }]);
}

/* ---------- weak spots ---------- */
let H = { sq: {}, hits: [] };
function openHabits() { S.sweep(); later(() => S.shoot(S.shots.view('habits')), 0); const hs = C.habits(real()).filter((h) => h.n), n = last20().length; $('hb').hidden = !hs.length;
  if (!hs.length) { H = { sq: {}, hits: [] }; $('hl').replaceChildren(); $('hp').textContent = n ? 'No big mistakes in your last ' + me2(n, 'game') + '. Keep it up.' : 'Once your games are read, every square where you lose material rises up here.'; return; }
  const pick = (h) => { H = h; const d = h.was === null ? '' : h.per < h.was * .85 ? ' That’s fewer per game than before.' : h.per > h.was * 1.15 ? ' That’s more per game than before.' : ''; $('hp').textContent = C.KINDS[h.kind][1] + ' ' + me2(h.n, 'time') + ' in your last ' + me2(n, 'game') + '.' + d + words(' Click a tower to see the moment.'); [...$('hl').children].forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === h.kind)); S.setTowers(h.sq); $('hb').onclick = () => go('train', { kind: h.kind }); };
  $('hl').replaceChildren(...hs.map((h) => { const b = el('button', { onclick: () => pick(h) }, el('span', { textContent: C.KINDS[h.kind][0] }), el('b', { textContent: h.n })); b.dataset.k = h.kind; return b; })); pick(hs[0]); S.setTowers({}); later(() => S.setTowers(H.sq), 650); }
function spotTap(q) { const h = H.hits.find((x) => x.m.sq === q); if (h) go('replay', { g: h.g.id, ply: h.m.ply }); }

/* ---------- path ---------- */
const stats = () => ({ clean: last20().filter(C.clean).length, threatBest: DB.threatBest, finish: DB.finish, fixed: DB.puzzles.filter((p) => p.box >= 2).length, rating: rating() });
function openPath() { S.lineup(); const s = stats(), at = C.RANKS.findIndex((r) => r.got(s) < r.need), cur = at < 0 ? 4 : at;
  const pick = (i, first) => { const r = C.RANKS[i], v = Math.min(r.need, r.got(s)); $('pg').textContent = i < cur || at < 0 ? 'Done' : i === cur ? 'You are here' : 'Later'; $('pt').textContent = r.name + '.'; $('pd').textContent = r.text + (r.need === 800 ? ` You’re at ${r.got(s) || 'no rating yet'}.` : ` ${v} of ${r.need} so far.`); $('pm').style.width = v / r.need * 100 + '%'; [...$('pl').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i)); S.shoot(S.shots.rank(i), first ? 2.2 : 1.6); };
  $('pl').replaceChildren(...C.RANKS.map((r, i) => el('button', { className: 'ghost', textContent: r.name, onclick: () => pick(i) }))); pick(cur, true); }

/* ---------- drawers, settings, looks ---------- */
function openDrawer() { const gs = done(), date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  $('glist').replaceChildren(...(gs.length ? gs.slice(0, 60).map((g) => { const w = C.worst(g), b = el('button', { className: 'game', onclick: () => { $('drawer').close(); go('replay', { g: g.id, ply: 0 }); } }, el('b', { textContent: { win: 'Won', loss: 'Lost', draw: 'Drew' }[g.result] + ' against ' + g.opp }), el('span', { textContent: date.format(g.at) }), el('span', { textContent: g.opening }), el('span', { textContent: C.clean(g) ? 'Clean' : me2(g.moments.filter((m) => m.drop >= 20).length, 'blunder') })); b.setAttribute('aria-current', R?.g.id === g.id && now === 'replay'); return b; }) : [el('p', { textContent: 'No games read yet.' })]));
  $('otab').replaceChildren(...C.openings(gs.filter((g) => g.cls !== 'practice')).slice(0, 8).map((o) => el('tr', {}, el('td', { textContent: o.name + (o.me === 'w' ? ' (White)' : ' (Black)') }), ...[o.n, o.w, o.l].map((v) => el('td', { textContent: v }))))); }
document.addEventListener('click', (e) => { const t = e.target, b = t.closest('[data-go]'); if (b) go(b.dataset.go); const o = t.closest('[data-open]'); if (o) { halt(); if (o.dataset.open === 'drawer') openDrawer(); else if (o.dataset.open === 'prefs') { $('who').textContent = DB.user || 'Not connected'; $('swapUser').textContent = DB.user ? 'Change' : 'Connect'; $('mine').hidden = DEMO; $('snd').textContent = DB.sound ? 'On' : 'Off'; $('snd').setAttribute('aria-pressed', DB.sound); } $(o.dataset.open).showModal(); } if (t.closest('[data-close]') || t.tagName === 'DIALOG') t.closest('dialog').close(); const l = t.closest('[data-look-to]'); if (l && l.dataset.lookTo !== DB.look) swap(l.dataset.lookTo); });
$('pull').onclick = () => pull(); $('swapUser').onclick = () => { $('prefs').close(); if (reading) return toast('Wait until your games are read, then switch.'); go('setup'); }; $('snd').onclick = () => { DB.sound = !DB.sound; $('snd').textContent = DB.sound ? 'On' : 'Off'; $('snd').setAttribute('aria-pressed', DB.sound); save(); };
$('icon').onclick = async () => { if (!Store.local) { if (installer) { installer.prompt(); const c = await installer.userChoice; if (c.outcome === 'accepted') { installer = null; $('iconRow').hidden = true; } } else { $('prefs').close(); toast(/iPhone|iPad/.test(navigator.userAgent) ? 'Tap Share, then Add to Home Screen.' : 'Open your browser’s menu and choose Install or Add to Home Screen.'); } return; }
  const b = $('icon'); b.disabled = true; try { const r = await fetch('/api/shortcut', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }), j = await r.json(); if (!r.ok) throw new Error(j.error); b.textContent = 'Added'; } catch (e) { b.disabled = false; $('prefs').close(); toast(e.message); } };
const setHigh = () => { $('high').setAttribute('aria-pressed', DB.high); $('high').textContent = DB.high ? 'Lower view' : 'Higher view'; }; $('high').onclick = () => { DB.high = !DB.high; setHigh(); save(); lookAt(1.4); };
let busy = false; function swap(n) { DB.look = n; save(); if (S.calm.matches) return S.dress(n); if (busy) return; busy = true; const w = $('wipe'), e = 'cubic-bezier(.76,0,.24,1)'; w.style.background = S.LOOKS[n].sky[0]; w.animate([{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 650, easing: e, fill: 'forwards' }).finished.then(() => { S.dress(DB.look); requestAnimationFrame(() => requestAnimationFrame(() => { w.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 100% 0 0)' }], { duration: 850, easing: e, fill: 'forwards' }); busy = false; })); }); }
addEventListener('keydown', (e) => { if (now !== 'replay' || !R || document.querySelector('dialog[open]') || e.target.id === 'ply') return; if (e.key === 'ArrowLeft') { halt(); setPly(ply - 1); } if (e.key === 'ArrowRight') { halt(); setPly(ply + 1); } });

let installer = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; }); if (matchMedia('(display-mode: standalone)').matches && !Store.local) $('iconRow').hidden = true; if (!Store.local) $('icon').textContent = 'Install';

/* ---------- your data: a copy, a restore, a fresh start ---------- */
const sure = (b, word, f) => { if (b.dataset.sure) { delete b.dataset.sure; return f(); } const was = b.textContent; b.dataset.sure = 1; b.textContent = word; setTimeout(() => { if (b.dataset.sure) { delete b.dataset.sure; b.textContent = was; } }, 4000); };
$('copy').onclick = () => { const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(DB)], { type: 'application/json' })), download: `stratagem-${today()}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); $('prefs').close(); toast('Saved a copy to your downloads.'); };
$('restore').onclick = () => $('file').click();
$('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; const no = (t) => { $('prefs').close(); toast(t); };
  if (f.size > MAX_FILE) return no('That file is too big to be a Stratagem copy.'); let d = null; try { d = tidy(JSON.parse(await f.text()), Object.keys(S.LOOKS)); } catch {} if (!d) return no('That file isn’t a Stratagem copy.');
  const was = loaded; clearTimeout(saveT); loaded = false; dirty = false; try { await Store.save({ ...d, rev: (DB.rev || 0) + 1 }); location.hash = ''; location.reload(); } catch { loaded = was; no('Couldn’t save it. Your own progress hasn’t changed.'); } };
$('wipeAll').onclick = (e) => sure(e.target, 'Erase everything?', async () => { clearTimeout(saveT); loaded = false; dirty = false; await Store.save({}); location.hash = ''; location.reload(); });

/* ---------- playing from the keyboard ---------- */
let cur = null; const cv = $('c'); const point = (q) => { cur = q; S.cursor(q); const ch = now === 'play' ? P?.ch : T.ch, p = ch && ch.get(q); $('say').textContent = q + (p ? `, ${p.color === side ? 'your' : 'their'} ${C.NAME[p.type]}` : ', empty') + (B?.from === q ? ', picked up' : ''); };
cv.addEventListener('keydown', (e) => { if (now !== 'train' && now !== 'play') return; const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { e.preventDefault(); const k = side === 'w' ? 1 : -1, q = cur || (side === 'w' ? 'e2' : 'e7'), f = Math.min(7, Math.max(0, q.charCodeAt(0) - 97 + d[0] * k)), n = Math.min(8, Math.max(1, +q[1] + d[1] * k)); point(cur ? 'abcdefgh'[f] + n : q); } else if ((e.key === 'Enter' || e.key === ' ') && cur) { e.preventDefault(); S.tap(cur); setTimeout(() => cur && point(cur), 0); } else if (e.key === 'Escape' && B?.from) S.tap(B.from); });
cv.addEventListener('blur', () => { cur = null; S.cursor(null); }); cv.addEventListener('pointerdown', () => { cur = null; S.cursor(null); });

/* ---------- open the app ---------- */
try { if (DEMO) { Object.assign(DB, await (await fetch('sample.json')).json()); const shift = Date.now() - 36e5 - Math.max(...DB.games.map((g) => g.at)); DB.games.forEach((g) => g.at += shift); DB.puzzles.forEach((p) => { p.at += shift; p.due = Date.now(); }); } else { Object.assign(DB, await Store.load()); loaded = true; } } catch { toast('Couldn’t load your progress, so nothing will be saved. ' + (Store.local ? 'Close Stratagem and open it again.' : 'Private windows can cause this.')); }
if (!DB.daylight) { DB.look = 'day'; DB.daylight = 1; DB.high = false; } // the new board is the default once; any look can still be picked
setHigh(); S.start(S.LOOKS[DB.look] ? DB.look : 'day'); pullText(); go(DB.user || DB.guest || DEMO ? 'home' : 'setup'); $('load').classList.add('off'); window.stratagemReady = true;
if (DB.user && !DEMO) { read(); if (Date.now() - DB.lastPull > 3e5) pull(true); } else if (!DEMO) read();
document.addEventListener('visibilitychange', async () => { if (document.hidden || DEMO || !loaded) return; const other = await Store.load().catch(() => null); if (other && (other.rev || 0) > (DB.rev || 0) && !dirty && !saving) return location.reload(); // another tab moved on without us
  if (DB.user && now !== 'setup' && Date.now() - DB.lastPull > 6e5) pull(true); });
if (!Store.local && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
if (['127.0.0.1', 'localhost'].includes(location.hostname) && new URLSearchParams(location.search).has('dev')) window.__t = { DB, S, C, T, go, train, setPly, get now() { return now; }, get B() { return B; }, get P() { return P; } }; // for tests
