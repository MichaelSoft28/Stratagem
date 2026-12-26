import * as T from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import RAW from './pieces.js';

const $ = (i) => document.getElementById(i), calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const io = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, out = (t) => 1 - Math.pow(1 - t, 4);

/* ---------- looks: each one changes material, light, air and type ---------- */
const LOOKS = {
  day: { sky: ['#e9dfcf', '#f6efe3'], fog: .004, light: true, white: { color: '#efdcb8', roughness: .5, clearcoat: .25, clearcoatRoughness: .5 }, black: { color: '#2b1c15', roughness: .45, clearcoat: .3, clearcoatRoughness: .4 },
    sqL: '#cda36a', sqD: '#7b482a', vein: '#7a4a28', frame: { color: '#5a3520', roughness: .6, metalness: 0 }, inlay: '#c08a55', key: ['#fff1dc', 215], rim: ['#ffffff', 50], fill: ['#f3e2cc', .42], env: ['#ffffff', '#fff2dd'], envI: .34, hurt: '#c42a10', glow: '#1f7f5c', expo: 1.0,
    calm: { sqL: '#c89d63', sqD: '#794628', last: '#eebb1e', pick: '#2f9e74', dot: '#24160c', key: 330, rim: 60, fill: .5 } },
  night: { calm: { sqL: '#93a5b8', sqD: '#4a5d72', last: '#f0b429', pick: '#35c79a', dot: '#0b1118', key: 430, rim: 90, fill: 1.1, black: '#191e26', white: '#e9dbbb' }, sky: ['#05070b', '#2b3a4c'], fog: .034, white: { color: '#cdb893', roughness: .34, clearcoat: .7, clearcoatRoughness: .16 }, black: { color: '#0b0d11', roughness: .2, clearcoat: 1, clearcoatRoughness: .08 },
    sqL: '#5f6b77', sqD: '#0e1319', vein: '#93a4b5', frame: { color: '#0b0e13', roughness: .3, metalness: .2 }, inlay: '#5a6978', key: ['#dfeaff', 330], rim: ['#7fb0ff', 260], fill: ['#4a627d', .5], env: ['#cfe0ff', '#5d86b8'], envI: .55, hurt: '#ff3b1f', glow: '#9cc6ff', expo: 1.05 },
  gilded: { calm: { sqL: '#d3c9b0', sqD: '#3f6a58', last: '#e2ac3a', pick: '#58c08f', dot: '#06130e', key: 400, rim: 80, fill: 1.1, black: '#12231c' }, sky: ['#030907', '#1c4032'], fog: .03, white: { color: '#d8a748', roughness: .24, metalness: 1, clearcoat: .2 }, black: { color: '#04120d', roughness: .16, clearcoat: 1, clearcoatRoughness: .06 },
    sqL: '#cfc6b2', sqD: '#0c3024', vein: '#d3ad62', frame: { color: '#06130e', roughness: .22, metalness: .1 }, inlay: '#d8a748', key: ['#ffe2b0', 300], rim: ['#ffb75a', 210], fill: ['#2c5a48', .6], env: ['#ffe9c7', '#d59b4a'], envI: .8, hurt: '#ff5a1f', glow: '#ffcf7d', expo: 1.0 },
  silk: { calm: { sqL: '#eab3a8', sqD: '#a83a3a', last: '#f3c04a', pick: '#4fae8a', dot: '#2a0508', key: 400, rim: 80, fill: 1.1, black: '#1c0d0f' }, sky: ['#4c0209', '#d3202c'], fog: .03, white: { color: '#fbf3ee', roughness: .16, clearcoat: 1, clearcoatRoughness: .05 }, black: { color: '#0c0506', roughness: .14, clearcoat: 1, clearcoatRoughness: .05 },
    sqL: '#e9463f', sqD: '#6d0610', vein: '#ff8d7e', frame: { color: '#560309', roughness: .2, metalness: 0 }, inlay: '#ff9d8d', key: ['#fff0ea', 330], rim: ['#ff6a5c', 260], fill: ['#c2242c', 1.5], env: ['#ffffff', '#ff5a4d'], envI: .7, hurt: '#ffb03a', glow: '#ffe3d8', expo: 1.0 },
};
let look = 'day', calmOn = false, calmK = 0;

const renderer = new T.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, .1, 400);
scene.fog = new T.FogExp2('#000', .03);
const composer = new EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4, stencilBuffer: true, resolveDepthBuffer: false, resolveStencilBuffer: false }));
const bloom = new UnrealBloomPass(new T.Vector2(4, 4), .22, .6, .95);
composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(new OutputPass());

/* backdrop: a soft pool of light behind the board */
const sky = new T.Mesh(new T.SphereGeometry(60, 32, 24), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
  uniforms: { a: { value: new T.Color() }, b: { value: new T.Color() }, h: { value: new T.Color() }, d: { value: 0 }, f: { value: new T.Color() }, dir: { value: new T.Vector3(0, .08, -1) } },
  vertexShader: 'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform vec3 a,b,h,f,dir;uniform float d;varying vec3 v;float r(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}void main(){float g=pow(max(dot(normalize(v),normalize(dir)),0.),5.);vec3 c=mix(a,mix(b,h*.35,d*.75),g*.85);c=mix(f,c,smoothstep(-.02,.22,v.y));c+=(r(gl_FragCoord.xy)-.5)*.008;gl_FragColor=vec4(c,1.);}' }));
scene.add(sky);

