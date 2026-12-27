// 2026-12-24 の点検の直し（組 H: 裏へ回った人・キー・2本目の指）の確認（node tools/probes/tenken1224-h-logic.mjs。10秒ほど）。偽の画面と偽の時計で本物の render と描き替えを動かす。
//   1行ずつ OK / NG を出し、NG があれば終了コード 1。本物のブラウザの分（席を CPU が代わる・Enter の押しっぱなし）は tenken1224-h-two.mjs。
import { readFileSync } from 'node:fs';

/* ---------- 偽の画面と時計（読み込みより先に置く） ---------- */
const T = { clock: 1000, frames: [], timers: [], texts: [] };
performance.now = () => T.clock;
const D0 = 1.7e12; Date.now = () => D0 + Math.floor(T.clock);
let rs = 11; Math.random = () => { rs = (Math.imul(rs, 1103515245) + 12345) >>> 0; return rs / 4294967296; };
let tid = 0;
const W = 340, HH = 500;
globalThis.requestAnimationFrame = (f) => { T.frames.push({ id: ++tid, f }); return tid; };
globalThis.cancelAnimationFrame = (id) => { T.frames = T.frames.filter((x) => x.id !== id); };
globalThis.setTimeout = (f, ms = 0, ...a) => { T.timers.push({ id: ++tid, at: T.clock + Math.max(0, ms), f: () => f(...a) }); return tid; };
globalThis.clearTimeout = (id) => { T.timers = T.timers.filter((t) => t.id !== id); };
globalThis.setInterval = (f, ms) => { const id = ++tid; const again = () => T.timers.push({ id, at: T.clock + ms, f: () => { again(); f(); } }); again(); return id; };
globalThis.clearInterval = globalThis.clearTimeout;
const pen = () => new Proxy({}, { get: (t, k) => {
  if (k in t) return t[k];
  if (k === 'measureText') return (x) => ({ width: String(x).length * 8 });
  if (k === 'fillText') return (x) => { T.texts.push(String(x)); };
  if (/^create/.test(String(k))) return () => ({ addColorStop() {} });
  if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
  return () => {};
}, set: (t, k, v) => { t[k] = v; return true; } });
class El {
  constructor(tag) { this.tag = tag; this.tagName = String(tag).toUpperCase(); this.children = []; this.parentElement = null; this.style = { setProperty() {}, removeProperty() {} }; this.dataset = {}; this.on = {}; this.textContent = ''; this._cls = new Set(); this.clientWidth = W; this.clientHeight = HH; this.scrollLeft = 0; this.attrs = {}; }
  get parentNode() { return this.parentElement; }
  get firstElementChild() { return this.children[0] ?? null; }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() { const c = this._cls; return { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), contains: (x) => c.has(x), toggle: (x, f = !c.has(x)) => { if (f) c.add(x); else c.delete(x); return f; } }; }
  set innerHTML(v) { this._html = v; for (const c of this.children) if (c instanceof El) c.parentElement = null; this.children = []; }
  get innerHTML() { return this._html ?? ''; }
  append(...a) { for (const x of a) { if (x instanceof El) { x.remove(); x.parentElement = this; } this.children.push(x); } }
  appendChild(x) { this.append(x); return x; }
  prepend(...a) { for (const x of a) { x.parentElement = this; this.children.unshift(x); } }
  insertAdjacentHTML() {}
  insertBefore(x) { this.append(x); return x; }
  remove() { const p = this.parentElement; if (p) p.children = p.children.filter((x) => x !== this); this.parentElement = null; }
  replaceWith(x) { const p = this.parentElement; if (!p) return; x.parentElement = p; p.children = p.children.map((c) => (c === this ? x : c)); this.parentElement = null; }
  replaceChildren(...a) { this.children = []; this.append(...a); }
  contains(x) { for (let e = x; e; e = e.parentElement) if (e === this) return true; return false; }
  matches(q) { return q.split(',').some((s) => { s = s.trim(); if (/^[a-z]+$/.test(s)) return this.tag === s; const c = /^\.([\w-]+)$/.exec(s); if (c) return this._cls.has(c[1]); return false; }); }
  closest(q) { for (let e = this; e; e = e.parentElement) if (e.matches(q)) return e; return null; }
  get isConnected() { return body.contains(this); }
  setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; } hasAttribute(k) { return k in this.attrs; } removeAttribute(k) { delete this.attrs[k]; }
  setPointerCapture() {} hasPointerCapture() { return false; } releasePointerCapture() {} getAnimations() { return []; } animate() { return { finished: Promise.resolve(), cancel() {} }; }
  addEventListener(k, f) { (this.on[k] ??= []).push(f); }
  removeEventListener(k, f) { this.on[k] = (this.on[k] ?? []).filter((x) => x !== f); }
  fire(k, e = {}) { const ev = { type: k, defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; }, stopPropagation() {}, pointerId: 1, isPrimary: true, pointerType: 'touch', button: 0, buttons: 1, detail: 1, target: this, currentTarget: this, ...e }; (this.on[k] ?? []).slice().forEach((f) => f(ev)); this['on' + k]?.(ev); return ev; }
  getContext() { return this._pen ??= pen(); }
  getBoundingClientRect() { return this._rect ?? { left: 0, top: 0, right: W, bottom: HH, width: W, height: HH, x: 0, y: 0 }; }
  get offsetWidth() { return W; } get offsetHeight() { return HH; }
  get all() { return this.children.flatMap((c) => (c instanceof El ? [c, ...c.all] : [])); }
  querySelectorAll(q) { return this.all.filter((e) => q.split(',').some((s) => { s = s.trim().split(/\s+/).at(-1); const m = /^([a-z]*)((?:\.[\w-]+)*)$/.exec(s); if (!m) return false; if (m[1] && e.tag !== m[1]) return false; return m[2].split('.').filter(Boolean).every((c) => e._cls.has(c)); })); }
  querySelector(q) { return this.querySelectorAll(q)[0] ?? null; }
  focus() { document.activeElement = this; } blur() { if (document.activeElement === this) document.activeElement = body; }
  scrollIntoView() {} click() { this.fire('click', { detail: 0 }); }
}
const body = new El('body');
T.body = body; T.docOn = {}; T.winOn = {};
const bus = (o) => ({ addEventListener: (k, f) => { (o[k] ??= []).push(f); }, removeEventListener: (k, f) => { o[k] = (o[k] ?? []).filter((x) => x !== f); } });
globalThis.document = { createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => t, createDocumentFragment: () => new El('frag'), body, activeElement: body, documentElement: Object.assign(new El('html'), { scrollHeight: 800, clientHeight: 800 }), visibilityState: 'visible', hidden: false, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, ...bus(T.docOn) };
globalThis.window = { innerHeight: 800, innerWidth: 400, scrollY: 0, scrollTo() {}, scrollBy() {}, devicePixelRatio: 1, matchMedia: () => ({ matches: false, addEventListener() {} }), ...bus(T.winOn) };
globalThis.matchMedia = window.matchMedia;
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };
const send = (type, e = {}) => { const ev = { type, defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; }, stopPropagation() {}, target: document.activeElement ?? body, repeat: false, ...e }; for (const on of [T.docOn, T.winOn]) (on[type] ?? []).slice().forEach((f) => f(ev)); return ev; };
const key = (k, type = 'keydown', e = {}) => send(type, { key: k, code: k === ' ' ? 'Space' : k, ...e });
// 時計を進める。raf = 描き替えが動くか・timer = 予約が動くか（timerEvery: 予約が動くのは何 ms おきか。裏に回った PC のタブは 1000）
function tick(ms, { step = 16, raf = true, timer = true, each = null } = {}) {
  for (let t = 0; t < ms; t += step) {
    T.clock += step;
    if (timer) for (let g = 0; g < 1000; g++) { const due = T.timers.filter((x) => x.at <= T.clock).sort((a, b) => a.at - b.at)[0]; if (!due) break; T.timers = T.timers.filter((x) => x !== due); due.f(); }
    if (raf) { const f = T.frames; T.frames = []; f.forEach((x) => x.f(T.clock)); }
    each?.(t);
  }
}
const stage = () => { for (const c of body.children) if (c instanceof El) c.parentElement = null; body.children = []; const r = new El('div'); body.append(r); T.frames = []; T.timers = []; document.activeElement = body; return r; };
document.querySelector = (q) => body.querySelector(q); document.querySelectorAll = (q) => body.querySelectorAll(q);
globalThis.HTMLElement = El; globalThis.Element = El;
const N = Array.from({ length: 10 }, (_, i) => 'P' + i);
const opt = (me, more = {}) => ({ me, names: N, cpu: N.map(() => false), sub: N.map(() => false), away: N.map(() => false), hidden: N.map(() => false), rules: {}, fresh: false, watching: false, canMove: me >= 0 && !more.watching, onMove() {}, stream() {}, ...more });

