import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), WEB = path.join(ROOT, 'web'), read = (f) => fs.readFileSync(path.join(WEB, f), 'utf8'), req = createRequire(import.meta.url);
const walk = (d, at = '') => fs.readdirSync(path.join(d, at), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(d, path.posix.join(at, e.name)) : [path.posix.join(at, e.name)]);
const OWN = ['app.js', 'boot.js', 'coach.js', 'scene.js', 'store.js', 'sw.js', 'tidy.js', 'uci.js'];
test('the offline list matches the files in web/', () => {
  const src = read('sw.js'), list = [...src.slice(src.indexOf('FILES'), src.indexOf('];')).matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './').sort();
  assert.deepEqual(list, walk(WEB).filter((f) => !/(^|\/)(LICENSE|Copying|sw\.js|index\.html|share\.jpg)/.test(f)).sort());
});
test('the sample games are complete and hold no username', () => { const d = JSON.parse(read('sample.json')); assert.equal(d.user, ''); assert.ok(d.games.length > 10 && d.puzzles.length > 10); assert.ok(d.games.every((g) => g.done && g.id.startsWith('sample-') && g.ev.length === g.moves.length + 1)); });
test('the page only allows its own scripts, and only talks to chess.com', () => {
  const html = read('index.html'), csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1], rule = (k) => csp.split(';').map((x) => x.trim()).find((x) => x.startsWith(k + ' '));
  assert.equal(rule('default-src'), "default-src 'none'"); assert.equal(rule('connect-src'), "connect-src 'self' https://api.chess.com"); assert.ok(!/unsafe-inline|unsafe-eval'|https?:/.test(rule('script-src').replace("'wasm-unsafe-eval'", '')));
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<link'), 'the policy has to come first');
  for (const [, attrs, code] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) if (!attrs.includes('src=')) assert.ok(csp.includes("'sha256-" + crypto.createHash('sha256').update(code).digest('base64') + "'"), 'an inline script has no fingerprint');
  assert.ok(!/\son\w+=/i.test(html)); assert.ok(!/<(script|link)[^>]+(src|href)="(https?:)?\/\//.test(html));
});
test('our code never turns text into HTML or code', () => { for (const f of OWN) assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|DOMParser|srcdoc/.test(read(f)), f); });
test('the included libraries are the official releases', () => {
  const pkg = (n) => { let d = path.dirname(req.resolve(n)); while (!fs.existsSync(path.join(d, 'package.json')) || JSON.parse(fs.readFileSync(path.join(d, 'package.json'))).name !== n) d = path.dirname(d); return d; }, same = (a, b) => assert.ok(fs.readFileSync(path.join(WEB, 'vendor', a)).equals(fs.readFileSync(b)), a);
  same('chess/chess.js', path.join(pkg('chess.js'), 'dist/esm/chess.js')); same('three/three.module.js', path.join(pkg('three'), 'build/three.module.js'));
  for (const f of ['js', 'wasm']) same('stockfish/stockfish-19-lite-single.' + f, path.join(pkg('stockfish'), 'bin/stockfish-19-lite-single.' + f));
  for (const f of walk(path.join(WEB, 'vendor/three/jsm'))) same('three/jsm/' + f, path.join(pkg('three'), 'examples/jsm', f));
});
test('no personal folders, keys or saved progress in the project', () => {
  const files = walk(ROOT).filter((f) => !/^(node_modules|\.git)\//.test(f)); assert.ok(!files.some((f) => /^data\/|\.env|\.db$|\.log$/.test(f)) || !process.env.CI, 'private files');
  for (const f of files.filter((f) => /\.(js|json|html|md|yml|vbs|webmanifest)$/.test(f) && !/vendor|pieces\.js|site\.test\.js/.test(f) && !f.startsWith('data/'))) assert.ok(!/[A-Z]:\\+Users\\|\/Users\/\w|gh[pousr]_\w{20}|sk-ant-|OneDrive/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), f);
});