const key = new T.SpotLight('#fff', 300, 40, .5, .75, 2); key.position.set(-6, 11, 5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.radius = 5;
const rim = new T.SpotLight('#fff', 200, 40, .7, 1, 2); rim.position.set(7, 5, -9);
const fill = new T.HemisphereLight('#fff', '#000', .5), hurt = new T.PointLight('#f30', 0, 9, 2); hurt.position.set(1.5, 1.6, 2.4);
scene.add(key, key.target, rim, rim.target, fill, hurt);

/* studio reflections */
const pm = new T.PMREMGenerator(renderer);
function studio(l) {
  const s = new T.Scene(); s.background = new T.Color(l.sky[0]).multiplyScalar(.6);
  const pane = (c, i, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  pane(l.env[0], 9, 3, 9, -8, 4, 3); pane(l.env[1], 7, 2, 10, 8, 3, -4); pane(l.env[0], 5, 8, 2.5, 0, 9, 0); pane(l.env[1], 3, 9, 1.2, 0, 1.5, 9);
  return pm.fromScene(s, .02).texture;
}

/* board */
function marble(l) {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d'); let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const x = f * 256, y = r * 256, light = (r + f) % 2 === 0; g.save(); g.beginPath(); g.rect(x, y, 256, 256); g.clip(); g.fillStyle = light ? l.sqL : l.sqD; g.fillRect(x, y, 256, 256);
    for (let k = 0; k < 5; k++) { const q = g.createRadialGradient(x + R() * 256, y + R() * 256, 0, x + R() * 256, y + R() * 256, 170); q.addColorStop(0, light ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.05)'); q.addColorStop(1, 'transparent'); g.fillStyle = q; g.fillRect(x, y, 256, 256); }
    g.strokeStyle = l.vein; for (let k = 0; k < 4; k++) { g.globalAlpha = .08 + R() * .22; g.lineWidth = .6 + R() * 1.8; let a = x + R() * 256, b = y - 10, d = R() * 2 - 1; g.beginPath(); g.moveTo(a, b); while (b < y + 270) { a += d * 14 + (R() - .5) * 26; b += 16 + R() * 14; g.lineTo(a, b); } g.stroke(); }
    g.restore();
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 16; return t;
}
function plain(l, a, b) {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d'); let s = 97; const R = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const x = f * 256, y = r * 256, dk = (r + f) % 2; g.fillStyle = dk ? b : a; g.fillRect(x, y, 256, 256); if (!l.light) continue;
    g.save(); g.beginPath(); g.rect(x, y, 256, 256); g.clip(); for (let k = 0; k < 20; k++) { g.strokeStyle = dk ? 'rgba(45,20,6,.13)' : 'rgba(130,82,38,.10)'; g.lineWidth = 1 + R() * 5; const v = y + R() * 256; g.beginPath(); g.moveTo(x, v); g.bezierCurveTo(x + 80, v + R() * 26 - 13, x + 176, v + R() * 26 - 13, x + 256, v + R() * 14 - 7); g.stroke(); } g.restore(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 16; return t;
}
let maps = {};
const plane = new T.PlaneGeometry(8, 8).rotateX(-Math.PI / 2);
const mask = new T.Mesh(plane, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: T.AlwaysStencilFunc, stencilZPass: T.ReplaceStencilOp })); mask.renderOrder = 1;
const topMat = new T.MeshPhysicalMaterial({ roughness: .42, specularIntensity: .45, transparent: true, opacity: .82 });
const top = new T.Mesh(plane, topMat); top.renderOrder = 3; top.receiveShadow = true;
const ring = (o, i, h, y, m) => { const s = new T.Shape(), a = o / 2, r = .12; s.moveTo(-a + r, -a); s.lineTo(a - r, -a); s.quadraticCurveTo(a, -a, a, -a + r); s.lineTo(a, a - r); s.quadraticCurveTo(a, a, a - r, a); s.lineTo(-a + r, a); s.quadraticCurveTo(-a, a, -a, a - r); s.lineTo(-a, -a + r); s.quadraticCurveTo(-a, -a, -a + r, -a); const p = new T.Path(), b = i / 2; p.moveTo(-b, -b); p.lineTo(-b, b); p.lineTo(b, b); p.lineTo(b, -b); p.closePath(); s.holes.push(p); const e = new T.Mesh(new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: .025, bevelThickness: .025, bevelSegments: 4 }).rotateX(-Math.PI / 2), m); e.position.y = y; e.castShadow = e.receiveShadow = true; return e; };
const frameMat = new T.MeshPhysicalMaterial({ clearcoat: .35, clearcoatRoughness: .4 }), inMat = new T.MeshStandardMaterial({ metalness: 1, roughness: .25 });
const under = new T.Mesh(new T.BoxGeometry(8.1, .1, 8.1), new T.MeshBasicMaterial({ color: '#000', stencilWrite: true, stencilRef: 1, stencilFunc: T.EqualStencilFunc, depthTest: false, depthWrite: false })); under.position.y = -.5; under.renderOrder = 1.5;
const groundMat = new T.MeshStandardMaterial({ roughness: .75 }), ground = new T.Mesh(new T.CircleGeometry(50, 64).rotateX(-Math.PI / 2), groundMat); ground.position.y = -.62; ground.receiveShadow = true;
scene.add(mask, under, top, ring(9.2, 8.12, .52, -.55, frameMat), ring(8.1, 8.03, .5, -.525, inMat), ground);

