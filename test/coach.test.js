import test from 'node:test'; import assert from 'node:assert'; import { createRequire } from 'node:module';
import { Chess } from 'chess.js'; import * as C from '../web/coach.js'; import { Engine } from '../web/uci.js';
const req = createRequire(import.meta.url); let sf, eng;
test.before(() => { let e; sf = req('stockfish')('lite-single', (l) => e && e.line(l)); e = eng = new Engine((s) => sf.sendCommand ? sf.sendCommand(s) : sf.processCommand(s)); });
test.after(() => sf.terminate());
const game = (san, me, o = {}) => { const ch = new Chess(); san.split(' ').forEach((m) => ch.move(m)); return { id: 'g' + san.length + me, at: 1e12, me, opp: 'x', result: 'loss', moves: ch.history({ verbose: true }).map(C.uci), ...o }; };
const run = (g) => C.analyse(g, (f) => eng.ask(f));
test('exchange math', () => {
  const a = new Chess('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'); assert.equal(C.captures(a)[0].gain, 1);
  const b = new Chess('4k3/8/4p3/3p4/8/8/8/3QK3 w - - 0 1'); assert.equal(C.captures(b).length, 0);
});
test('win chance and mates', () => { assert.equal(C.win(99999, 'b'), 0); assert.equal(C.win(-99998, 'b'), 100); assert.ok(Math.abs(C.win(0) - 50) < 1e-9); assert.equal(C.mateIn(-99998), 2); });
test('scholar’s mate is named as a missed mate threat', async () => {
  const g = await run(game('e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#', 'b')), m = C.worst(g); assert.equal(m.kind, 'mate'); assert.equal(m.sq, 'f7'); assert.equal(m.seen, 'f7'); assert.equal(m.ply, 6);
  const p = C.puzzlesFrom(g)[0]; assert.equal(p.played, 'g8f6'); assert.equal(new Chess(p.fen).turn(), 'b'); assert.equal(p.prev, 'f1c4');
  assert.equal(g.ev.at(-1), 100000);
});
test('the bait game from the mock-up', async () => { const g = await run(game('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#', 'w')); assert.ok(!C.clean(g)); assert.ok(g.moments.some((m) => m.ply === 9)); assert.ok(g.moments.some((m) => m.ply === 13 && m.kind === 'mate')); const pos = C.positions(g); for (let i = 0; i <= g.moves.length; i++) { const x = C.explain(g, pos, i); assert.ok(x.title && x.text && !/undefined|null|NaN/.test(JSON.stringify(x)), i + JSON.stringify(x)); } });
test('hanging, ignored and free pieces', async () => {
  const h = await run(game('e4 e5 Nf3 Nc6 Ng5 h6 a3 hxg5', 'w')); assert.ok(h.moments.some((m) => m.ply === 7 && m.kind === 'threat' && m.sq === 'g5'), JSON.stringify(h.moments));
  const q = await run(game('e4 e5 Qg4 d6 Qxg7 Bxg7', 'w')); assert.ok(q.moments.some((m) => m.ply === 5 && m.kind === 'hang' && m.sq === 'g7'), JSON.stringify(q.moments));
  const f = await run(game('e4 e5 Nf3 Qh4 a3 Qd8', 'w')); assert.ok(f.moments.some((m) => m.ply === 5 && m.kind === 'free' && m.sq === 'h4'), JSON.stringify(f.moments));
  assert.ok(f.loose.some(([i, s]) => i === 4 && s.includes('h4')));
});
test('a good game stays clean', async () => { assert.ok(C.clean(await run(game('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O', 'w')))); });
test('puzzle spacing', () => { const p = { box: 0, tries: 0, right: 0 }; assert.equal(C.review(p, true, 0), 1); assert.equal(C.review(p, true, 0), 3); assert.equal(C.review(p, true, 0), 7); assert.equal(C.review(p, false, 0), 1); assert.equal(p.box, 0); assert.equal(C.review(p, true, 0), 1); });
test('chess.com intake', () => {
  const raw = { url: 'https://www.chess.com/game/live/1', rules: 'chess', time_class: 'rapid', end_time: 1766000000, white: { username: 'Mike', rating: 201, result: 'checkmated' }, black: { username: 'Bob', rating: 210, result: 'win' }, pgn: '[Event "Live Chess"]\n[White "Mike"]\n[Black "Bob"]\n[Result "0-1"]\n[ECO "B00"]\n[ECOUrl "https://www.chess.com/openings/Kings-Pawn-Opening-Barnes-Defense-2.d4"]\n\n1. f3 {[%clk 0:09:59]} 1... e5 {[%clk 0:09:58.3]} 2. g4 {[%clk 0:09:55]} 2... Qh4# {[%clk 0:09:50]} 0-1' };
  const g = C.intake(raw, 'mike'); assert.equal(g.me, 'w'); assert.equal(g.result, 'loss'); assert.equal(g.how, 'checkmated'); assert.equal(g.opening, 'Kings Pawn Opening Barnes'); assert.equal(g.moves.length, 4);
  assert.equal(C.intake({ ...raw, rules: 'bughouse' }, 'mike'), null); assert.equal(C.intake({ ...raw, pgn: 'garbage((' }, 'mike'), null); assert.equal(C.intake(raw, 'nobody'), null);
});
test('checkmate drills start legal and winnable', async () => { for (const t of ['rr', 'q', 'r']) for (let i = 0; i < 15; i++) { const ch = new Chess(C.drillFen(t)); assert.equal(ch.turn(), 'w'); assert.ok(!ch.isGameOver()); } const r = await eng.ask(C.drillFen('q'), 14); assert.ok(C.win(r.s) > 80, String(r.s)); });
test('black’s scores are from White’s side', async () => { const r = await eng.ask('4k3/8/8/q7/8/8/8/6K1 b - - 0 1'); assert.ok(r.s < -500); });
test('opponents only play legal moves and get stronger', async () => {
  const ask = (f, d, n) => eng.ask(f, d, n); let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const match = async (a, b, n) => { let pts = 0; for (let i = 0; i < n; i++) { const ch = new Chess(), hi = i % 2 ? 'b' : 'w'; while (!ch.isGameOver() && ch.history().length < 160) ch.move(C.fromUci(await C.reply(ch.fen(), ch.turn() === hi ? b : a, ask, rnd))); const m = ch.isCheckmate() ? (ch.turn() === hi ? 0 : 1) : .5; pts += m; } return pts / n; };
  for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4]]) { const s = await match(a, b, 12); console.log(C.LEVELS[b].name, 'vs', C.LEVELS[a].name, s); assert.ok(s > .5, b + ' ' + s); }
});