let bad = 0;
const ok = (name, cond, got) => { console.log(`${cond ? 'OK' : 'NG'}  ${name}${cond ? '' : ` … ${JSON.stringify(got)}`}`); if (!cond) bad += 1; };
const mod = (id) => import(`../../app/js/games/${id}.js`);
const load = async (id) => (await mod(id)).default;
let uniq = 0;
const src = (f) => readFileSync(new URL(`../../app/js/${f}`, import.meta.url), 'utf8');
// 進行役の手で want の場面まで進める
const adv = (G, s) => { const r = G.referee?.(s); return r ? G.apply(s, { ...r.move, p: -1 }) ?? s : s; };
const until = (G, s, want, max = 8) => { for (let i = 0; i < max && !want(s); i++) s = adv(G, s); return s; };
const finger = (id, x, y, more = {}) => ({ pointerId: id, isPrimary: id === 1, clientX: x, clientY: y, ...more });

/* ---------- 弾幕回避 ---------- */
{
  const DM = await load('danmaku');
  const go = (rules, n = 2) => DM.apply(DM.init(n, 1000 + ++uniq, { rules }), { p: -1, t: 'go' });
  const board = (s0, me = 0) => {
    const v = { s: s0, sent: [], root: stage(), x: null, hits: 0 };
    v.o = () => opt(me, { cpu: [false, true, true, true, true], canMove: DM.canAct(v.s, me), stream: (d) => { const e = d.a.find((q) => q[0] === me); if (e) v.x = e[1]; }, onMove: (m) => { v.sent.push({ ...m, at: T.clock }); const y = DM.apply(v.s, { ...m, p: me }); if (y) { v.s = y; v.draw(); } } });
    v.draw = () => DM.render(v.root, v.s, v.o());
    v.draw();
    return v;
  };
  // 自己ベスト: 描き替えが止まった対局は数えない。止まったまま決着が届いたときも
  const seenAll = board(go({ level: 'easy', time: '60', lives: 3 }));
  tick(1500);
  ok('弾幕回避: 止まっていない対局は自己ベストに数える', DM.record.of(seenAll.s, 0, []) === 60000, DM.record.of(seenAll.s, 0, []));
  tick(2500, { raf: false });
  ok('弾幕回避: 2.5秒の止まりは数える', DM.record.of(seenAll.s, 0, []) === 60000);
  tick(100); tick(4000, { raf: false });
  const end = DM.apply(seenAll.s, { p: -1, t: 'end' });
  ok('弾幕回避: 止まったまま決着しても自己ベストに数えない', DM.record.of(end, 0, []) === null, DM.record.of(end, 0, []));
  ok('弾幕回避: ほかの席の数字は今までどおり', DM.record.of(end, 1, []) === 60000);
  tick(200);
  ok('弾幕回避: 戻って描き替えたあとも、その対局は数えない', DM.record.of(end, 0, []) === null);

  // 脱落したあとのよそ見では消えない。よそ見の間に CPU が代わって脱落した分は数えない（2026-12-26 の読み返し）
  {
    const out = board(go({ level: 'easy', time: '60', lives: 1 }, 3));
    tick(3000);
    const dead = DM.apply(out.s, { t: 'hit', p: 0, ms: 2900, k: 0 });
    ok('弾幕回避: 脱落の手が当たる', dead?.dead[0] === 2900, dead?.dead);
    out.s = dead; out.draw(); tick(200); tick(4000, { raf: false });
    ok('弾幕回避: 脱落したあとのよそ見では自己ベストが消えない（止まったまま）', DM.record.of(out.s, 0, []) === 2900, DM.record.of(out.s, 0, []));
    tick(200);
    ok('弾幕回避: 脱落したあとのよそ見では自己ベストが消えない（戻ったあと）', DM.record.of(out.s, 0, []) === 2900, DM.record.of(out.s, 0, []));
    const cpu = board(go({ level: 'easy', time: '60', lives: 1 }, 3));
    tick(3000); tick(8000, { raf: false });
    cpu.s = DM.apply(cpu.s, { t: 'hit', p: 0, ms: 9000, k: 0 });
    ok('弾幕回避: よそ見の間に脱落した分は数えない（止まったまま）', DM.record.of(cpu.s, 0, []) === null, DM.record.of(cpu.s, 0, []));
    cpu.draw(); tick(200);
    ok('弾幕回避: よそ見の間に脱落した分は数えない（戻ったあと）', DM.record.of(cpu.s, 0, []) === null, DM.record.of(cpu.s, 0, []));
    ok('弾幕回避: 脱落した席はよそ見の代わりに数えない', DM.outOf(dead, 0) === true && DM.outOf(dead, 1) === false && src('main.js').includes('!game.outOf?.(st, p)) (S.lookTook'));
  }

  // 出てすぐは当たらない: 5秒より長く裏にいて戻ったとき・待合室から戻って盤を作り直したとき。2.5秒の止まりでは守らない
  const early = { back: 0, lobby: 0, short: 0 };
  for (let i = 0; i < 40; i++) for (const how of ['back', 'lobby', 'short']) {
    const v = board(DM.init(2, 1000 + ++uniq, { rules: { level: 'hard', time: '90', lives: 3 } }));
    v.s = DM.apply(v.s, { p: -1, t: 'go' }); v.draw(); // 始まる前から見ていた画面
    tick(100); tick(12000 + (i % 10) * 1000, { raf: false, step: 50 });
    if (how === 'lobby') { v.root = stage(); v.draw(); } // 同じ対局を一度見ている画面が、盤を作り直す
    if (how === 'short') { tick(2100); v.sent.length = 0; tick(2500, { raf: false }); }
    v.sent.length = 0;
    const at = T.clock; tick(1900);
    early[how] += v.sent.some((m) => m.t === 'hit' && m.at - at < 1900);
  }
  ok('弾幕回避: 裏から戻って2秒は当たらない', early.back === 0, early);
  ok('弾幕回避: 待合室から戻って2秒は当たらない', early.lobby === 0, early);
  ok('弾幕回避: 少し止まっただけでは守らない', early.short > 0, early);

  // CPU が代わった席（ホスト自身）は、裏で cpu() が動いて当たる。代わりは本人のいた所から始まる
  let down = 0;
  for (let i = 0; i < 6; i++) {
    const v = board(go({ level: 'hard', time: '120', lives: 1 }));
    tick(200);
    v.o0 = v.o; v.o = () => ({ ...v.o0(), sub: [true] });
    v.draw();
    for (let t = 0; t < 110000 && v.s.dead[0] === null; t += 1000) { tick(1000, { raf: false, step: 1000 }); const m = DM.cpu(v.s, 0); const y = m && DM.apply(v.s, { ...m, p: 0 }); if (y) v.s = y; }
    down += v.s.dead[0] !== null;
  }
  ok('弾幕回避: 裏に回ったホストの席も CPU が動かし、当たる', down >= 5, down);

  // やられたら砲台: CPU の砲台が、この端末の本人の真上もねらう
  {
    const v = board(go({ turret: 'on', time: '120', lives: 3 }, 4));
    v.o0 = v.o; v.o = () => ({ ...v.o0(), cpu: [false, false, true, true], onMove() {} }); v.draw(); tick(50);
    for (let k = 0; k < 3; k++) v.s = DM.apply(v.s, { p: 3, t: 'hit', ms: 40 + k, k });
    v.draw();
    v.root.querySelector('canvas').fire('pointermove', { pointerType: 'mouse', clientX: 0.12 * 340, clientY: 300 });
    const xs = [];
    for (let i = 0; i < 2000; i++) { tick(48, { step: 48 }); DM.onStream({ a: [[1, 0.88, 1.1], [2, 0.5, 1.1]] }); const m = DM.cpu(v.s, 3); if (m?.t === 'shot') { xs.push(m.x); v.s = DM.apply(v.s, { ...m, p: 3 }) ?? v.s; v.draw(); } }
    const near = xs.filter((x) => Math.abs(x - 0.12) < 0.09).length;
    ok('弾幕回避: CPU の砲台が、部屋を作った人もねらう', near >= 2 && near < xs.length, { near, all: xs.length });
  }
  // キーを押したまま窓を替えたら止まる
  {
    const v = board(go({ level: 'easy', lives: 3 }));
    tick(300); key('ArrowRight'); tick(200); send('blur'); tick(300); const a = v.x; tick(1000);
    ok('弾幕回避: キーを押したまま窓を替えたら止まる', v.x === a && a > 0.52, [a, v.x]);
  }
  // 3つのファイルに書いた「5秒」がずれていないか
  const ms = Number(/const LOOK_CPU_MS = (\d+)/.exec(src('main.js'))?.[1]);
  ok('よそ見で代わる長さが main.js・弾幕回避・2色爆弾でそろっている', ms === Number(/const AWAY_MS = (\d+)/.exec(src('games/danmaku.js'))?.[1]) && ms === 1000 * Number(/const AWAY_SEC = (\d+)/.exec(src('games/bombs.js'))?.[1]), ms);
}
{
  const { GAMES } = await mod('index');
  const on = Object.keys(GAMES).filter((k) => GAMES[k].lookCpu).sort().join();
  ok('よそ見で席を代わるのは弾幕回避と2色爆弾だけ', on === 'bombs,danmaku', on);
}