/* pieces, with a mirrored twin under the polished board */
const b64 = (s, C) => { const u = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); return new C(u.buffer); };
const GEO = {}; for (const k in RAW) { const g = new T.BufferGeometry(), p = b64(RAW[k].p, Int16Array), f = new Float32Array(p.length); for (let i = 0; i < p.length; i++) f[i] = p[i] / 8192; g.setAttribute('position', new T.BufferAttribute(f, 3)); g.setAttribute('normal', new T.BufferAttribute(b64(RAW[k].n, Int8Array), 3, true)); g.setIndex(new T.BufferAttribute(b64(RAW[k].i, Uint16Array), 1)); GEO[k] = g; }
const MAT = { w: new T.MeshPhysicalMaterial(), b: new T.MeshPhysicalMaterial() }, MIR = {};
for (const s of 'wb') { MIR[s] = new T.MeshPhysicalMaterial(); Object.assign(MIR[s], { stencilWrite: true, stencilRef: 1, stencilFunc: T.EqualStencilFunc }); }
const mirror = new T.Group(); mirror.scale.y = -1; scene.add(mirror);
let landed = () => {}; export const onLand = (f) => landed = f;
const men = [];
function man(s, k) { const m = new T.Mesh(GEO[k], MAT[s]), r = new T.Mesh(GEO[k], MIR[s]); m.castShadow = m.receiveShadow = true; m.rotation.order = 'YXZ'; r.rotation.order = 'YXZ'; r.renderOrder = 2; m.scale.setScalar(0); scene.add(m); mirror.add(r); const p = { s, k, m, r, tw: null, q: null, face: s === 'w' ? 0 : Math.PI }; m.userData.man = p; men.push(p); return p; }
for (const s of 'wb') 'kqrrbbnnpppppppp'.split('').forEach((k) => man(s, k));
const wide = () => 1 + .06 * calmK;
const at = (q) => new T.Vector3('abcdefgh'.indexOf(q[0]) - 3.5, 0, 4.5 - +q[1]);
function send(p, to, o = {}) { // glide a piece somewhere: {pos, tilt, size, turn}
  const m = p.m; p.tw = { t: -(o.delay || 0), d: calm.matches ? .001 : o.dur || 1, arc: o.arc ?? .5, a: { p: m.position.clone(), x: m.rotation.x, y: m.rotation.y, s: m.scale.x / wide() }, b: { p: to.pos || m.position.clone(), x: to.tilt || 0, y: to.turn ?? p.face, s: to.size ?? 1 } };
  if (m.scale.x < .01) { p.tw.a.p = p.tw.b.p.clone().setY(3.5); p.tw.a.y = p.tw.b.y; p.tw.arc = 0; }
}
const kill = (p, delay = 0) => { const v = p.m.position; send(p, { pos: new T.Vector3(v.x + .5, .12, v.z + (p.s === 'w' ? .5 : -.5)), tilt: 1.45, size: 0 }, { dur: 1.1, arc: .15, delay }); };

/* light beams, legal-move dots and square marks */
const tone = (t) => t === 'glow' ? (calmOn ? LOOKS[look].calm.pick : LOOKS[look].glow) : LOOKS[look].hurt;
const beamMat = () => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { c: { value: new T.Color() }, t: { value: 0 }, o: { value: 0 }, g: { value: 3 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;uniform float t,o,g;varying vec2 u;void main(){float p=.35+.65*pow(fract(u.x*2.-t),3.);gl_FragColor=vec4(c*g*mix(p,1.,step(g,2.)*.6),o*mix(1.,.55+.45*p,step(g,2.)));}' });
const beams = Array.from({ length: 4 }, () => { const m = new T.Mesh(new T.BufferGeometry(), beamMat()); m.renderOrder = 6; m.visible = false; m.userData = { on: 0, tone: 'hurt' }; scene.add(m); return m; });
const tint = () => beams.forEach((b) => b.material.uniforms.c.value.set(tone(b.userData.tone)));
export function setBeams(list = []) { beams.forEach((m, i) => { const b = list[i]; m.userData.on = b ? 1 : 0; if (!b) return; m.geometry.dispose(); const A = at(b[0]).setY(.5), B = at(b[1]).setY(.35), M = A.clone().lerp(B, .5).setY(.55 + A.distanceTo(B) * .12); m.geometry = new T.TubeGeometry(new T.QuadraticBezierCurve3(A, M, B), 24, .04, 10); m.userData.tone = b[2] || 'hurt'; m.material.uniforms.o.value = 0; }); tint(); }
const ringMark = (tone) => { const m = new T.Mesh(new T.RingGeometry(.385, .485, 64).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })); m.position.y = .015; m.renderOrder = 5; m.userData = { on: false, tone }; scene.add(m); return m; };
const mark = ringMark('hurt'), pickRing = ringMark('glow');
const setRing = (r, q, tn) => { r.userData.on = !!q; if (tn) r.userData.tone = tn; if (q) { const v = at(q); r.position.set(v.x, .015, v.z); } r.material.color.set(tone(r.userData.tone)).multiplyScalar(calmOn || LOOKS[look].light ? 1 : 2); };
export const setMark = (q, tone = 'hurt') => setRing(mark, q, tone);
const picked = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: .8, depthWrite: false })); picked.position.y = .009; picked.renderOrder = 4; picked.visible = false; scene.add(picked);
const trail = [0, 1].map(() => { const m = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: .2, depthWrite: false, toneMapped: false })); m.position.y = .008; m.renderOrder = 4; m.visible = false; scene.add(m); return m; });
export function setLast(a, b) { [a, b].forEach((q, i) => { trail[i].visible = !!q; if (q) { const v = at(q); trail[i].position.set(v.x, .008, v.z); } }); }
const dots = Array.from({ length: 28 }, () => { const m = new T.Mesh(new T.CircleGeometry(.15, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false, toneMapped: false })); m.position.y = .02; m.renderOrder = 5; m.visible = false; scene.add(m); return m; });
const over = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: .7, depthWrite: false })); over.position.y = .011; over.renderOrder = 4; over.visible = false; scene.add(over);
let held = null, dropped = null; // held = the piece in your hand
function carry(dt) { // follow the hand with a little weight, and swing as it goes
  const p = held, m = p.m, k = calm.matches ? 1 : 1 - Math.exp(-dt * 20), x = m.position.x, z = m.position.z; p.tw = null; m.position.x = mix(x, p.to.x, k); m.position.z = mix(z, p.to.z, k); m.position.y = mix(m.position.y, .62, calm.matches ? 1 : 1 - Math.exp(-dt * 14));
  const vx = (m.position.x - x) / Math.max(dt, .004), vz = (m.position.z - z) / Math.max(dt, .004), s = p.s === 'w' ? 1 : -1, q = 1 - Math.exp(-dt * 9), lim = (v) => calm.matches ? 0 : clamp(v * .045, -.42, .42); m.rotation.x = mix(m.rotation.x, lim(vz) * s, q); m.rotation.z = mix(m.rotation.z, -lim(vx) * s, q); }
