// 2026-12-23 の点検で直したアクションのゲームの確認（node tools/probes/tenken1223-act-a-logic.mjs。数秒）。偽の画面と偽の時計で本物の render と描き替えを動かす。
//   名前を切る関数（cutName）・玉入れと2色爆弾（「見る画面」から席に入る・CPU の代打のあと・長く止まったあと）・だるまさんの2本目の指・
//   ビーチフラッグス（旗を持っている間も位置を送る・フライングの字が消える）・スイカ割りの声の名前（観戦）・横画面で盤へ送る所（2色爆弾とビーチ）。
import assert from 'node:assert/strict';
import { cutName } from '../../app/js/games/party.js';
import tamaire, { catchUp as tamaCatch, HAND_Y, launch, stepBall } from '../../app/js/games/tamaire.js';
import bombs, { catchUp as bombCatch, skipStop } from '../../app/js/games/bombs.js';
import daruma from '../../app/js/games/daruma.js';
import beach, { timing, layout } from '../../app/js/games/beach.js';
import suika from '../../app/js/games/suika.js';

/* ---------- 偽の画面（読み込みのあとに置く。読み込みのときは画面が無いものとして動く） ---------- */
let clock = 1000;
performance.now = () => clock;
let seed = 7;
Math.random = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
let frames = [];
globalThis.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
let texts = [];
const pen = () => new Proxy({}, { get: (t, k) => {
  if (k in t) return t[k];
  if (k === 'measureText') return (x) => ({ width: String(x).length * 8 });
  if (k === 'fillText') return (x) => { texts.push(String(x)); };
  if (/^create/.test(String(k))) return () => ({ addColorStop() {} });
  return () => {};
}, set: (t, k, v) => { t[k] = v; return true; } });
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.parentElement = null; this.style = { setProperty() {} }; this.dataset = {}; this.on = {}; this.textContent = ''; this._cls = new Set(); this.clientWidth = 340; this.scrollLeft = 0; }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() { const c = this._cls; return { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), contains: (x) => c.has(x), toggle: (x, f = !c.has(x)) => { if (f) c.add(x); else c.delete(x); return f; } }; }
  set innerHTML(v) { this._html = v; this.children = []; }
  get innerHTML() { return this._html ?? ''; }
  append(...a) { for (const x of a) { if (x instanceof El) { x.remove(); x.parentElement = this; } this.children.push(x); } }
  prepend(...a) { for (const x of a) { x.parentElement = this; this.children.unshift(x); } }
  remove() { const p = this.parentElement; if (p) p.children = p.children.filter((x) => x !== this); this.parentElement = null; }
  replaceWith(x) { const p = this.parentElement; if (!p) return; x.parentElement = p; p.children = p.children.map((c) => (c === this ? x : c)); this.parentElement = null; }
  contains(x) { for (let e = x; e; e = e.parentElement) if (e === this) return true; return false; }
  get isConnected() { return body.contains(this); }
  setAttribute() {} getAttribute() { return null; } setPointerCapture() {} removeAttribute() {}
  addEventListener(k, f) { (this.on[k] ??= []).push(f); }
  fire(k, e) { (this.on[k] ?? []).forEach((f) => f({ preventDefault() {}, pointerId: 1, isPrimary: true, ...e })); }
  getContext() { return this._pen ??= pen(); }
  getBoundingClientRect() { return { left: 0, top: 0, right: 340, bottom: 500, width: 340, height: 500 }; }
  get all() { return this.children.flatMap((c) => (c instanceof El ? [c, ...c.all] : [])); }
  querySelectorAll(q) { const c = /^\.([\w-]+)$/.exec(q)?.[1]; return this.all.filter((e) => (c ? e._cls.has(c) : e.tag === q)); }
  querySelector(q) { return this.querySelectorAll(q)[0] ?? null; }
}
const body = new El('body');
const docOn = {};
globalThis.document = { createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => t, body, activeElement: null, documentElement: { scrollHeight: 800 }, addEventListener: (k, f) => { (docOn[k] ??= []).push(f); }, querySelector: () => null, querySelectorAll: () => [] };
const docFire = (k, e) => docOn[k].forEach((f) => f(e));
globalThis.window = { innerHeight: 800, scrollY: 0, scrollTo() {}, devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false }) };
globalThis.matchMedia = window.matchMedia;
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' }); // party.js の adHigh（App Store 版の帯広告の高さ。ここではいつも無い）
const tick = (ms, step = 16) => { for (let t = 0; t < ms; t += step) { clock += step; const f = frames; frames = []; f.forEach((x) => x(clock)); } };
const stage = () => { const r = new El('div'); body.children = []; body.append(r); frames = []; return r; };
const N4 = ['P0', 'P1', 'P2', 'P3'];
const opt = (me, more = {}) => ({ me, names: N4, cpu: [], sub: [], away: [], canMove: me >= 0 && !more.watching, onMove() {}, stream() {}, ...more });