{ // main.js の lookGone をそのまま取り出して動かす
  const m = src('main.js'); const at = m.indexOf('const lookGone = ');
  const fn = m.slice(at, m.indexOf('\n};', at) + 3);
  const gone = (id, { host = true, game = 'danmaku', hid = false, hiddenAgo = null, off = false, ago = 0, quiet = 0 } = {}) => new Function('w', `const { S, GAMES, lookOff, lookAt, hiddenAt, isHidden } = w; const isCpu = (x) => x.startsWith('cpu'); const LOOK_CPU_MS = 5000, HEARTBEAT_MS = 5000, LOOK_QUIET_MS = 12000; ${fn} return lookGone(w.id);`)({
    id, S: { isHost: host, myId: 'me', members: ['me', 'you'], gameId: game, quiet: { you: quiet } }, GAMES: { danmaku: { lookCpu: true }, yuki: {} },
    lookOff: { you: off }, lookAt: { you: Date.now() - ago }, hiddenAt: hiddenAgo === null ? null : Date.now() - hiddenAgo, isHidden: () => hid });
  const got = [gone('you'), gone('you', { off: true, ago: 4900 }), gone('you', { off: true, ago: 5000 }), gone('you', { ago: 9000 }), gone('you', { quiet: 3 }), gone('you', { quiet: 4 }),
    gone('me', { hid: true, hiddenAgo: 4900 }), gone('me', { hid: true, hiddenAgo: 5000 }), gone('me', { hiddenAgo: 9000 }), gone('you', { off: true, ago: 9000, game: 'yuki' }), gone('you', { off: true, ago: 9000, host: false }), gone('cpu1', { off: true, ago: 9000 })];
  ok('よそ見の席を代わる条件（5秒・合図の途切れ・ホスト自身・ほかのゲームとゲストの端末は代わらない）', got.map(Number).join('') === '001001010000', got.map(Number).join(''));
}