let targets = [];
export function select(q, to = []) { targets = to.map((m) => m.to); setRing(pickRing, calmOn ? null : q); picked.visible = !!q && calmOn; if (q) { const v = at(q); picked.position.set(v.x, .009, v.z); } dots.forEach((d, i) => { d.visible = !!to[i]; if (to[i]) { const v = at(to[i].to); d.position.set(v.x, .02, v.z); d.scale.setScalar(to[i].captured ? 3 : 1); } });
  men.forEach((p) => { if (!p.q || p === held) return; const up = p.q === q ? .3 : 0, y = p.tw ? p.tw.b.p.y : p.m.position.y; if (Math.abs(y - up) > .01) send(p, { pos: at(p.q).setY(up) }, { dur: .35, arc: 0 }); }); }

/* weak-spot towers */
const towers = []; const tg = new T.BoxGeometry(.8, 1, .8).translate(0, .5, 0);
for (let i = 0; i < 64; i++) { const m = new T.Mesh(tg, new T.MeshPhysicalMaterial({ roughness: .2, clearcoat: 1, clearcoatRoughness: .1 })); m.position.set(i % 8 - 3.5, 0, (i >> 3) - 3.5); m.scale.y = .001; m.visible = false; m.castShadow = m.receiveShadow = true; m.userData = { q: 'abcdefgh'[i % 8] + (8 - (i >> 3)), h: 0, n: 0 }; scene.add(m); towers.push(m); }

/* dust in the light */
const dustG = new T.BufferGeometry(), dp = new Float32Array(900); for (let i = 0; i < 900; i += 3) { dp[i] = (Math.random() - .5) * 16; dp[i + 1] = Math.random() * 6; dp[i + 2] = (Math.random() - .5) * 16; } dustG.setAttribute('position', new T.BufferAttribute(dp, 3));
const dc = document.createElement('canvas'); dc.width = dc.height = 32; { const g = dc.getContext('2d'), q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(1, 'transparent'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); }
const dust = new T.Points(dustG, new T.PointsMaterial({ size: .045, map: new T.CanvasTexture(dc), transparent: true, opacity: .4, depthWrite: false, blending: T.AdditiveBlending })); dust.renderOrder = 7; scene.add(dust);

