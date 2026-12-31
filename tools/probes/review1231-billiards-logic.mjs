// 2026-12-31 の見直しの直し（ビリヤードと、同じ形だった輪投げ）の確認（node tools/probes/review1231-billiards-logic.mjs。3秒ほど）。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で本物の render・描き替え・指の動き（番の帯は本物の main.js も）を動かし、描いた手玉の所・台の上の字・鳴った音の時刻・ページの送りを見る。
//   1行ずつ OK / NG を出し、NG があれば終了コード 1。画面でしか見られない分（札の幅・読み込み直し・2台で最後まで打つ）は review1231-billiards.mjs。
import { load, clock, advance, fire, stat, mkBoard, clearTimers, El, rootDoc, $, $$, tick, flush, boot, net } from './tenken1224-i-dom.mjs';

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
let x0 = 31;
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// 鳴らした音の名前と時刻（音のファイルは名前だけの偽物）
const snd = [];
const played = (n, from = 0) => snd.filter((x) => x.n === n && x.t >= from).map((x) => x.t);
globalThis.fetch = async (u) => ({ ok: true, arrayBuffer: async () => Object.assign(new ArrayBuffer(1), { u: String(u).split('/').pop().replace(/\.\w+$/, '') }) });
globalThis.AudioContext = class {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  createGain() { return { gain: { value: 1 }, connect() { return this; } }; }
  createBufferSource() { return { connect(x) { return x; }, start() { snd.push({ n: this.buffer?.n, t: clock.t }); }, stop() {} }; }
  async decodeAudioData(b) { return { n: b.u, duration: 0.2 }; }
  async resume() {}
};

