// Talks to Stockfish. Works with a browser Worker or anything else that can post lines and hand lines back.
export class Engine {
  constructor(post) { this.post = post; this.q = []; this.cur = null; post('uci'); post('setoption name Hash value 32'); post('isready'); }
  line(l) {
    if (typeof l !== 'string' || !this.cur) return; const c = this.cur;
    if (l.startsWith('info ') && l.includes(' pv ') && !/bound/.test(l)) { const s = /score (cp|mate) (-?\d+)/.exec(l); if (!s) return; let v = +s[2]; if (s[1] === 'mate') v = v > 0 ? 100000 - v : -100000 - v; c.s = c.white ? v : -v; c.pv = l.split(' pv ')[1].trim().split(' '); }
    if (l.startsWith('bestmove')) { const b = l.split(' ')[1]; this.cur = null; c.done({ s: c.s ?? 0, best: b === '(none)' ? null : b, pv: c.pv || [b] }); this.next(); }
  }
  ask(fen, depth = 12, nodes = 200000) { return new Promise((done) => { this.q.push({ fen, depth, nodes, done, white: fen.split(' ')[1] === 'w' }); this.next(); }); }
  next() { if (this.cur || !this.q.length) return; const c = this.cur = this.q.shift(); this.post('position fen ' + c.fen); this.post(`go depth ${c.depth} nodes ${c.nodes}`); }
}