function dress(n) {
  look = n; const l = LOOKS[n]; document.body.dataset.look = n;
  for (const s of ['white', 'black']) for (const m of [MAT[s[0]], MIR[s[0]]]) { m.setValues({ metalness: 0, clearcoat: 0, clearcoatRoughness: 0, ...l[s] }); m.envMapIntensity = l.envI * (m === MIR[s[0]] ? .8 : 1); }
  for (const k in maps) maps[k].dispose(); maps = { calm: plain(l, l.calm.sqL, l.calm.sqD), show: l.light ? plain(l, l.sqL, l.sqD) : marble(l) }; frameMat.setValues(l.frame); inMat.color.set(l.inlay); groundMat.color.set(l.sky[0]).lerp(new T.Color(l.sky[1]), .25);
  topMat.envMapIntensity = l.envI * .6; frameMat.envMapIntensity = l.envI;
  sky.material.uniforms.a.value.set(l.sky[0]); sky.material.uniforms.b.value.set(l.sky[1]); sky.material.uniforms.h.value.set(l.hurt); scene.fog.color.set(l.sky[0]).lerp(new T.Color(l.sky[1]), .18); scene.fog.density = l.fog; sky.material.uniforms.f.value.copy(scene.fog.color);
  key.color.set(l.key[0]); rim.color.set(l.rim[0]); fill.color.set(l.fill[0]); fill.groundColor.set(l.sky[0]); fill.intensity = l.fill[1]; hurt.color.set(l.hurt); dust.material.color.set(l.glow); 
  setCalm(calmOn); scene.environment?.dispose(); scene.environment = studio(l); renderer.toneMappingExposure = l.expo;
  document.querySelectorAll('[data-look-to]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lookTo === n)); paintTowers();
}
/* calm = a board you have to read: matte, evenly lit, soft shadows, no reflections, shorter pieces */
export function setCalm(on) {
  calmOn = on; document.body.toggleAttribute('data-calm', on); const l = LOOKS[look], q = l.calm;
  topMat.map = on ? maps.calm : maps.show; Object.assign(topMat, on ? { roughness: 1, specularIntensity: 0, opacity: 1, transparent: false } : { roughness: .42, specularIntensity: .45, opacity: l.light ? .95 : .82, transparent: true }); topMat.needsUpdate = true;
  mirror.visible = !on; mask.visible = under.visible = !on; bloom.enabled = !on && !l.light; dust.visible = !on; scene.fog.density = on ? 0 : l.fog;
  for (const s of 'wb') { const c = l[s === 'w' ? 'white' : 'black'], m = MAT[s]; m.setValues({ metalness: 0, clearcoat: 0, clearcoatRoughness: 0, ...c }); if (on) { m.setValues({ roughness: .55, clearcoat: .12, clearcoatRoughness: .5, metalness: (c.metalness || 0) * .35, color: (s === 'w' ? q.white : q.black) || c.color }); } }
  key.position.set(...(on ? [-5, 16, 5] : [-6, 11, 5])); key.penumbra = on ? 1 : .75; key.angle = on ? .55 : .5; key.shadow.radius = on ? 8 : 5; key.shadow.intensity = on ? .45 : l.light ? .6 : 1;
  const flat = on || l.light, B = flat ? T.NormalBlending : T.AdditiveBlending; for (const m of [...beams, mark, pickRing]) { m.material.blending = B; m.material.needsUpdate = true; } beams.forEach((b) => b.material.uniforms.g.value = flat ? 1.25 : 3);
  for (const x of [mark, pickRing]) x.material.color.set(tone(x.userData.tone)).multiplyScalar(flat ? 1 : 2); tint();
  trail.forEach((d) => { d.material.color.set(on ? q.last : l.glow); d.material.opacity = on ? .8 : .2; }); picked.material.color.set(q.pick); over.material.color.set(q.pick); dots.forEach((d) => { d.material.color.set(on ? q.dot : l.glow); d.material.opacity = on ? .62 : .85; });
}
function paintTowers() { const l = LOOKS[look]; towers.forEach((m) => { m.material.color.set(l.black.color).lerp(new T.Color(l.hurt), clamp(m.userData.heat || 0, 0, 1) * .85); m.material.emissive.set(l.hurt); m.material.emissiveIntensity = (m.userData.heat || 0) * .18; m.material.envMapIntensity = .35; }); }

/* camera. Every shot is written from White's side and turned around for Black. */
const tall = () => innerWidth / innerHeight < 1.25;
/* Work out where the board goes: beside the text in wide windows, above it in squarish ones, whichever makes it bigger. */
const fitCam = new T.PerspectiveCamera(18.8, 1, .1, 400), edge = []; for (const x of [-4.65, 4.65]) for (const z of [-4.65, 4.65]) edge.push(new T.Vector3(x, -.56, z), new T.Vector3(x, .02, z)); for (const x of [-3.9, 3.9]) edge.push(new T.Vector3(x, 1.1, -3.5)); edge.push(new T.Vector3(0, 1.45, -3.5));
let need = 320; export const reserve = (n) => need = n; // how much height the words need below the board
function seat(high) {
  const w = innerWidth, h = innerHeight, head = Math.max(78, document.querySelector('.top').getBoundingClientRect().bottom + (w < 760 ? 8 : -4)), left = Math.min(540, w * .44), low = Math.min(need + (w < 760 ? 30 : 0), h * (w < 760 ? .54 : .46));
  const side = { x: left, y: head, w: w - left - 24, h: h - head - 26 }, stack = { x: 20, y: head, w: w - 40, h: h - head - low }, fits = (r) => Math.min(r.w / 10.6, r.h / 8.2), st = fits(stack) > fits(side), R = st ? stack : side, b = document.body;
  b.toggleAttribute('data-stack', st); b.style.setProperty('--panel', Math.round(left - 66) + 'px'); b.style.setProperty('--cut', Math.round(R.y + R.h + 6) + 'px');
  return aim(R, high ? new T.Vector3(0, .958, .286) : new T.Vector3(0, .8, .6));
}
function spots() { // the weak-spot board: beside the words, or in whatever room is left above them
  const w = innerWidth, h = innerHeight, box = document.querySelector('#habits').getBoundingClientRect(), head = document.querySelector('.top').getBoundingClientRect().bottom;
  return tall() ? aim({ x: 20, y: head + 12, w: w - 40, h: Math.max(110, box.top - head - 22) }, new T.Vector3(0, .735, .678)) : aim({ x: box.right + 24, y: head + 34, w: w - box.right - 54, h: h - head - 130 }, new T.Vector3(-.4, .66, .636).normalize());
}
function aim(R, dir) {
  const w = innerWidth, h = innerHeight, v = new T.Vector3(); let d = 30, B; fitCam.aspect = w / h; fitCam.updateProjectionMatrix();
  for (let n = 0; n < 6; n++) { fitCam.position.copy(dir).multiplyScalar(d); fitCam.lookAt(0, 0, 0); fitCam.updateMatrixWorld(); B = [1e9, 1e9, -1e9, -1e9]; for (const p of edge) { v.copy(p).project(fitCam); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; B = [Math.min(B[0], x), Math.min(B[1], y), Math.max(B[2], x), Math.max(B[3], y)]; } d *= Math.max((B[2] - B[0]) / R.w, (B[3] - B[1]) / R.h); }
  return [[dir.x * d, dir.y * d, dir.z * d], [0, 0, 0], 18.8, [R.x + R.w / 2 - (B[0] + B[2]) / 2, R.y + R.h / 2 - (B[1] + B[3]) / 2]];
}
const VIEWS = { get board() { return seat(false); }, get high() { return seat(true); }, get habits() { return spots(); } };
const TVIEWS = { get board() { return seat(false); }, get high() { return seat(true); }, get habits() { return spots(); } };
const view = { p: new T.Vector3(-9, 5, 14), t: new T.Vector3(0, 1, 0), f: 40, o: [0, 0] }; let fly = null, yaw = 0, pit = 0, yT = 0, pT = 0, mx = 0, my = 0, lastShot = null;
export function shoot(shot, d = 2.1) { lastShot = shot; const g = shot(); fly = { t: 0, d: calm.matches ? .001 : d, p: view.p.clone(), q: view.t.clone(), f: view.f, P: new T.Vector3(...g[0]), Q: new T.Vector3(...g[1]), F: g[2], o: view.o.slice(), O: g[3] || [0, 0] }; yT = pT = 0; fly.swing = fly.p.z * fly.P.z < 0 && fly.p.distanceTo(fly.P) > 12; }
/* square names along the near edges, for whichever side you sit on */
const labels = {}; for (const s of 'wb') { const G = labels[s] = new T.Group(); for (let i = 0; i < 16; i++) { const row = i > 7, n = i % 8, cv = document.createElement('canvas'); cv.width = cv.height = 96; const x = cv.getContext('2d'); x.font = '600 62px "Albert Sans",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(row ? String(s === 'w' ? n + 1 : 8 - n) : 'abcdefgh'[s === 'w' ? n : 7 - n], 48, 52);
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const m = new T.Mesh(new T.PlaneGeometry(.42, .42).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: t, transparent: true, opacity: .8, depthWrite: false, toneMapped: false })); m.position.set(row ? -4.32 : n - 3.5, .025, row ? 3.5 - n : 4.32); m.renderOrder = 5; G.add(m); } if (s === 'b') G.rotation.y = Math.PI; G.visible = false; scene.add(G); }
export const setSide = (s) => { for (const k in labels) labels[k].visible = k === s; };
const turn = (g, side) => side === 'b' ? [[-g[0][0], g[0][1], -g[0][2]], [-g[1][0], g[1][1], -g[1][2]], g[2], g[3]] : g;
export const shots = {
  view: (n, side = 'w') => () => turn((tall() ? TVIEWS : VIEWS)[n], side),
  king: (q, side) => () => { const v = at(q), k = side === 'b' ? -1 : 1; return tall() ? [[v.x + 3.1 * k, 3, v.z - 7.4 * k], [v.x + .5 * k, .75, v.z - .9 * k], 36, [0, -innerHeight * .17]] : [[v.x + 3.1 * k, 2.5, v.z - 6.4 * k], [v.x + 1.75 * k, .75, v.z - .9 * k], 34]; },
  near: (q, side) => () => { if (tall()) return turn(TVIEWS.board, side); const v = at(q), k = side === 'b' ? -1 : 1, x = v.x * k, z = v.z * k; return turn([[x * .3 - 5.2, 5.2, z + 7.6], [x * .8 - 2.3, .1, z * .6], 32], side); },
  rank: (i) => () => { const x = -3 + i * 1.5, h = [.62, .85, 1, .9, 1.1][i]; return tall() ? [[x - 1.6, h + .7, 6.4], [x, h, 0], 34, [0, -innerHeight * .16]] : [[x - 2.3, h + .55, 5.3], [x - 1.1, h, 0], 31]; },
};