/* ---------- 名前を切る ---------- */
assert.equal(cutName('さくらこ 🔰', 6), 'さくらこ 🔰', '名前: 🔰 が半分に割れない');
assert.equal(cutName('あいうえお🔰🔰', 6), 'あいうえお🔰', '名前: 字の数で切る');
assert.equal(cutName(undefined, 6), '', '名前: 無ければ空');

/* ---------- 玉入れ ---------- */
{
  const u = { me: 1, count: 5, sent: 4, bonus: 1, sentB: 0 };
  tamaCatch(u, { cnt: [0, 16], bon: [0, 3] });
  assert.deepEqual([u.count, u.sent, u.bonus, u.sentB], [17, 16, 4, 3], '玉入れ: 代打が入れた分を足し、まだ送っていない1個は残す');
  tamaCatch(u, { cnt: [0, 16], bon: [0, 3] });
  assert.equal(u.count, 17, '玉入れ: 同じ局面で2回足さない');

  // 「見る画面」で見ていた人の席に入る → 入れた玉がその数から続く
  let s = tamaire.apply(tamaire.init(4, 11), { p: -1, t: 'go' });
  s = tamaire.apply(s, { p: 1, t: 'in', n: 9 });
  const root = stage();
  let sent = [];
  tamaire.render(root, s, opt(1, { watching: true }));
  tick(300);
  assert.ok(!texts.some((t) => t.startsWith('あなたは')), '玉入れ: 観戦で見ている人を「あなた」と書かない');
  // 本物の画面と同じく、打つたびに新しい局面で描き直す（描き直さないと、局面に入っていないと見て送り直す。2026-12-24）
  const own = opt(1, { onMove: (m) => { sent.push(m); s = tamaire.apply(s, { ...m, p: 1 }) ?? s; tamaire.render(root, s, own); } });
  tamaire.render(root, s, own);
  const canvas = root.querySelector('canvas');
  // 入る投げ方を先に計算で探し（引いた量 → 飛び方は launch・stepBall と同じ）、その引き方で実際に投げる
  const aim = (() => {
    for (let x = 0.1; x < 0.4; x += 0.02) for (let py = 0.1; py < 0.19; py += 0.005) for (let px = 0.01; px < 0.06; px += 0.005) {
      const v = launch((px / 0.2) * 2.3 / 0.9, (-py / 0.2) * 2.3 / 0.9);
      const q = { x, y: HAND_Y, ...v };
      let r = null;
      for (let i = 0; i < 1000 && !r; i++) r = stepBall(q, 1 / 250);
      if (r === 'in') return { x, px, py };
    }
    return null;
  })();
  const goal = () => {
    const at = { clientX: (aim.x - aim.px) * 340, clientY: 300 + aim.py * 340 };
    canvas.fire('pointerdown', { clientX: aim.x * 340, clientY: 300 });
    canvas.fire('pointermove', at);
    canvas.fire('pointerup', at);
    tick(2500);
  };
  goal();
  assert.equal(sent.length, 1, '玉入れ: 席に入って最初に入れた玉が送られる');
  assert.equal(s.cnt[1], 10, '玉入れ: 入った席の数から続けて数える');
  // 代打が6個足したあとも、自分の玉が点になる
  s = tamaire.apply(s, { p: 1, t: 'in', n: 16 });
  tamaire.render(root, s, own);
  goal();
  assert.equal(s.cnt[1], 17, '玉入れ: 代打のあとに入れた玉が点になる');

  // 見ている人のチーム（白 = 席1・3）の玉が、今までどおり観戦の画面に出る
  const r2 = stage();
  tamaire.render(r2, { ...s, seed: 12 }, opt(1, { watching: true }));
  const c2 = r2.querySelector('canvas').getContext();
  let arcs = 0;
  c2.arc = () => { arcs += 1; };
  tick(16); const before = arcs; arcs = 0;
  tamaire.onStream({ b: [0.5, 0.9, 0, -1] }, 3);
  tick(16);
  assert.equal(arcs, before + 1, '玉入れ: 観戦で見ている人のチームの玉が見える');
}