/* ---------- 雪合戦: 裏にいた間の雪玉 ---------- */
{
  const Y = await mod('yuki');
  const run = (raf) => {
    let s = Y.default.init(4, 2000 + ++uniq, { rules: { lives: '3', walls: '3' } });
    const root = stage(); let hits = 0;
    const o = () => opt(0, { canMove: Y.default.canAct(s, 0), onMove: (m) => { hits += m.t === 'hit'; const x = Y.default.apply(s, { ...m, p: 0 }); if (x) { s = x; Y.default.render(root, s, o()); } } });
    Y.default.render(root, s, o()); s = Y.default.apply(s, { p: -1, t: 'go' }); Y.default.render(root, s, o()); tick(500);
    const me = Y.spawnOf(0, 4);
    tick(3000, { raf });
    for (let i = 0; i < 20; i++) { const p = i % 2 ? 1 : 3, f = Y.spawnOf(p, 4); const b = Y.throwBall(f.x, f.y, me.x + (Math.random() - 0.5) * 0.26, me.y + (Math.random() - 0.5) * 0.16); Y.default.onStream({ t: [[p, `${p}:t${uniq}-${i}`, b.x, b.y, b.vx, b.vy]] }, p); }
    if (!raf) tick(100, { raf });
    tick(2500);
    return hits;
  };
  let away = 0, here = 0; for (let i = 0; i < 6; i++) { away += run(false); here += run(true); }
  ok('雪合戦: 裏にいた間の雪玉では当たらない', away === 0, away);
  ok('雪合戦: 見ている間の雪玉には当たる', here > 0, here);
}