/* put any position on the board, moving as few pieces as possible */
export function setBoard(fen, o = {}) {
  const want = []; fen.split(' ')[0].split('/').forEach((row, r) => { let f = 0; for (const c of row) if (/\d/.test(c)) f += +c; else want.push({ s: c < 'a' ? 'w' : 'b', k: c.toLowerCase(), q: 'abcdefgh'[f++] + (8 - r) }); });
  const free = new Set(men), use = (w, p) => { w.p = p; free.delete(p); };
  for (const w of want) { const p = men.find((m) => free.has(m) && m.q === w.q && m.s === w.s && m.k === w.k); if (p) use(w, p); }
  for (const w of want) if (!w.p) { const v = at(w.q), c = [...free].filter((m) => m.s === w.s && m.k === w.k).sort((a, b) => (a.q ? 0 : 1) - (b.q ? 0 : 1) || a.m.position.distanceTo(v) - b.m.position.distanceTo(v)); use(w, c[0] || man(w.s, w.k)); }
  for (const p of free) if (p.m.scale.x <= .01) { p.q = null; p.tw = null; } else if (p.q || p.m.scale.x > .01 && !(p.tw && p.tw.b.s === 0)) { p.q = null; kill(p, dropped ? .04 : o.hit || 0); }
  want.forEach((w, i) => { const p = w.p, v = at(w.q); p.q = w.q; const rest = p.tw ? p.tw.b.p.distanceTo(v) < .01 && p.tw.b.s === 1 && !p.tw.b.x : p.m.position.distanceTo(v) < .01 && p.m.scale.x > .99; if (rest) return; const put = p === dropped; send(p, { pos: v }, { dur: put ? .16 : o.dur || .9, arc: put ? 0 : o.arc ?? .55, delay: put ? 0 : (o.wave || 0) * i }); if (put) p.tw.drop = true; }); dropped = null;
}
const sink = (p, i) => { p.q = null; if (p.m.scale.x <= .01) { p.tw = null; p.size = 0; } else send(p, { pos: p.m.position.clone().setY(-.3), size: 0 }, { dur: .7, arc: 0, delay: i * .01 }); };
export const sweep = () => men.forEach(sink);
export function lineup() { const keep = [...'pnbrq'].map((k) => men.find((m) => m.s === 'w' && m.k === k)); men.forEach((p, i) => { const j = keep.indexOf(p); if (j < 0) return sink(p, i); p.q = null; send(p, { pos: new T.Vector3(-3 + j * 1.5, 0, 0), turn: p.k === 'n' ? -.9 : 0 }, { dur: 1.7, arc: 1.2, delay: .2 + j * .1 }); }); }
export function topple(q) { const p = men.find((m) => m.q === q); if (p) { p.q = null; send(p, { pos: at(q).add(new T.Vector3(.1, .4, .1)), tilt: 1.5 }, { dur: 1.5, arc: .1 }); } }
export function ripple(q) { const c = at(q); men.forEach((p) => { if (p.q) send(p, { pos: at(p.q) }, { dur: .7, arc: .18, delay: at(p.q).distanceTo(c) * .09 }); }); }
export function setTowers(counts) { const top = Math.max(3, ...Object.values(counts)); towers.forEach((m) => { const n = counts[m.userData.q] || 0; Object.assign(m.userData, { n, h: n ? .25 + 1.9 * n / top : 0, heat: n / top }); }); paintTowers(); }
let danger = 0, dT = 0; export function setDanger(v, q) { dT = v; if (q) { const a = at(q); hurt.position.set(a.x, 1.4, a.z); } }