/* ---------- 2色爆弾 ---------- */
{
  const u = { me: 0, lost: 0, sends: 1, consumed: 2, catchUntil: 0 };
  bombCatch(u, { boom: [1, 0], sent: [3, 0], inc: [12, 0] }, 0);
  assert.deepEqual([u.lost, u.sends, u.consumed], [1, 3, 12], '2色爆弾: 代打の爆発・送り・片付けた分を合わせる');
  const v = { me: 0, lost: 1, sends: 1, consumed: 2, catchUntil: 0 };
  bombCatch(v, { boom: [0, 0], sent: [1, 0], inc: [7, 0] }, 0);
  assert.deepEqual([v.lost, v.sends, v.consumed], [1, 1, 2], '2色爆弾: ふつうに届いた爆弾と、まだ入っていない自分の爆発は消さない');
  const w = { me: 0, consumed: 0, nextSpawn: 11, catchUntil: 0, bombs: [{ born: 9, turn: 10 }] };
  skipStop(w, { inc: [5, 0] }, 20, 4, 0);
  assert.deepEqual([w.nextSpawn, w.bombs[0].born, w.consumed], [20, 13, 0], '2色爆弾: 4秒止まったら、盤の爆弾の時間は止まり、届いた爆弾は残る');
  skipStop(w, { inc: [5, 0] }, 70, 50, 0);
  assert.equal(w.consumed, 5, '2色爆弾: 5秒より長く止まったら、届いた爆弾は CPU が片付けたと見る');

  const go = (sd) => bombs.apply(bombs.init(3, sd), { p: -1, t: 'go' });
  // 見ていた人の席に入ってもすぐ脱落しない
  let s = go(21); const root = stage();
  let n = 0;
  const me = { onMove: (m) => { n += m.t === 'boom'; s = bombs.apply(s, { ...m, p: 1 }) ?? s; } };
  texts = [];
  bombs.render(root, s, opt(1, { watching: true }));
  tick(20000);
  assert.ok(texts.includes('観戦中') && !texts.some((x) => x.startsWith('ライフ')), '2色爆弾: 観戦で見ている人の席を自分の席として扱わない');
  bombs.render(root, s, opt(1, me));
  tick(5000);
  assert.equal(n, 0, '2色爆弾: 見ていた人の席に入った直後に爆発しない');
  // 50秒止まって戻っても、すぐ脱落しない
  s = go(22); const r3 = stage(); n = 0;
  bombs.render(r3, s, opt(1, me));
  tick(3000);
  clock += 50000;
  tick(3000);
  assert.equal(n, 0, '2色爆弾: 50秒止まって戻った直後に爆発しない');
  // 代打が1回爆発させたあと、自分の1回目の爆発でライフが減る
  s = go(23); const r4 = stage(); n = 0;
  bombs.render(r4, s, opt(1, me));
  tick(500);
  s = bombs.apply(s, { p: 1, t: 'boom', n: 1 });
  bombs.render(r4, s, opt(1, me));
  while (!n && clock < 1e6) tick(100);
  assert.equal(s.boom[1], 2, '2色爆弾: 代打のあとの自分の爆発が局面に入る');
}

/* ---------- だるまさん: 2本目の指 ---------- */
{
  const s = daruma.apply(daruma.init(2, 5), { p: -1, t: 'next' });
  const root = stage();
  let d = 0;
  daruma.render(root, s, opt(0, { stream: (x) => { d = x.d; } }));
  const btn = root.querySelector('.dr-btn');
  const down = (id, isPrimary) => btn.onpointerdown({ preventDefault() {}, pointerId: id, isPrimary });
  down(1, true); tick(500);
  docFire('pointerup', { pointerId: 2 }); // ボタンの外に触れて離れた指
  const a = d; tick(500);
  assert.ok(d > a, 'だるまさん: ほかの指が離れても進む');
  down(3, false); docFire('pointerup', { pointerId: 3 }); // ボタンの上に触れて離れた指
  const b = d; tick(500);
  assert.ok(d > b, 'だるまさん: ボタンに触れた2本目の指が離れても進む');
  docFire('pointerup', { pointerId: 1 }); tick(300);
  const c = d; tick(300);
  assert.equal(d, c, 'だるまさん: 押していた指を離すと止まる');
}