/* ---------- 玉入れ: 戻った直後の1個 ---------- */
{
  const M = await mod('tamaire'); const G = M.default;
  let aim = null;
  for (let x = 0.1; x < 0.4 && !aim; x += 0.02) for (let py = 0.1; py < 0.19 && !aim; py += 0.005) for (let px = 0.01; px < 0.06; px += 0.005) {
    const q = { x, y: M.HAND_Y, ...M.launch((px / 0.2) * 2.3 / 0.9, (-py / 0.2) * 2.3 / 0.9) };
    let r = null; for (let i = 0; i < 1000 && !r; i++) r = M.stepBall(q, 1 / 250);
    if (r === 'in') { aim = { x, px, py }; break; }
  }
  let s = G.apply(G.init(2, 3000 + ++uniq, { rules: { time: '60' } }), { p: -1, t: 'go' }); let host = G.apply(s, { p: 0, t: 'in', n: 5 }); s = host;
  const root = stage(); let quiet = false; const late = [];
  const o = () => opt(0, { canMove: true, onMove: (m) => { if (quiet) { late.push(m); s = G.apply(s, { ...m, p: 0 }) ?? s; } else { host = G.apply(host, { ...m, p: 0 }) ?? host; s = host; } G.render(root, s, o()); } });
  G.render(root, s, o()); tick(300);
  T.clock += 41000; host = G.apply(host, { p: 0, t: 'in', n: 12 }); quiet = true; // 裏の間に CPU が7個。局面はまだ届かない
  const cv = root.querySelector('canvas'); const at = { clientX: (aim.x - aim.px) * 340, clientY: 300 + aim.py * 340 };
  tick(16); cv.fire('pointerdown', { clientX: aim.x * 340, clientY: 300 }); cv.fire('pointermove', at); cv.fire('pointerup', at);
  tick(1900);
  for (const m of late) host = G.apply(host, { ...m, p: 0 }) ?? host; // 先に送った分は CPU の分より少ないので入らない
  quiet = false; s = host; G.render(root, s, o()); tick(2000);
  ok('玉入れ: 裏から戻った直後に入れた玉も点になる', host.cnt[0] === 13, host.cnt[0]);
}

/* ---------- 綱引き ---------- */
{
  const M = await mod('tsuna'); const G = M.default;
  const mk = (n = 4) => G.apply(G.init(n, 4000 + ++uniq, { rules: { weight: 'heavy' } }), { p: -1, t: 'go' });
  let s = mk(); s = G.apply(s, { p: 0, t: 'tap', n: 3 }) ?? s; const base = s.taps[0];
  const root = stage(); const o = () => opt(0, { canMove: s.phase === 'play', onMove: (m) => { s = G.apply(s, { ...m, p: 0 }) ?? s; G.render(root, s, o()); } });
  G.render(root, s, o()); tick(50);
  s = G.apply(s, { p: 0, t: 'tap', n: base + 4 }); G.render(root, s, o()); // 戻ったあとに届いた CPU の最後の1手
  for (let i = 0; i < 6; i++) { root.querySelector('.ts-btn').onpointerdown({ preventDefault() {} }); tick(140); }
  tick(3000);
  ok('綱引き: 待合室から戻った直後の連打も全部効く', s.taps[0] === base + 10, [base, s.taps[0]]);
}