/* pointer: drag to look around, tap a square */
let onTap = () => {}, onHover = () => null, onGrab = () => null; export const listen = (t, h, g) => { onTap = t; onHover = h; onGrab = g; };
const slack = (e) => e.pointerType === 'mouse' ? 5 : 12;
const floorAt = (e) => { ray.setFromCamera(new T.Vector2(e.clientX / innerWidth * 2 - 1, 1 - (e.clientY - (e.pointerType === 'touch' ? 44 : 0)) / innerHeight * 2), cam); return ray.ray.intersectPlane(P0, hit); };
const nameAt = (v) => v && Math.abs(v.x) < 4 && Math.abs(v.z) < 4 ? 'abcdefgh'[Math.floor(v.x + 4)] + (8 - Math.floor(v.z + 4)) : null;
function letGo() { const p = held; held = null; over.visible = false; c.style.cursor = 'grab'; if (p && p.q) { send(p, { pos: at(p.q) }, { dur: .28, arc: 0 }); p.tw.drop = true; } }
const ray = new T.Raycaster(), P0 = new T.Plane(new T.Vector3(0, 1, 0), 0), hit = new T.Vector3(); let drag = null;
function squareAt(e) { ray.setFromCamera(new T.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), cam); const tw = ray.intersectObjects(towers.filter((m) => m.visible && m.userData.n))[0]; if (tw) return tw.object.userData.q;
  // overlapping pieces: take the one whose middle is closest to the pointer, not just the one in front
  const spot = []; for (const o of ray.intersectObjects(men.filter((p) => p.q && p.m.scale.x > .5).map((p) => p.m))) { const p = o.object.userData.man; if (!spot.some((s) => s.q === p.q)) { GEO[p.k].boundingBox || GEO[p.k].computeBoundingBox(); spot.push({ q: p.q, y: GEO[p.k].boundingBox.max.y * p.m.scale.y * .3 }); } }
  const v = ray.ray.intersectPlane(P0, hit), sq = v && Math.abs(v.x) < 4 && Math.abs(v.z) < 4 ? 'abcdefgh'[Math.floor(v.x + 4)] + (8 - Math.floor(v.z + 4)) : null;
  if (sq && targets.includes(sq) && !spot.some((s) => s.q === sq)) spot.push({ q: sq, y: 0 }); if (!spot.length) return sq;
  const far = (s) => { const w = at(s.q).setY(s.y).project(cam); return Math.hypot((w.x + 1) / 2 * innerWidth - e.clientX, (1 - w.y) / 2 * innerHeight - e.clientY); }; return spot.sort((a, b) => far(a) - far(b))[0].q; }
export const tap = (q) => onTap(q); export const cursor = (q) => setRing(pickRing, q, 'glow');
const c = $('c'), tip = $('tip'); let hoverAt = 0;
c.onpointerdown = (e) => { if (e.button) return; const q0 = squareAt(e), g = q0 && onGrab(q0); if (g) { held = men.find((p) => p.q === q0); if (held) { held.to = at(q0); drag = { x: e.clientX, y: e.clientY, far: 0, hand: q0, again: g.again }; c.setPointerCapture(e.pointerId); c.style.cursor = 'grabbing'; tip.style.opacity = 0; return; } }
  drag = { x: e.clientX, y: e.clientY, yaw: yT, pit: pT, far: 0 }; c.setPointerCapture(e.pointerId); };
c.onpointermove = (e) => { if (drag && drag.hand) { drag.far = Math.max(drag.far, Math.hypot(e.clientX - drag.x, e.clientY - drag.y)); if (drag.far < slack(e) || !held) return; const v = floorAt(e); if (!v) return; held.to = new T.Vector3(clamp(v.x, -4.6, 4.6), 0, clamp(v.z, -4.6, 4.6)); const q = nameAt(v); over.visible = !!q && targets.includes(q); if (over.visible) { const u = at(q); over.position.set(u.x, .011, u.z); } return; }
  if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far = Math.max(drag.far, Math.hypot(dx, dy)); if (drag.far > 6) { yT = drag.yaw - dx * .006; pT = clamp(drag.pit + dy * .004, -.5, .7); } tip.style.opacity = 0; return; }
  if (e.pointerType !== 'mouse' || e.timeStamp - hoverAt < 50) return; hoverAt = e.timeStamp; const q = squareAt(e), t = q && onHover(q); c.style.cursor = t && t.hand ? 'pointer' : 'grab'; tip.style.opacity = t && t.text ? 1 : 0; if (t && t.text) { tip.textContent = t.text; tip.style.left = clamp(e.clientX, 90, innerWidth - 90) + 'px'; tip.style.top = e.clientY + 'px'; } };
c.onpointerup = (e) => { const d = drag; drag = null; if (d && d.hand) { const q = d.far < slack(e) ? d.hand : nameAt(floorAt(e)), p = held; if (d.far >= slack(e) && q && targets.includes(q)) { held = null; over.visible = false; c.style.cursor = 'grab'; dropped = p; onTap(q); if (dropped) { dropped = null; if (p.q) send(p, { pos: at(p.q) }, { dur: .28, arc: 0 }); } return; }
      if (d.far < slack(e)) { held = null; over.visible = false; c.style.cursor = 'grab'; if (d.again) onTap(d.hand); else send(p, { pos: at(p.q).setY(.3) }, { dur: .2, arc: 0 }); return; } letGo(); onTap(d.hand); return; } if (!d || d.far > slack(e)) return; tip.style.opacity = 0; const q = squareAt(e); if (q) onTap(q); }; c.onpointercancel = () => { if (drag && drag.hand) { const q = drag.hand; letGo(); onTap(q); } drag = null; }; c.onpointerleave = () => tip.style.opacity = 0;
addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; });
export function screen(q) { cam.updateMatrixWorld(); const v = at(q).setY(.05).project(cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }

let sharp = 1, slow = 0, seen = 0; // if frames stay slow, draw a little less sharply
function pace(ms) { if (document.hidden || ms > 400) { seen = slow = 0; return; } seen++; if (ms > 48) slow++; if (seen < 90) return; if (slow > 60 && sharp > .5) { sharp *= .8; const s = lastShot; lastShot = null; size(); lastShot = s; } seen = slow = 0; }
function size() { const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, w < 760 ? 1.5 : 2) * sharp; renderer.setPixelRatio(d); renderer.setSize(w, h, false); composer.setPixelRatio(d); composer.setSize(w, h); cam.aspect = w / h; cam.ox = null; cam.updateProjectionMatrix(); if (lastShot) shoot(lastShot, .6); }
addEventListener('resize', size);
const sp = new T.Spherical(), off = new T.Vector3(); let last0 = performance.now(), time = 0;
function frame(t) { pace(t - last0); const dt = Math.min((t - last0) / 1000, .05); last0 = t; if (!hold) { step1(dt); composer.render(dt); } requestAnimationFrame(frame); }
let hold = false;
function step1(dt) {
  if (!calm.matches) time += dt; const l = LOOKS[look], k = 1 - Math.exp(-dt * 3); calmK = mix(calmK, calmOn ? 1 : 0, calm.matches ? 1 : k); if (Math.abs(calmK - (calmOn ? 1 : 0)) < .001) calmK = calmOn ? 1 : 0;
  if (fly) { fly.t += dt / fly.d; const e = io(clamp(fly.t, 0, 1)); view.p.lerpVectors(fly.p, fly.P, e); if (fly.swing) view.p.x -= Math.sin(e * Math.PI) * 11; view.p.y += Math.sin(e * Math.PI) * Math.min(1.5, fly.p.distanceTo(fly.P) * .12); view.t.lerpVectors(fly.q, fly.Q, e); view.f = mix(fly.f, fly.F, e); view.o = [mix(fly.o[0], fly.O[0], e), mix(fly.o[1], fly.O[1], e)]; if (fly.t >= 1) fly = null; }
  yaw = mix(yaw, yT, 1 - Math.exp(-dt * 7)); pit = mix(pit, pT, 1 - Math.exp(-dt * 7)); const sway = calm.matches ? 0 : 1 - calmK;
  sp.setFromVector3(off.subVectors(view.p, view.t)); sp.theta += yaw + (-mx * .09 + Math.sin(time * .17) * .022) * sway; sp.phi = clamp(sp.phi - pit - (my * .04 + Math.sin(time * .23) * .008) * sway, .15, 1.52); cam.position.setFromSpherical(sp).add(view.t); cam.position.y = Math.max(cam.position.y, .25); cam.lookAt(view.t); if (cam.fov !== view.f || cam.ox !== view.o[0] || cam.oy !== view.o[1]) { cam.fov = view.f; [cam.ox, cam.oy] = view.o; if (cam.ox || cam.oy) cam.setViewOffset(innerWidth, innerHeight, -cam.ox, -cam.oy, innerWidth, innerHeight); else cam.clearViewOffset(); cam.updateProjectionMatrix(); }
  for (const p of men) { const m = p.m; if (p === held) carry(dt); else if (Math.abs(m.rotation.z) > .001) m.rotation.z *= Math.exp(-dt * 14); else m.rotation.z = 0; if (p.tw) { const w = p.tw; w.t += dt; const e = clamp(w.t / w.d, 0, 1), q = io(e); if (w.t > 0) { m.position.lerpVectors(w.a.p, w.b.p, q); m.position.y += Math.sin(e * Math.PI) * w.arc; m.rotation.x = mix(w.a.x, w.b.x, q); m.rotation.y = mix(w.a.y, w.b.y, q); p.size = Math.max(.0001, mix(w.a.s, w.b.s, w.b.s < w.a.s ? q * q * q : out(e))); if (e >= 1) { if ((w.arc > .2 || w.drop) && w.b.s) landed(p); p.tw = null; } } }
    m.scale.set((p.size || 0) * wide(), (p.size || 0) * (1 - .2 * calmK), (p.size || 0) * wide()); m.visible = m.scale.x > .01; p.r.visible = m.visible; if (m.visible) { p.r.position.copy(m.position); p.r.rotation.copy(m.rotation); p.r.scale.copy(m.scale); } }
  for (const m of towers) { m.scale.y = mix(m.scale.y, Math.max(m.userData.h, .001), 1 - Math.exp(-dt * (calm.matches ? 99 : 3.5))); m.visible = m.scale.y > .008; }
  danger = mix(danger, dT, k); sky.material.uniforms.d.value = danger * (1 - calmK) * (l.light ? .25 : 1); off.copy(cam.position).sub(view.t).negate(); sky.material.uniforms.dir.value.set(off.x, Math.abs(off.y) * -.1 + 1.2, off.z); sky.position.copy(cam.position);
  key.intensity = mix(l.key[1] * (1 - danger * .5 * (l.light ? .4 : 1)), l.calm.key, calmK); rim.intensity = mix(l.rim[1], l.calm.rim, calmK); fill.intensity = mix(l.fill[1], l.calm.fill, calmK); hurt.intensity = danger * mix(l.light ? 12 : 26, 5, calmK); key.target.position.lerp(view.t, k); rim.position.set(view.t.x * 2 - cam.position.x * .7 + 3, 5.5, view.t.z * 2 - cam.position.z * .9); rim.target.position.copy(view.t); 
  beams.forEach((b) => { const u = b.material.uniforms; u.t.value = time * .9; u.o.value = mix(u.o.value, b.userData.on, Math.min(1, k * 1.5)); b.visible = u.o.value > .01; }); for (const r of [mark, pickRing]) { r.material.opacity = mix(r.material.opacity, r.userData.on ? mix(.55, .9, calmK) + Math.sin(time * 3) * mix(.25, .1, calmK) : 0, Math.min(1, k * 2)); r.visible = r.material.opacity > .01; }
  dust.rotation.y = time * .012; dust.position.y = Math.sin(time * .2) * .2;
}
export { dress, LOOKS, calm };
export function start(n) { dress(n); size(); requestAnimationFrame((t) => { last0 = t; frame(t); }); }
export const debug = { get parts() { return { held, over, view, T, renderer, scene, cam, composer, bloom, key, men, mirror, MAT, MIR, GEO, topMat, frameMat, groundMat, sky, dust, towers, top, mask, under, ground }; }, settle(n = 160) { hold = true; for (let i = 0; i < n; i++) step1(.04); composer.render(.04); }, resume() { hold = false; } };