/* ---------- ビーチフラッグス ---------- */
{
  let s = beach.init(3, 4); const tm = timing(s);
  const root = stage();
  let last = null; let count = 0;
  const o = () => opt(0, { canMove: beach.canAct(s, 0), stream: (x) => { const e = x.a.find((q) => q[0] === 0); if (e) { last = e; count += 1; } } });
  beach.render(root, s, o());
  tick(tm.intro + 200);
  const cv = root.querySelector('canvas');
  cv.fire('pointerdown', { clientX: 100, clientY: 100 }); cv.fire('pointerup', {});
  texts = []; tick(16);
  assert.ok(texts.includes('フライング！ 1秒待って'), 'ビーチ: フライングの字が出る');
  tick(1100); texts = []; tick(16);
  assert.ok(!texts.includes('フライング！ 1秒待って'), 'ビーチ: 1秒たったらフライングの字が消える');
  tick(tm.wait);
  s = beach.apply(s, { p: 0, t: 'grab', r: 1, f: 0, ms: 1500 });
  beach.render(root, s, o()); count = 0;
  tick(1000);
  assert.ok(count >= 4 && count <= 6, `ビーチ: 旗を持っている間も位置を送る（1秒に5通まで。${count}）`);
  assert.equal(last[0], 0);
  beach.render(root, s, { ...o(), sub: [true] }); count = 0; tick(1000);
  assert.equal(count, 0, 'ビーチ: CPU が代わりに打っている席は送らない');
}

/* ---------- スイカ割り: 観戦で見ている人の声 ---------- */
{
  const s = suika.apply(suika.apply(suika.init(3, 9, { rules: {} }), { p: -1, t: 'next' }), { p: -1, t: 'go' });
  const say = (p) => suika.apply(s, { p, t: 'voice', r: s.r, n: 0, v: 'R' });
  const v = [0, 1, 2].find((p) => say(p));
  const said = (o) => { // 声をかけた席を見ている画面で、吹き出しに出た名前
    const root = stage();
    suika.render(root, s, o);
    tick(50);
    suika.render(root, say(v), o);
    texts = []; tick(50);
    return { you: texts.includes('あなた'), name: texts.includes(N4[v]) };
  };
  assert.deepEqual(said(opt(v, { watching: true })), { you: false, name: true }, 'スイカ割り: 観戦で見ている人の声は、その人の名前で出す');
  assert.deepEqual(said(opt(v)), { you: true, name: false }, 'スイカ割り: 自分の声は「あなた」');
}
/* ---------- 横画面: 盤が切れていたら送る。脱落したあとは、スマホの帯が縮んだ知らせ（幅は同じ）で引き戻さない ---------- */
{
  const onResize = [];
  let scrolls = 0;
  window.addEventListener = (k, f) => { if (k === 'resize') onResize.push(f); };
  window.scrollTo = () => { scrolls += 1; };
  const wait = () => new Promise((r) => { setTimeout(r, 5); });
  await wait(); // 上の確かめで予約された分を先に流す
  window.innerHeight = 375;
  // 画面がある形で読み込み直す（向きを変えた知らせを受けるのは、読み込みのときに window があるときだけ）
  const B = (await import('../../app/js/games/bombs.js?win')).default;
  const F = (await import('../../app/js/games/beach.js?win')).default;
  const boom3 = (s) => [1, 2, 3].reduce((x, n) => B.apply(x, { p: 0, t: 'boom', n }), s);
  for (const [name, G, play, out] of [
    ['2色爆弾', B, B.apply(B.init(3, 31), { p: -1, t: 'go' }), boom3],
    ['ビーチ', F, F.init(3, 31), (s) => F.apply([1, 2].reduce((x, p) => F.apply(x, { p, t: 'grab', r: 1, f: p - 1, ms: 1500 }), s), { p: -1, t: 'close', r: 1 })],
  ]) {
    const root = stage();
    scrolls = 0;
    G.render(root, play, opt(0));
    const cv = root.querySelector('canvas');
    cv.getBoundingClientRect = () => ({ left: 0, top: 250, right: 200, bottom: 540, width: 200, height: 290 });
    const first = scrolls;
    await wait();
    assert.ok(scrolls > first, `${name}: 盤の下が切れていたら送る`);
    let was = scrolls;
    onResize.forEach((f) => f());
    await wait();
    assert.ok(scrolls >= was + 2, `${name}: 遊んでいる間に向きが変わったら、戻して送り直す`);
    G.render(root, out(play), opt(0, { canMove: false }));
    await wait();
    was = scrolls;
    onResize.forEach((f) => f());
    await wait();
    assert.equal(scrolls, was, `${name}: 脱落したあとは、帯が縮んだだけで引き戻さない`);
  }
}
console.log('ALL OK');
process.exit(0);