/* ---------- ビーチフラッグス・テーブルサッカー: 合図が途切れた人の席 ---------- */
{
  const M = await mod('beach'); const G = M.default; let far = 0, grab = 0;
  for (let k = 0; k < 6; k++) {
    let s = G.init(3, 5000 + ++uniq, { rules: { mode: 'count', rounds: '3' } }); const root = stage(); const L = M.layout(s).lanes;
    const o = () => opt(0, { sub: [false, true, false], away: [false, true, false], canMove: G.canAct(s, 0), stream: (x) => { for (const e of x.a) if (e[0] === 1) far = Math.max(far, Math.hypot(e[1] - L[1].x, e[2] - L[1].y)); } });
    G.render(root, s, o()); const tm = M.timing(s);
    for (let t = 0; t < tm.intro + tm.wait + 5000 && s.r === 1; t += 100) { tick(100, { step: 20 }); const m = G.cpu(s, 1); const x = m && G.apply(s, { ...m, p: 1 }); if (x) { s = x; G.render(root, s, o()); } }
    grab += M.holding(s, 1) >= 0;
  }
  ok('ビーチ: 途切れた人の代わりの CPU が、旗まで走って見える', far > 0.5 && grab > 0, { far, grab });
  // 走っている途中の2本目の指
  const run = (two) => {
    let s = G.init(3, 5100, {}); const root = stage(); let p = null; const o = () => opt(0, { cpu: [false, true, true], canMove: true, stream: (d) => { p = d.a.find((q) => q[0] === 0) ?? p; } });
    G.render(root, s, o()); const tm = M.timing(s); tick(tm.intro + tm.wait + 300); const cv = root.querySelector('canvas');
    cv.fire('pointerdown', finger(1, 170, 40)); tick(500);
    if (two) { cv.fire('pointerdown', finger(2, 300, 300)); tick(40); cv.fire('pointerup', finger(2, 300, 300)); }
    tick(220); const a = p; tick(500); return Math.hypot(p[1] - a[1], p[2] - a[2]);
  };
  ok('ビーチ: 走っている途中に2本目の指が触れて離れても走り続ける', run(false) > 0.1 && run(true) > 0.1, [run(false), run(true)]);
}
{
  const M = await mod('tsoccer'); const G = M.default; const { since } = await mod('party');
  // 途切れた人の席1の棒へ玉が着くころ、人形が CPU のける所にいる（描いた人形の位置は、同じ局面を本物の CPU の席として描いた絵と比べる）
  const draw = (gone) => {
    rs = 11; for (let i = 0; i < 500; i++) since(`空${i}`); // 同じ種で2回描くので、前の回の時計を押し出す（party.js の覚えは400個まで）
    let s = G.init(2, 6001, { rules: { points: 5 } }); const root = stage(); const o = () => opt(0, { cpu: [false, !gone], sub: [false, gone], away: [false, gone], canMove: false });
    G.render(root, s, o()); s = until(G, s, (x) => x.phase === 'fly'); G.render(root, s, o());
    const cv = root.querySelector('canvas'); const at = []; const pen = cv.getContext();
    tick(20); for (const k of ['fillRect', 'arc', 'roundRect', 'translate', 'moveTo', 'ellipse', 'rect']) pen[k] = (...a) => { at.push(a.map((v) => (typeof v === 'number' ? Math.round(v) : v)).join()); };
    for (let t = 0; t < 6; t++) { tick(400); const m = G.canAct(s, 1) && G.cpu(s, 1); const x = m && G.apply(s, { ...m, p: 1 }); if (x) { s = x; G.render(root, s, o()); } }
    return at.join(' ');
  };
  const nums = (gone) => draw(gone).split(/[ ,]/).map(Number); const a = nums(true), b = nums(false);
  const gap = a.length === b.length ? Math.max(...a.map((v, i) => Math.abs(v - b[i]) || 0)) : Infinity;
  ok('テーブルサッカー: 途切れた人の人形が、本物の CPU と同じに動く', gap <= 3 && a.length > 1000, [gap, a.length, b.length]);
}