// 台に描いたもの（1コマ分）: 手玉の所（台の横幅を1とした数）・玉の数・字（幅は字の大きさから見積もる）・キューがあるか
const W = 300; // 仮の画面の台の横幅
const pen = { cue: null, n: 0, texts: [], stick: false };
const wide = (t) => [...String(t)].reduce((a, c) => a + (c.charCodeAt(0) < 128 ? 0.55 : 1), 0);
const paper = () => {
  const st = {}, px = () => Number(/([\d.]+)px/.exec(st.font ?? '')?.[1] ?? 10);
  const own = {
    measureText: (x) => ({ width: wide(x) * px() }),
    fillRect: () => { if (st.fillStyle === '#6b3f1f') Object.assign(pen, { cue: null, n: 0, texts: [], stick: false }); }, // 台の枠 = 1コマの始まり
    arc: (x, y, r) => { st.at = [x, y, r]; },
    fill: () => { if (!st.at || Math.abs(st.at[2] / W - 0.024) > 1e-6) return; pen.n += 1; if (st.fillStyle === '#ffffff') pen.cue = [st.at[0] / W, st.at[1] / W].map((v) => Number(v.toFixed(4))); },
    fillText: (t, x) => { pen.texts.push({ t: String(t), x, w: wide(t) * px() }); },
    stroke: () => { if (st.strokeStyle === '#d9b27a') pen.stick = true; },
  };
  return new Proxy({}, { get: (_, k) => own[k] ?? (/^create/.test(String(k)) ? () => ({ addColorStop() {} }) : k in st ? st[k] : () => undefined), set: (_, k, v) => { st[k] = v; return true; } });
};
El.prototype.getContext = function getContext() { return (this._ctx ??= paper()); };
const F = { frames: true };
const frame = () => { advance(17, F); return pen; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const headText = () => pen.texts.find((x) => x.t.includes('ねらうのは'));

const { GAMES } = await load('index');
const { framesOf, replayRange } = await load('billiards');
const U = 10000;
const show = (on) => { rootDoc.visibilityState = on ? 'visible' : 'hidden'; rootDoc.hidden = !on; fire(rootDoc, 'visibilitychange'); };

// 席 me の画面1つ。自分の手はその場で局面に入れる（main.js の onBoardMove と同じ）。can = false は、裏から戻った直後のように自分の番でも打てない間。deny = true は、送った手が断られる間
let seedNo = 4100;
class Room {
  constructor(id, { n = 2, me = 0, seed = ++seedNo, rules = {}, names = ['ぼく', 'さくら', 'たろう'] } = {}) {
    clearTimers(); clock.t += 1e6; if (rootDoc.hidden) show(true);
    this.g = GAMES[id]; this.n = n; this.me = me; this.rules = { ...Object.fromEntries((this.g.settings ?? []).map((x) => [x.key, x.def])), ...rules };
    this.sent = []; this.names = names.slice(0, n); this.can = true; this.deny = false;
    this.s = this.g.init(n, seed, { rules: this.rules }); this.root = mkBoard(); this.draw();
  }
  get cv() { return this.root.querySelector('canvas'); }
  draw(fresh = false) {
    const f = Array(this.n).fill(false);
    this.g.render(this.root, this.s, { canMove: this.can && !this.g.result(this.s) && this.g.canAct(this.s, this.me), onMove: (m) => { this.sent.push(m); if (!this.deny) this.put({ ...m, p: this.me }); }, me: this.me, names: this.names, cpu: f, sub: f, away: f, hidden: f, watching: false, stream() {}, fresh, rules: this.rules });
  }
  put(m) { const nx = this.g.apply(this.s, m); if (!nx) return false; this.s = nx; this.draw(true); return true; }
  // 玉を並べ直す（番は turn）
  set(balls, more = {}) { Object.assign(this.s, { balls: balls.map(([id, x, y]) => [id, Math.round(x * U), Math.round(y * U)]), hand: false, shots: 3, ...more }); this.draw(); frame(); }
}
// 台の a から b まで指でなぞる（横幅を1とした数）
const at = ([x, y]) => ({ pointerType: 'touch', pointerId: 3, clientX: x * W, clientY: y * W });
const drag = (cv, a, b) => { fire(cv, 'pointerdown', at(a)); fire(cv, 'pointermove', at(b)); fire(cv, 'pointerup', at(b)); };
// 手玉 c から、点 q へ向けて打つ（引く長さ pull。0.32 でいっぱい）
const shootAt = (r, c, q, pull) => { const dx = q[0] - c[0], dy = q[1] - c[1], l = Math.hypot(dx, dy); drag(r.cv, [0.5, 1], [0.5 - (dx / l) * pull, 1 - (dy / l) * pull]); };
const info = () => $('.bl-info')?.textContent ?? '';
const got = () => $$('.pt-score').map((x) => parseInt(x.textContent, 10)).join();
const turnChip = () => $$('.cc-opp').findIndex((x) => x.classList.contains('turn'));
const rollMs = (s) => (framesOf(s.last).length * 1000) / 30;
const POT = [[0, 0.3, 0.4], [1, 0.13, 0.16], [9, 0.6, 1.5]]; // 1番が左上のポケットの前。落ちたあとも手玉が長く転がる
const potShot = (r) => shootAt(r, [0.3, 0.4], [0.07, 0.07], 0.2);

/* ---------- 1 打ったあと・投げたあとに裏へ回る ---------- */
{
  const r = new Room('billiards'); drag(r.cv, [0.5, 1], [0.53, 1.2]); await flush(); await flush(); // 最初の指で音の準備が済む
  advance(1000, F); const before = r.sent.length;
  show(false); const now = r.sent.length; fire(rootDoc, 'pagehide');
  clock.t += 6000; r.can = false; show(true); r.draw(); advance(500, F); r.can = true; r.draw(); advance(4000, F);
  ok('裏へ回る: 打った玉が転がっている間に回ると、その瞬間に手を送り、戻っても2回送らない', before === 0 && now === 1 && r.sent.length === 1 && r.s.shots === 1, [before, now, r.sent.length, r.s.shots]);
  show(false); show(true); fire(rootDoc, 'pagehide'); ok('裏へ回る: 打っていないときは何も送らない', r.sent.length === 1, r.sent.length);
  const q = new Room('billiards'); drag(q.cv, [0.5, 1], [0.53, 1.2]); advance(600, F); fire(rootDoc, 'pagehide');
  ok('裏へ回る: 転がっている間に読み込み直しても（pagehide）手を送る', q.sent.length === 1, q.sent.length);
}
{ // 裏へ回った瞬間に断られた（合図が途切れて、CPU が代わりに打つ人と見なされている間など）: 消さずに、見せ終えたところでもう一度送る
  const err0 = stat.errs.length, two = ['billiards', 'wanage'].map((id) => {
    const r = new Room(id); if (id === 'wanage') { for (let k = 0; k <= 6; k++) { fire(r.cv, k ? 'pointermove' : 'pointerdown', at([0.5, 1.42 - k * 0.04])); clock.t += 16; } fire(r.cv, 'pointerup', at([0.5, 1.18])); } else drag(r.cv, [0.5, 1], [0.53, 1.2]);
    advance(300, F); r.deny = true; show(false); let boom = null; try { r.draw(); } catch (e) { boom = e.message; } show(true); r.deny = false; advance(8000, F);
    return [r.sent.length, id === 'wanage' ? r.s.k : r.s.shots, boom];
  });
  ok('裏へ回る: その瞬間に断られた手は、消さずに、見せ終えたところでもう一度送る（ビリヤード・輪投げ）', two.every(([n, k, boom]) => n === 2 && k === 1 && !boom) && stat.errs.length === err0, two);
}
{ // すぐ戻った: 残りの転がりの間は点を待ち、止まってから出す。決着なら、流し直しは止まって 0.3秒後から
  const r = new Room('billiards'); r.set(POT); potShot(r); advance(400, F); show(false); advance(100); show(true);
  const mid = got(), midInfo = info(); advance(6000, F);
  ok('裏へ回る: すぐ戻ると、残りの転がりの間は点と一言を待ち、止まってから出す', r.s.got[0] === 1 && mid === '0,0' && midInfo === '' && got() === '1,0' && /1番が落ちた/.test(info()), [r.s.got, mid, midInfo, got(), info()]);
  const e = new Room('billiards'); e.set([[0, 0.3, 0.4], [9, 0.13, 0.16]]); const t0 = clock.t; potShot(e); advance(700, F); show(false);
  const [a, b] = e.s.last ? replayRange(framesOf(e.s.last), 9) : [0, 0], want = e.s.last ? rollMs(e.s) - (clock.t - t0) + 300 + ((b - a + 1) * 2000) / 30 + 200 : NaN, hold = Number($('.ac-field').dataset.endHold);
  ok('裏へ回る: 決着の1打でも、流し直しは玉が止まってすぐ（裏へ回った時から数え直さない）', e.s.winner === 0 && Math.abs(hold - want) < 40, [e.s.winner, hold, Math.round(want)]);
}
{ // 輪投げ: かかった輪も外れた輪も、投げてすぐ裏へ回っても消えず、そのあとも投げられる
  const fling = (r, sp) => { for (let k = 0; k <= 6; k++) { fire(r.cv, k ? 'pointermove' : 'pointerdown', at([0.5, 1.42 - k * sp])); clock.t += 16; } fire(r.cv, 'pointerup', at([0.5, 1.42 - 6 * sp])); }; // 輪を前へなでる（sp が速さ）
  let lost = 0, twice = 0, stuck = 0, quiet = 0, hits = 0;
  for (let i = 0; i < 14; i++) {
    const r = new Room('wanage', { rules: { rounds: '3' } });
    const toss = () => fling(r, 0.02 + (i % 7) * 0.006);
    toss(); advance(250, F); show(false); if (r.sent.length !== 1 || r.s.k !== 1) lost += 1;
    if (r.s.last?.peg >= 0) hits += 1;
    clock.t += i % 2 ? 5000 : 300; const t1 = clock.t; show(true); r.draw(); advance(2500, F); if (r.sent.length > 1) twice += 1;
    if (!(r.s.last?.peg >= 0) && played('place', t1).length !== 1) quiet += 1; // 外れた輪は、戻ってから落ちる（落ちた音が1回）
    while (r.g.turn(r.s) === 1) { r.put({ ...r.g.cpu(r.s, 1), p: 1 }); advance(2500, F); }
    toss(); advance(1200, F); if (r.sent.length !== 2) stuck += 1;
  }
  ok('裏へ回る: 輪投げも、輪が飛んでいる間に回ると、その瞬間に手を送る（2回送らない・そのあとも投げられる）', !lost && !twice && !stuck && hits > 1 && hits < 13, { lost, twice, stuck, hits });
  ok('裏へ回る: 外れた輪も、戻ってから落ちるところまで見せる', !quiet, quiet);
  const w = new Room('wanage'); fling(w, 0.04); advance(250, F); fire(rootDoc, 'pagehide'); const n = w.sent.length; advance(3000, F);
  ok('裏へ回る: 輪投げも、読み込み直し（pagehide）で送る', n === 1 && w.sent.length === 1, [n, w.sent.length]);
}

/* ---------- 2 決着の間に台が下がったら、下のポケットまで送る ---------- */
{
  const r = new Room('billiards', { me: 1 }); r.set([[0, 0.3, 0.4], [9, 0.13, 0.16]]);
  let top = 320; const moves = [], cv = r.cv, h = 420; // 台の上の端（ページの上から）と高さ。画面の高さは 800
  cv.getBoundingClientRect = () => ({ left: 0, right: W, width: W, top: top - globalThis.scrollY, bottom: top - globalThis.scrollY + h, height: h });
  globalThis.scrollY = 0; globalThis.scrollBy = (_, y) => { globalThis.scrollY += y; moves.push(y); };
  advance(500, F); const calm = moves.length;
  const d = [-0.23, -0.33], l = Math.hypot(...d), v = 2.6, m = { t: 'shot', n: 3, cx: 3000, cy: 4000, vx: Math.round((d[0] / l) * v * U), vy: Math.round((d[1] / l) * v * U), pot: [9], first: 9, d: 60, p: 0 };
  const end = framesOf({ from: r.s.balls, cx: m.cx, cy: m.cy, vx: m.vx, vy: m.vy }).at(-1); m.b = end.map(([id, x, y]) => [id, Math.round(x * U), Math.round(y * U)]);
  top = 400; const put = r.put(m); advance(300, F); const one = top - globalThis.scrollY + h; // 上の欄が増えて台が下がった
  globalThis.scrollY = 0; advance(400, F); const back = globalThis.scrollY; // 本人が上へ送った
  top = 420; advance(300, F); const two = top - globalThis.scrollY + h; // 成績の行が増えて、もう一度下がった
  advance(9000, F); const n = moves.length; top = 460; advance(300, F);
  ok('決着: 転がりと流し直しの間に台が下がったら、台の下の端が見える所までページを送る（下がるたびに）', put && r.s.winner === 0 && one <= 800 && two <= 800, [put, r.s.winner, one, two]);
  ok('決着: 本人が送ったページは引き戻さず、決着の前と見せ終わったあとは送らない', calm === 0 && back === 0 && moves.length === n, [calm, back, moves, n]);
  globalThis.scrollY = 0; globalThis.scrollBy = () => {};
}

/* ---------- 3 番の人のねらい・置いた手玉 ---------- */
{
  const r = new Room('billiards', { me: 1 }), say = (d) => r.g.onStream({ n: r.s.shots, sd: r.s.seed, ...d }, 0);
  say({ a: [0, -1000, 500], c: [3000, 14200] }); frame(); const first = [pen.cue, pen.stick];
  const gone = []; let stick = true; for (let t = 0; t < 4000; t += 100) { advance(100, F); if (!same(pen.cue, [0.3, 1.42])) gone.push([t, pen.cue]); if (t > 1500 && pen.stick) stick = false; }
  ok('ねらい: 打ったあと手が届くまで、番の人が置いた手玉は消えも戻りもしない', same(first, [[0.3, 1.42], true]) && !gone.length, [first, gone.slice(0, 3)]);
  ok('ねらい: 向き（キュー）は、とだえて1.5秒で消える', stick);
  const m = { t: 'shot', n: 0, cx: 3000, cy: 14200, vx: 20000, vy: 0, pot: [], first: null, d: 40, p: 0 }; m.b = framesOf({ from: r.s.balls, cx: m.cx, cy: m.cy, vx: m.vx, vy: m.vy }).at(-1).map(([id, x, y]) => [id, Math.round(x * U), Math.round(y * U)]);
  const put = r.put(m); advance(1, F); frame(); const go = pen.cue; advance(6000, F);
  ok('ねらい: 手が届くと、置いた所から転がり出す', put && Math.abs(go[0] - 0.3) < 0.08 && Math.abs(go[1] - 1.42) < 0.01, [put, go]);
}

/* ---------- 4 打った人の画面と、ほかの人の画面の転がりが同じ道 ---------- */
{
  // 作り直した動きの最後と、送った止まった位置のずれ（落ちた玉が違えば 9）
  const gap = (last, b) => { const f = framesOf(last).at(-1), e = new Map(b.map(([id, x, y]) => [id, [x / U, y / U]])); return f.length !== b.length || f.some(([id]) => !e.has(id)) ? 9 : Math.max(...f.map(([id, x, y]) => Math.hypot(e.get(id)[0] - x, e.get(id)[1] - y))); };
  let man = 0, cpu = 0;
  for (let i = 0; i < 24; i++) { // 人の強いブレイク（引いた長さと向きは半端な数）
    const r = new Room('billiards', { seed: 700 + i, rules: { balls: i % 2 ? 9 : 15 } }), a = -Math.PI / 2 + (Math.random() - 0.5) * 0.06, l = 0.25 + Math.random() * 0.2;
    drag(r.cv, [0.5, 1], [0.5 - Math.cos(a) * l, 1 - Math.sin(a) * l]); clock.t += 30000; frame(); // 転がりは飛ばして、送る所まで進める
    man = Math.max(man, r.sent[0] ? gap(r.s.last, r.sent[0].b) : 99);
  }
  for (const balls of [9, 6, 15]) for (let i = 0; i < 12; i++) { let s = GAMES.billiards.init(2, 800 + i, { rules: { balls } }); for (let k = 0; k < 5 && s.winner === null; k++) { const m = GAMES.billiards.cpu(s, s.turn); s = GAMES.billiards.apply(s, { ...m, p: s.turn }); cpu = Math.max(cpu, gap(s.last, m.b)); } }
  ok('転がり: 人が打った球は、ほかの人の画面でも同じ道を通り、送られた所で止まる', man < 0.0002, `ずれ ${man}`);
  ok('転がり: CPU が打った球も同じ', cpu < 0.0002, `ずれ ${cpu}`);
}

/* ---------- 5 置いた手玉が、裏から戻っても残る ---------- */
{
  const r = new Room('billiards'); const see = () => { frame(); return pen.cue; };
  drag(r.cv, [0.5, 1.6], [0.32, 1.5]); const put = see();
  r.can = false; r.draw(); const wait = see(); drag(r.cv, [0.32, 1.5], [0.6, 1.6]); const tried = see(); r.can = true; r.draw(); const back = see();
  ok('置いた手玉: 裏から戻って少しの間打てなくても、置いた所に残る（その間は動かせない）', [put, wait, tried, back].every((c) => same(c, [0.32, 1.5])), [put, wait, tried, back]);
  r.can = false; r.draw(); // いない間に CPU が代わりに打ち（0.5, 1.6 から）、相手の反則でまた自分が置ける番になった
  const rest = r.s.balls.filter(([id]) => id), mv = (p, n, c) => ({ t: 'shot', p, n, cx: c[0], cy: c[1], vx: 0, vy: 0, b: [...rest, [0, 6000, 14000]], pot: [], first: null, d: 1 });
  const played2 = r.put(mv(0, 0, [5000, 16000])) && r.put(mv(1, 1, [6000, 14000])); r.can = true; r.draw(); clock.t += 3000; frame(); const next = see();
  ok('置いた手玉: 1打進んでまた置ける番になったら、前に置いた所は残らない', played2 && r.s.hand && r.s.turn === 0 && same(next, [0.6, 1.4]), [played2, r.s.turn, next]);
}

/* ---------- 6 名前が長いときの「○○の番 ・ ねらうのは」 ---------- */
{
  const real = Object.getOwnPropertyDescriptor(El.prototype, 'clientWidth'), out = [];
  for (const [k, name] of [[200, 'ながいなまえのひとだ'], [248, 'ながいなまえのひとだ'], [200, 'とも']]) {
    Object.defineProperty(El.prototype, 'clientWidth', { get: () => k, configurable: true });
    const r = new Room('billiards', { rules: { balls: 15 }, names: ['ぼく', name] }); Object.assign(r.s, { turn: 1, shots: 2, group: [0, 1] }); r.draw(); frame(); const h = headText();
    out.push([k, h?.t, h && Math.round(h.w), h && h.x - h.w / 2 >= 5.9 * (k / 200) && h.x + h.w / 2 <= k - 5.9 * (k / 200), h && h.w / wide(h.t)]);
  }
  Object.defineProperty(El.prototype, 'clientWidth', real);
  ok('長い名前: 「○○の番 ・ ねらうのは」が台の幅に収まる', out.every((x) => x[3]) && out[0][1].startsWith('ながいなまえのひとだの番'), out);
  ok('長い名前: 短い名前の字の大きさは変わらない（12px）', out[2][4] === 12, out[2]);
}

/* ---------- 9 相手の玉が転がっている間は、反則も次の番も先に言わない ---------- */
{
  const r = new Room('billiards', { me: 1 }); r.set([[0, 0.5, 1.2], [1, 0.3, 0.5], [9, 0.6, 0.4]]);
  const m = { t: 'shot', n: 3, p: 0, cx: 5000, cy: 12000, vx: 20000, vy: 0, pot: [], first: null }; const fr = framesOf({ from: r.s.balls, cx: 5000, cy: 12000, vx: 20000, vy: 0 }); m.d = fr.length - 1; m.b = fr.at(-1).map(([id, x, y]) => [id, Math.round(x * U), Math.round(y * U)]);
  const put = r.put(m), ms = rollMs(r.s), early = []; const lag = r.g.turnLag?.() ?? 0;
  for (let t = 17; t < ms - 40; t += 17) { frame(); if (info() || !/^ぼくの番 ・ ねらうのは 1番$/.test(headText()?.t ?? '') || turnChip() !== 0) early.push([t, info(), headText()?.t, turnChip()]); }
  advance(120, F); const after = [info(), headText()?.t, turnChip()];
  ok('次の番: 転がっている間は「手玉を好きな所に置ける」を出さず、台の字も名前の札も打った人のまま', put && r.s.hand && ms > 1000 && !early.length, [put, ms, early[0]]);
  ok('次の番: 止まったら、反則の一言と「手玉を好きな所に置ける」が出て、札と台の字が自分の番になる', /^ファウル: どの玉にも当たらなかった　手玉を好きな所に置ける$/.test(after[0]) && after[1] === 'ねらうのは 1番' && after[2] === 1, after);
  ok('次の番: 「あなたのターン」を遅らせる長さは、転がりの残りと同じ（止まったら0）', Math.abs(lag - ms) < 40 && r.g.turnLag() === 0, [lag, ms, r.g.turnLag?.()]);
}

{ // 自分が手玉を置いて打った玉が転がっている間も出さない。字は残して見えなくするだけなので、台の場所は変わらない
  const seen = () => ($('.bl-info').style.visibility === 'hidden' ? '' : info()), tip = '手玉を好きな所に置ける';
  const start = () => { const r = new Room('billiards'); r.set([[0, 0.5, 1.2], [1, 0.3, 0.5], [9, 0.6, 0.4]], { hand: true }); return r; };
  const r = start(), first = seen(), late = []; drag(r.cv, [0.5, 1], [0.53, 1.2]); let n = 0;
  while (!r.sent.length && n < 600) { if (seen() !== '' || info() !== first) late.push([n, seen(), info()]); if (n === 20) r.draw(); n += 1; frame(); }
  ok('自分の打球: 手玉を置いて打ったあと、転がっている間は「手玉を好きな所に置ける」を見せない（字は残すので台は動かない）', first.includes(tip) && n > 60 && !late.length && r.s.shots === 4 && seen() === info(), [first, n, late[0], r.s.shots, seen()]);
  const d = start(); drag(d.cv, [0.5, 1], [0.53, 1.2]); d.deny = true; advance(20000, F);
  ok('自分の打球: 送った手が断られたら、「手玉を好きな所に置ける」がまた見える', d.sent.length === 1 && d.s.shots === 3 && seen().includes(tip), [d.sent.length, d.s.shots, seen()]);
}

/* ---------- 10 玉が落ちた音は、落ちた瞬間に ---------- */
{
  const r = new Room('billiards'); r.set(POT); potShot(r);
  const watch = (n0) => { const t0 = clock.t; let gone = null; for (let t = 0; t < 7000; t += 17) { frame(); if (gone === null && pen.n < n0) gone = clock.t; } return { gone: gone - t0, drop: played('drop', t0).map((t) => t - gone) }; };
  const mine = watch(3), ms = rollMs(r.s), w = new Room('billiards', { me: 1 }); w.set(POT); const put = w.put({ ...r.sent[0], p: 0 }), theirs = watch(3);
  const good = (x) => x.drop.length === 1 && Math.abs(x.drop[0]) < 18 && ms - x.gone > 400;
  ok('落ちた音: 打った人の画面で、玉が消えた瞬間に1回だけ鳴る', r.s.got[0] === 1 && good(mine), [r.s.got, mine, ms]);
  ok('落ちた音: 見ている人の画面でも同じ', put && good(theirs), [put, theirs, ms]);
}

/* ---------- 9 の続き: 本物の main.js で、「あなたのターン」の帯と音 ---------- */
{
  clearTimers(); const D = await boot(); const tile = $$('#game-list .tile').find((x) => x.querySelector('.tile-nm')?.textContent === 'ビリヤード');
  fire(tile, 'click'); await tick(300); fire($$('.invite-pop button').find((x) => /部屋を作る/.test(x.textContent)), 'click'); await tick(1200);
  const c = net.clients.at(-1), from = (m) => c.emit('message', c.topic, JSON.stringify({ ...m, from: 'friend0001' }));
  from({ type: 'hello', isHost: false, name: 'とも', dev: 'abcdefghij12' }); await tick(200); from({ type: 'ready', on: true, round: D.S.round }); await tick(200);
  D.S.cpus = 0; D.render(); await tick(200); fire($$('#dock button, #controls button, #board button').find((x) => /^始める/.test(x.textContent.trim())), 'click'); await tick(600);
  // 友だちが落とせずに番が自分へ来る1打（1秒より長く転がるもの）を探す
  const S = D.S, BL = GAMES.billiards, you = S.order.indexOf('friend0001'); let seed = 0, mv, s;
  for (let k = 1; k < 200 && !seed; k++) { mv = []; s = BL.init(2, k, { rules: BL.settings.reduce((a, x) => ({ ...a, [x.key]: x.def }), {}) }); while (s.winner === null && mv.length < 8 && !seed) { const p = s.turn, m = { ...BL.cpu(s, p), p }; s = BL.apply(s, m); mv.push(m); if (p === you && s.winner === null && s.turn !== you && rollMs(s) > 1000) seed = k; } }
  Object.assign(S, { seed, moves: mv.slice(0, -1), round: S.round + 1, shownKey: null }); D.render(); await tick(4000, 50, true); from({ type: 'ping' }); await tick(200, 50, true);
  from({ type: 'move', gameId: 'billiards', round: S.round, u: S.undo ?? 0, moves: mv }); const t0 = clock.t, seen = {};
  while (clock.t - t0 < rollMs(s) + 1500) { if (seen.band === undefined && $('.turn-fx')) seen.band = clock.t - t0; await tick(20, 20, true); }
  seen.sound = (played('turn', t0)[0] ?? NaN) - t0;
  const near = (v) => v >= rollMs(s) + 250 && v <= rollMs(s) + 450;
  ok('次の番: 「あなたのターン」の帯と音は、相手の玉が止まってから（本物の main.js）', S.moves.length === mv.length && near(seen.band) && near(seen.sound), `転がり ${Math.round(rollMs(s))}ms ${JSON.stringify(seen)}`);
}
const errs = stat.errs.map((e) => e.message + ' @ ' + (e.stack?.split('\n')[1] ?? '').slice(-90));
ok('途中で例外が出ない', !errs.length, [...new Set(errs)].slice(0, 4).join(' ／ '));
console.log(bad ? `review1231-billiards-logic NG ${bad}` : 'review1231-billiards-logic OK');
process.exit(bad ? 1 : 0);