/* ---------- スペースキー: 盤の外のボタンが選ばれていても遊びに効き、観戦と決着のあとは止めない ---------- */
{
  const endAll = (G, s, f) => { for (let i = 0; i < 4000 && s.phase !== 'end'; i++) s = f(s) ?? adv(G, s); return s; };
  const list = [
    ['nawa', (s) => s.phase === 'play', (G, s) => { let k = 0; return endAll(G, s, (x) => (k < 40 ? G.apply(x, { t: 'miss', k: k++, p: 1 }) ?? x : null)); }],
    ['tower', (s) => s.phase === 'play', (G, s) => endAll(G, G.apply(G.apply(s, { t: 'over', k: 0, p: 0 }), { t: 'over', k: 0, p: 1 }), () => null)],
    ['tsuna', (s) => s.phase === 'play', (G, s) => endAll(G, s, () => null)],
    ['daruma', (s) => s.phase === 'run', (G, s) => endAll(G, s, (x) => { for (const p of [0, 1]) for (let d = 400; d > 0; d -= 1) { const y = G.apply(x, { t: 'cyc', k: x.k, p, d, out: false }); if (y) { x = y; break; } } return adv(G, x); })],
    ['slotcar', (s) => s.phase === 'play', (G, s) => endAll(G, G.apply(G.apply(s, { t: 'auto', p: 0 }), { t: 'auto', p: 1 }), () => null)],
    ['chicken', (s) => s.phase === 'open', (G, s) => endAll(G, s, () => null)],
  ];
  for (const [id, play, fin] of list) {
    const G = await load(id); const got = {};
    for (const scene of ['遊び', '観戦', '決着']) {
      let s = until(G, G.init(2, 7000 + ++uniq, { rules: {} }), play); if (scene === '決着') s = fin(G, s);
      const root = stage(); const outer = new El('button'); body.append(outer);
      const o = opt(0, { watching: scene === '観戦', canMove: scene === '遊び' && G.canAct(s, 0) });
      G.render(root, s, o); if (scene === '遊び') { tick(1200); G.render(root, s, o); }
      outer.focus(); got[scene] = key(' ').defaultPrevented; key(' ', 'keyup');
      if (scene === '決着' && s.phase !== 'end') got.end = s.phase;
    }
    ok(`${G.name}: 盤の外のボタンを押したあとも、スペースが遊びに効く`, got['遊び'], got);
    ok(`${G.name}: 観戦と決着のあとはスペースを止めない`, !got['観戦'] && !got['決着'] && !got.end, got);
  }
  const src0 = src('games/mizukiri.js');
  ok('水切り: 選ばれたボタンでスペースを外さない', !/select, button'/.test(src0));
}
{ // だるまさん: 押したまま窓を替える
  const M = await mod('daruma'); const G = M.default; let out = 0;
  for (let i = 0; i < 8; i++) {
    const root = stage(); const s = G.apply(G.init(2, 7600 + ++uniq), { p: -1, t: 'next' }); const sent = [];
    G.render(root, s, opt(0, { onMove: (m) => sent.push(m) }));
    tick(100); key(' '); tick(300); send('blur'); const c = M.cycleOf(s.seed, 0); tick(c.walk + c.look + 300); out += !!sent[0]?.out; key(' ', 'keyup');
  }
  ok('だるまさん: スペースを押したまま窓を替えたら止まる', out === 0, out);
}

/* ---------- 紙相撲 ---------- */
{
  const G = await load('sumo');
  const st = (over, phase = 'fight') => ({ k: 'st', ep: 0, g: { round: 0, wins: [0, over ? 3 : 0], phase, phaseT: 0.1, last: over ? 1 : null, over }, t: 0.1, w: [[0, 0.5, -1.57, 0, 1, '', 0, 0], [0, -0.5, 1.57, 0, 1, '', 0, 0]] });
  const run = (me, d) => {
    const root = stage(); const sent = [];
    const h = G.mount(root, { mode: 'online', status: new El('div'), me, names: ['A', 'B'], rules: { players: 2, rounds: 3 }, send: (x) => sent.push(x), isHost: false, cpuSeats: () => [], onOver() {} });
    h.receive(d, 1); const stop = key(' ').defaultPrevented; for (let i = 0; i < 20; i++) { tick(33); key(' ', 'keydown', { repeat: true }); }
    const btn = root.querySelectorAll('button').find((b) => b.onclick && b.onpointerdown);
    const rep = btn?.fire('keydown', { key: 'Enter', repeat: true }).defaultPrevented; h.destroy();
    return { stop, taps: sent.filter((x) => x.k === 'tap').length, rep };
  };
  const play = run(0, st(false));
  ok('紙相撲: スペースの押しっぱなしは1回だけ', play.stop && play.taps === 1, play);
  ok('紙相撲: ボタンの上の Enter の押しっぱなしを止める', play.rep === true, play);
  ok('紙相撲: 観戦と決着のあとはスペースを止めない', !run(-1, st(false)).stop && !run(0, st(true, 'show')).stop);
}

/* ---------- 2本目の指 ---------- */
{
  const run = async (id, to, wait, two) => {
    const G = await load(id); let s = until(G, G.init(2, 8000 + ++uniq, { rules: {} }), (x) => !['ready', 'intro', 'count'].includes(x.phase));
    const root = stage(); let n = 0; const o = () => opt(0, { canMove: G.canAct(s, 0), onMove: (m) => { n += 1; const x = G.apply(s, { ...m, p: 0 }); if (x) { s = x; G.render(root, s, o()); } } });
    G.render(root, s, o()); tick(wait); const cv = root.querySelector('canvas');
    cv.fire('pointerdown', finger(1, 170, 200)); tick(60); cv.fire('pointermove', finger(1, (170 + to[0]) / 2, (200 + to[1]) / 2)); tick(60);
    if (two) { cv.fire('pointerdown', finger(2, 300, 60)); tick(40); cv.fire('pointerup', finger(2, 300, 60)); tick(40); }
    cv.fire('pointermove', finger(1, ...to)); tick(60); cv.fire('pointerup', finger(1, ...to)); tick(12000, { step: 40 });
    return n;
  };
  for (const [id, name, to, wait] of [['mizukiri', '水切り', [120, 320], 200], ['strike', 'ストラックアウト', [170, 380], 200], ['keshigomu', '消しゴム落とし', [170, 330], 4000]]) {
    ok(`${name}: 引いている途中に2本目の指が触れて離れても投げられる`, (await run(id, to, wait, false)) > 0 && (await run(id, to, wait, true)) > 0);
  }
  // 札を文字で作るゲームのために、偽の画面に innerHTML の簡単な読み取りを足す（ここから下だけ）
  const VOID = new Set(['br', 'img', 'input', 'hr']);
  Object.defineProperty(El.prototype, 'innerHTML', { get() { return this._html ?? ''; }, set(v) {
    this._html = v; for (const c of this.children) if (c instanceof El) c.parentElement = null; this.children = []; const st = [this];
    for (const m of String(v).matchAll(/<\/([a-z0-9]+)>|<([a-z0-9]+)((?:\s+[^<>]*?)?)\/?>|([^<]+)/gi)) {
      if (m[1]) { if (st.length > 1) st.pop(); } else if (m[2]) { const e = new El(m[2].toLowerCase()); e.className = /class="([^"]*)"/.exec(m[3] ?? '')?.[1] ?? ''; for (const a of (m[3] ?? '').matchAll(/data-([\w-]+)="([^"]*)"/g)) e.dataset[a[1]] = a[2]; e.parentElement = st.at(-1); st.at(-1).children.push(e); if (!VOID.has(e.tag)) st.push(e); } else st.at(-1).textContent += m[4];
    } } });
  El.prototype.insertAdjacentHTML = function (w, v) { const d = new El('div'); d.innerHTML = v; for (const c of d.children) { c.parentElement = this; this.children.push(c); } };
  const G = await load('taru'); const s = G.init(2, 8100); const root = stage(); let n = 0;
  G.render(root, s, opt(Math.max(0, G.turn(s) ?? 0), { canMove: true, onMove() { n += 1; } })); tick(300);
  const box = root.querySelector('.tr-stage') ?? root.all.find((e) => e.onpointerdown); const hole = root.all.find((e) => e._cls.has('tr-hole') && !e.disabled);
  const at = (id, target) => ({ ...finger(id, 100, 100), target, preventDefault() {} });
  box.onpointerdown(at(1, hole)); box.onpointerdown(at(2, box)); box.onpointerup(at(2, box)); box.onpointerup(at(1, hole)); tick(200);
  ok('海賊のたる: 穴を押している間に2本目の指が触れて離れても刺さる', n === 1, n);
}

/* ---------- キーボードで選んで押す（click の detail 0） ---------- */
{
  for (const [id, cls, phase, prep] of [['pittari', '.pz-stop', 'open', 2500], ['flags', '.fl-btn', 'open', 300], ['kioku', '.km-btn', 'input', 0]]) {
    const G = await load(id);
    for (const how of ['pointerdown', 'click']) {
      const s = until(G, G.init(2, 9000 + ++uniq, { rules: {} }), (x) => x.phase === phase); const root = stage(); const sent = [];
      G.render(root, s, opt(0, { canMove: true, onMove: (m) => sent.push(m) })); tick(prep);
      const live = () => root.querySelectorAll(cls).filter((b) => b.onpointerdown && !b.disabled);
      for (let i = 0; i < 200 && !live().length; i++) tick(100); // 記憶リレーは光り終わると押せる
      const btns = live();
      if (id === 'kioku') { for (let i = 0; i < 12 && !sent.length; i++) btns[0].fire(how, { detail: 0 }); } else btns[0].fire(how, { detail: 0 });
      ok(`${G.name}: ${how === 'click' ? 'キー' : '指'}で押すと手が出る`, sent.length === 1, sent.length);
    }
  }
  const { CHALLENGES } = await mod('ousama');
  for (const id of ['renda', 'don', 'kioku']) {
    const c = CHALLENGES.find((x) => x.id === id); const root = stage(); const sent = [];
    c.play(root, 0, { send: (d) => sent.push(d), done() {} });
    const b = root.querySelector('.ou-tap') ?? root.querySelectorAll('button').at(-1);
    let cell = b;
    if (id === 'kioku') { b.onclick(); tick(12000); cell = root.querySelector('.ou-cell'); sent.length = 0; }
    cell.fire('click', { detail: 0 }); tick(400);
    ok(`王様ゲーム（${c.name}）: キーで押せて、押しっぱなしは止める`, sent.length > 0 && cell.fire('keydown', { key: 'Enter', repeat: true }).defaultPrevented, sent.length);
  }
  ok('スイカ割り: 声のボタンがキーでも押せる', /bt\.onclick = \(e\) => \{ if \(e\.detail === 0\) say\(v\)/.test(src('games/suika.js')));
  const G = await load('tsuna'); const s = until(G, G.init(2, 9100, { rules: {} }), (x) => x.phase === 'play'); const root = stage(); G.render(root, s, opt(0));
  ok('綱引き: ボタンの上の Enter の押しっぱなしを止める', root.querySelector('.ts-btn').fire('keydown', { key: 'Enter', repeat: true }).defaultPrevented);
}

/* ---------- エアホッケー: 同じ番号で互いに渡し合った ---------- */
{
  const { default: H, table } = await mod('hockey'); const tb = table(2); const got = {};
  for (const me of [0, 1]) {
    const foe = 1 - me; const root = stage(); const sent = [];
    const h = H.mount(root, { mode: 'online', me, names: ['A', 'B'], rules: { players: 2, points: 7 }, isHost: me === 0, cpuSeats: () => [], status: new El('div'), onOver() {}, send: (d) => sent.push(structuredClone(d)) });
    h.receive({ k: 'hi', c: [foe], ack: true });
    const a = tb.serve(me), b = tb.serve(foe); const len = Math.hypot(b.x - a.x, b.y - a.y); const u = [(b.x - a.x) / len, (b.y - a.y) / len];
    let k = 0; while (tb.zone({ x: a.x + u[0] * k, y: a.y + u[1] * k }) === me) k += 0.005;
    const at = (d, v) => [a.x + u[0] * (k + d), a.y + u[1] * (k + d), u[0] * v, u[1] * v];
    const from = (o, v, p) => h.receive({ k: 's', ep: 0, o: [o], v: [v], c: [foe], m: [[foe, 0.9, 0.9]], l: [0, 0], gi: [0, 0], ...(p ? { p: [p] } : {}) });
    const say = () => sent.filter((d) => d.k === 's').at(-1);
    if (me === 0) { h.receive({ k: 'goal', ep: 0, l: [0, 1], gi: [0, 0], v: [4], c: [1] }); tick(3000); } // 席0は始めから持ち主なので、席1の失点で席1へ渡しておく
    from(me, 5, at(-0.15, 1)); tick(320);
    const v = say().v[0]; got[`handed${me}`] = say().o[0] === foe && v > 5;
    from(me, v, at(-0.1, -0.3)); tick(250); // 同じ番号の「渡した」がすれ違って届く
    got[me] = say().o[0]; h.destroy();
  }
  ok('エアホッケー: 同じ番号で渡し合ったら、席の小さい側の渡しが勝つ（2台とも持ち主にならない）', got.handed0 && got.handed1 && got[0] === 1 && got[1] === 1, got);
}

console.log(bad ? `NG ${bad}件` : 'tenken1224-h-logic OK');
process.exit(bad ? 1 : 0);
