// スロットカー。机の上の8の字のコースを、全員の車が自分の車線で同時に走る。押している間だけ加速し、カーブで速すぎると滑って飛び出し、しばらく止まる。
// 2026-12-10 本人の決定（Claude が出した「テーブルゲーム × 全員同時にわいわい」の3案から本人が選んだ。分かれ目は Claude の推奨を本人が承認）:
//   - 机の上の8の字のコースを全員の車が同時に走る。押している間だけ加速し、カーブで速すぎると飛び出して数秒止まる。交差点で2台が同時に通るとぶつかって両方スピン。先に5周した人の勝ち。
//   - アクセルは「押す間だけ全開」（画面のどこかを押している間は加速、離すと減速）。
//   - 人数は2〜4人（コースは4車線）。足りない席は CPU。
// Claude の判断:
//   - 名前は「スロットカー」、仲間はアクション、決まりは action-games.md。オンラインのみ（待合室から）。PC はスペースキーでも走る。
//   - コース（目盛りは画面と同じ。上が +y）: 交差点は (0,0)。ななめの直線2本（長さ 800。向き (0.8,0.6) と (0.8,−0.6)）が交差点で交わり、
//     上と下の輪は「カーブ（143.13°）・横の直線 400・カーブ」。カーブの中心は (±200, ±400)、車線のまん中の半径は 200。
//     車線は4本で、ななめの直線1本目の進む向きの左へ −60・−20・20・60 ずらした所。上の輪は左回り・下の輪は右回りなので、上で内側の車線は下で外側になり、
//     1周の長さはどの車線も同じ（LAP。カーブの長さは整数に丸め、上と下の和をそろえた）。カーブの限界の速さ（VLIM）も車線によらず同じ（どの車線でも同じ速さで回れる）。
//   - 時計は 0.02秒（TICK）ずつ。押している間は v += ACC × (1 − v/VTOP)、離している間は v −= DRAG0 + v × DRAGK。
//     カーブの中で VLIM を超えた分だけ「滑り」（sl）がたまり、SL_MAX を超えたら飛び出す（2.5秒止まって、同じ所から速さ0で戻る）。VLIM 以下なら SL_REC ずつ戻る。
//     滑りがたまっている間は車のお尻が外へ振れて見える（少し超えるくらいなら、離せば間に合う）。
//   - 交差点: ななめの直線の上で、違う直線の2台の距離が CR より近づいたら両方スピン（1.2秒止まる）。スピンのあと 0.8秒は、だれにもぶつからない（同じ所でぶつかり続けないように）。
//   - 先に決めた周回（詳細設定「周回」3・5（最初）・10。鍵は laps。長さなので main.js の KEEP_KEYS に入れて抽選しない）を走った人の勝ち。そこで決着し、ほかの人は走った長さの順。
//     だれも走らないときのために、周回 × 30秒で打ち切る（そのときも走った長さの順）。
//   - CPU（弱め）: 局面の中で動く「自動の運転」（auto）。カーブごとにくじで「どこまで攻めるか」（限界の 86〜96%）を決め、30% はブレーキが遅れて速すぎるまま入る（その半分ほどは飛び出す）。
//     手を送らずに全員の端末が同じ計算をするので、CPU の車はどの画面でもずれない（送る数も増えない）。部屋を出た人の席も、ホストの cpu() が「自動にする」手を1つ送るだけ。
//     その人が戻ってアクセルを押すと、自動は外れる。
// 通信の作り（消しゴム落としと同じく、全員の端末が同じ計算をする）:
//   - 手は「アクセルを押した・離した」をまとめた { p, t: 'th', n: 何回目からか, a: [その人の画面の時計, …] } だけ。i 回目（0から）は i が偶数なら押した・奇数なら離した。
//     局面は車ごとに受け取った回数 f を持ち、n ≤ f < n + a.length のときだけ f 回目から先を足す（同じ手が2回届いても2回目は弾く・届かなかった手は次の送りに含まれる）。
//     効くのは画面の時計 ＋ DELAY（0.06秒）。しばらく押し引きしていなければすぐ送り、続けて刻んでいる間は
//     部屋の人の数 ÷ 3.5 秒（2人 0.57秒・3人 0.86秒・4人 1.14秒。いちばん短くて 0.3秒）に1回までにまとめる（sendMsOf）。ホストはゲストの手を全員へ送り直すので、
//     全員が細かく刻んでも、部屋全体の押した・離したの手が1秒 3.5通に収まるように（中継サーバーの1秒10通の決まり。CLAUDE.md。
//     人の数 × 0.155秒にしたら、2人でホストが直近1秒に10通送り、4人では手の行き違いの直し（state・hello）が続いて1つの端末が1秒に55通送った。tools/send-rate.mjs slotcar）。
//     届いていなければ 0.7秒ごとに送り直す。
//   - 自分の画面では、押した・離したをすぐ自分の車に当てる（まだ送っていない分も。syncSim の mine）。届いた局面がそれと同じ時刻で効かせるので、ずれない。
//   - 局面の動きはホストの進行役の手 'adv'（時計を to まで進める）でだけ進む。ホストは、決着する時刻か2秒先までを、自分の画面の時計が to ＋ 待ち（lagOf。まとめて送る間隔＋0.4秒）を過ぎてから足す。
//     待つのは、ゲストの押した・離したが（ホストの画面より少し遅れて届いても）その人の画面の時計どおりに効くようにするため。
//   - 画面は、届いた局面から自分の時計（nowTick）まで同じ計算で進めて描く。動きの計算（tick）は四則と平方根だけ（Math.sin などを入れないこと。端末で最後の桁が違いうる）。
//     カーブの長さとコースの絵だけは三角関数を使う（長さは整数に丸めている。絵は局面に関わらない）。

import { play } from '../sound.js';
import { mulberry32, keyForGame } from './util.js';
import { since, sinceAtLeast } from './party.js';
import { fitCanvas } from './action.js';

export const TICK = 20;
export const R = 200; // 車線のまん中のカーブの半径
export const OFFS = [-60, -20, 20, 60]; // 車線のずれ（ななめの直線1本目の進む向きの左へ）
const HALF = 86; // コースの半分の幅
export const DIAG = 800;
export const TOPS = 400;
export const ALPHA = Math.PI / 2 + Math.atan2(4, 3); // カーブ1つの角（143.13°）
export const A2 = Math.round(2 * R * ALPHA); // 上のカーブ1つ＋下のカーブ1つの長さ（どの車線も同じ）
const arcTop = (o) => Math.round((R - o) * ALPHA);
export const SEGS = OFFS.map((o) => [DIAG, arcTop(o), TOPS, arcTop(o), DIAG, A2 - arcTop(o), TOPS, A2 - arcTop(o)]);
export const LAP = 2 * DIAG + 2 * TOPS + 2 * A2;
export const START = 520; // 0 走ったときの1周の中の位置（ななめの直線1本目の、交差点を過ぎた所）
export const isArc = (g) => g % 2 === 1;
// 席 → 車線
export const lanesFor = (n) => (n <= 1 ? [1] : n === 2 ? [1, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3]);

export const VTOP = 21;
export const ACC = 0.42;
export const DRAG0 = 0.1;
export const DRAGK = 0.016;
export const VLIM = 11;
export const SL_MAX = 60;
export const SL_REC = 1.5;
export const OFF_T = 125; // 飛び出して止まる長さ（2.5秒）
export const SPIN_T = 60; // スピンで止まる長さ（1.2秒）
export const GHOST = 40; // スピンのあと、ぶつからない長さ
export const CR = 30; // 交差点でぶつかる距離
const NEAR = 140; // 交差点のまわり（ななめの直線の、まん中からこの長さの間だけぶつかりを見る）
export const DELAY = 3; // 押してから効くまで
export const AHEAD = 200; // 局面の時計より先の時刻は、ここまでに詰める
export const HORIZON = 100; // ホストが一度に進める長さ（2秒）
const READY_MS = 3200;
export const humansOf = (s) => s.c.reduce((x, c) => x + (c.auto ? 0 : 1), 0);
export const sendMsOf = (s) => Math.max(300, Math.round((1000 * humansOf(s)) / 3.5)); // 続けて刻んでいる間にまとめる間隔（ファイルの先頭）
export const lagOf = (s) => Math.ceil((sendMsOf(s) + 400) / TICK); // ホストが時計を進めるのを待つ長さ（目盛り）
const RESEND_MS = 700;
const MAX_A = 40;
export const LAPS = 5;
const LAP_CHOICES = [[5, '5周'], [3, '3周'], [10, '10周']];
export const lapsOf = (rules) => (LAP_CHOICES.some(([v]) => v === Number(rules?.laps)) ? Number(rules.laps) : LAPS);
export const limitOf = (laps) => laps * 1500; // 打ち切り（周回 × 30秒）
const COLORS = ['#e0553a', '#2f6fb3', '#2e9a52', '#d9a20c'];

/* ---------- 動き（全員の端末と自動確認が使う。画面に依存しない） ---------- */

// 1周の中の位置 → [区間, 区間の中の長さ, 区間の残り]
export function segOf(L, pos) {
  const seg = SEGS[L];
  let u = pos;
  for (let g = 0; g < 8; g++) {
    if (u < seg[g]) return [g, u, seg[g] - u];
    u -= seg[g];
  }
  return [7, seg[7], 0];
}
export const posOf = (d) => (d + START) % LAP;
export const lapOf = (d) => Math.floor(d / LAP); // 走り終えた周の数

// ななめの直線の上の位置（交差点のぶつかりに使う。四則だけ）
export function diagXY(L, g, u) {
  const o = OFFS[L];
  if (g === 0) return [-320 - 0.6 * o + 0.8 * u, -240 + 0.8 * o + 0.6 * u];
  return [-320 + 0.6 * o + 0.8 * u, 240 + 0.8 * o - 0.6 * u];
}

function car() {
  return { d: 0, v: 0, th: 0, f: 0, lk: 0, sl: 0, off: 0, spin: 0, nh: 0, auto: false, cs: -1, cm: 1, ce: 0, dr: 0, cr: 0 };
}

export function clone(s) {
  return { ...s, c: s.c.map((c) => ({ ...c })), pend: s.pend.map((q) => ({ ...q })), lane: s.lane };
}

const hash = (s, p, x) => (Math.imul(s.seed | 0, 2654435761) ^ Math.imul(p + 1, 40503) ^ Math.imul(x + 7, 9973)) >>> 0;

// 自動の運転（CPU）: いま押すか。カーブに入るたびに、くじで攻め方を決める（局面の c.cs・cm・ce を書き換える）
export function autoTh(s, p) {
  const c = s.c[p];
  const pos = posOf(c.d);
  const [g, , rem] = segOf(s.lane[p], pos);
  const idx = Math.floor((c.d + START) / LAP) * 8 + g;
  if (idx !== c.cs) {
    c.cs = idx;
    const rnd = mulberry32(hash(s, p, idx));
    c.cm = 0.86 + rnd() * 0.1;
    c.ce = rnd() < 0.3 ? 3 + rnd() * 5 : 0;
  }
  if (isArc(g)) return c.v < VLIM * c.cm ? 1 : 0;
  const target = VLIM * c.cm + c.ce;
  const dec = DRAG0 + DRAGK * target;
  return c.v * c.v - target * target > 2 * dec * rem ? 0 : 1;
}

// 押した・離したを局面に積む（apply と、自分の画面の先回りが使う）。受け付けなければ false
export function addToggles(s, p, n, a) {
  const c = s.c[p];
  if (!c || !Number.isInteger(n) || !Array.isArray(a) || !a.length || a.length > MAX_A || n < 0 || n > c.f || n + a.length <= c.f) return false;
  let lk = c.lk;
  for (let j = c.f; j < n + a.length; j++) {
    const k = a[j - n];
    if (!Number.isInteger(k) || k < lk || k < 0) return false;
    lk = k;
  }
  for (let j = c.f; j < n + a.length; j++) {
    const k = a[j - n];
    s.pend.push({ p, j, at: Math.max(s.t, Math.min(k, s.t + AHEAD) + DELAY) });
  }
  c.f = n + a.length;
  c.lk = lk;
  c.auto = false;
  s.pend.sort((x, y) => x.at - y.at || x.p - y.p || x.j - y.j);
  return true;
}

// 1目盛り進める（s を書き換える）。ev(種類, …) は画面の音と光に使う（局面の計算では渡さない）
function tick(s, ev) {
  if (s.pend.length) {
    let i = 0;
    while (i < s.pend.length && s.pend[i].at <= s.t) {
      const q = s.pend[i];
      s.c[q.p].th = q.j % 2 === 0 ? 1 : 0;
      i++;
    }
    if (i) s.pend = s.pend.slice(i);
  }
  for (let p = 0; p < s.n; p++) {
    const c = s.c[p];
    if (c.off > 0) {
      c.off -= 1;
      if (c.off === 0) { c.v = 0; c.sl = 0; c.nh = s.t + GHOST; ev?.('back', p); }
      continue;
    }
    if (c.spin > 0) { c.spin -= 1; c.v = 0; continue; }
    const th = c.auto ? autoTh(s, p) : c.th;
    if (th) c.v += ACC * (1 - c.v / VTOP);
    else c.v -= DRAG0 + c.v * DRAGK;
    if (c.v < 0) c.v = 0;
    const lap0 = lapOf(c.d);
    c.d += c.v;
    if (lapOf(c.d) > lap0) ev?.('lap', p, lapOf(c.d));
    const [g] = segOf(s.lane[p], posOf(c.d));
    const over = c.v - VLIM;
    if (isArc(g) && over > 0) c.sl += over;
    else c.sl = Math.max(0, c.sl - SL_REC);
    if (c.sl > SL_MAX) {
      c.off = OFF_T;
      c.dr += 1;
      c.sl = 0;
      c.fv = c.v; // 飛び出した速さ（画面の飛び方に使う）
      c.v = 0;
      ev?.('derail', p);
    }
  }
  // 交差点のぶつかり
  const on = [];
  for (let p = 0; p < s.n; p++) {
    const c = s.c[p];
    if (c.off || c.spin || s.t < c.nh) continue;
    const [g, u] = segOf(s.lane[p], posOf(c.d));
    if ((g === 0 || g === 4) && u > DIAG / 2 - NEAR && u < DIAG / 2 + NEAR) on.push([p, g, ...diagXY(s.lane[p], g, u)]);
  }
  for (let i = 0; i < on.length; i++) {
    for (let j = i + 1; j < on.length; j++) {
      const a = on[i];
      const b = on[j];
      if (a[1] === b[1]) continue;
      const dx = a[2] - b[2];
      const dy = a[3] - b[3];
      if (dx * dx + dy * dy >= CR * CR) continue;
      for (const q of [a[0], b[0]]) {
        const c = s.c[q];
        if (c.spin) continue;
        c.spin = SPIN_T;
        c.v = 0;
        c.sl = 0;
        c.nh = s.t + SPIN_T + GHOST;
        c.cr += 1;
      }
      ev?.('crash', a[0], b[0], (a[2] + b[2]) / 2, (a[3] + b[3]) / 2);
    }
  }
  s.t += 1;
  const goal = s.laps * LAP;
  if (s.c.some((c) => c.d >= goal) || s.t >= limitOf(s.laps)) s.phase = 'end';
}

// 時計を T まで進める（s を書き換えて返す）。決着したらそこで止める
export function run(s, T, ev) {
  while (s.phase === 'play' && s.t < T) tick(s, ev);
  return s;
}

// ホストが次に時計を進める先: 2秒先までに決着すればその時刻、しなければ2秒先
const advMemo = new WeakMap();
export function advTarget(s) {
  if (advMemo.has(s)) return advMemo.get(s);
  const lim = s.t + HORIZON;
  const w = run(clone(s), lim);
  const T = w.phase === 'end' ? w.t : lim;
  advMemo.set(s, T);
  return T;
}

// 走った長さの順（同じなら席の順）
export const rankOf = (s) => s.c.map((_, p) => p).sort((a, b) => s.c[b].d - s.c[a].d || a - b);

// この端末の時計。レースの始まりの局面を初めて見たときから数え（途中から開いた画面はホストの時計の続きから）、届いた局面より遅れていたら追いつかせる
export function nowTick(s) {
  if (s.phase !== 'play') return s.t;
  const id = `slotcar:${s.seed}:${s.n}`;
  const t = Math.floor(since(id) / TICK);
  if (t < s.t) { sinceAtLeast(id, s.t * TICK); return s.t; }
  return t;
}

/* ---------- コースの形（画面だけ。三角関数を使う） ---------- */

// 車線 L（ずれ o）の1周の中の位置 pos → [x, y, 進む向き（ラジアン。上が +y）]
export function geomAt(o, pos, L = null) {
  const seg = L === null ? [DIAG, (R - o) * ALPHA, TOPS, (R - o) * ALPHA, DIAG, (R + o) * ALPHA, TOPS, (R + o) * ALPHA] : SEGS[L];
  let u = ((pos % LAP) + LAP) % LAP;
  let g = 0;
  while (g < 7 && u >= seg[g]) { u -= seg[g]; g++; }
  const f = seg[g] ? Math.min(1, u / seg[g]) : 0;
  const rT = R - o;
  const rB = R + o;
  switch (g) {
    case 0: return [-320 - 0.6 * o + 0.8 * u, -240 + 0.8 * o + 0.6 * u, Math.atan2(0.6, 0.8)];
    case 1: { const a = Math.atan2(-0.8, 0.6) + f * ALPHA; return [200 + rT * Math.cos(a), 400 + rT * Math.sin(a), a + Math.PI / 2]; }
    case 2: return [200 - f * 400, 400 + rT, Math.PI];
    case 3: { const a = Math.PI / 2 + f * ALPHA; return [-200 + rT * Math.cos(a), 400 + rT * Math.sin(a), a + Math.PI / 2]; }
    case 4: return [-320 + 0.6 * o + 0.8 * u, 240 + 0.8 * o - 0.6 * u, Math.atan2(-0.6, 0.8)];
    case 5: { const a = Math.atan2(0.8, 0.6) - f * ALPHA; return [200 + rB * Math.cos(a), -400 + rB * Math.sin(a), a - Math.PI / 2]; }
    case 6: return [200 - f * 400, -400 - rB, Math.PI];
    default: { const a = -Math.PI / 2 - f * ALPHA; return [-200 + rB * Math.cos(a), -400 + rB * Math.sin(a), a - Math.PI / 2]; }
  }
}

/* ---------- 画面 ---------- */

const VW = 1040;
const VH = 1440;
const CAR_L = 50;
const CAR_W = 26;
const FONT = '"Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
let ui = null;

// 確認の台本（tools/probes/）が、いま画面に出している車を読む。ゲームでは使わない
export const peekUi = () => (ui ? {
  t: ui.sim?.st.t ?? ui.cur.s.t, phase: ui.cur.s.phase, me: ui.me, hold: ui.hold.size > 0 || ui.space,
  cars: (ui.sim?.st ?? ui.cur.s).c.map((c, p) => ({ d: Math.round(c.d + (ui.off[p] ?? 0)), v: Math.round(c.v * 10) / 10, th: c.th, off: c.off, spin: c.spin, auto: c.auto, f: c.f })),
  tg: ui.tg ? { base: ui.tg.base, n: ui.tg.ks.length, sent: ui.tg.sentTotal } : null, offMax: Math.max(0, ...Object.values(ui.off).map(Math.abs)),
} : null);

const sx = (x, k) => (x + VW / 2) * k;
const sy = (y, k) => (VH / 2 - y) * k;

function onEvent(kind, a, b, x, y) {
  if (!ui) return;
  const now = performance.now();
  if (kind === 'derail') {
    ui.fx.push({ kind, p: a, at: now });
    play('wall');
  } else if (kind === 'crash') {
    ui.fx.push({ kind, x, y, at: now });
    play('punch');
  } else if (kind === 'lap' && a === ui.me) {
    const left = ui.cur.s.laps - b;
    if (left === 1) { ui.banner = { text: 'ファイナルラップ', at: now }; play('call'); } else if (left > 1) play('pop');
  }
}

// 自分の押した・離した（ui.tg）のうち、局面にまだ入っていない分を局面に積む
function mine(st) {
  const tg = ui.tg;
  if (ui.me === null || !tg || tg.key !== st.seed) return;
  const c = st.c[ui.me];
  const total = tg.base + tg.ks.length;
  if (c.f >= total || c.f < tg.base) return;
  addToggles(st, ui.me, c.f, tg.ks.slice(c.f - tg.base, c.f - tg.base + MAX_A));
}

// 届いた局面から、この端末の時計まで進めた局面（画面に出す）
function syncSim() {
  const s = ui.cur.s;
  if (s.phase !== 'play') { ui.sim = null; return; }
  const T = nowTick(s);
  if (ui.sim && ui.sim.base === s) { mine(ui.sim.st); run(ui.sim.st, T, onEvent); return; }
  let old = null;
  if (ui.sim && ui.sim.st.seed === s.seed) { mine(ui.sim.st); run(ui.sim.st, T, onEvent); old = ui.sim.st; }
  const st = clone(s);
  mine(st);
  run(st, T);
  for (let p = 0; p < s.n; p++) {
    const a = old?.c[p];
    const b = st.c[p];
    const o0 = ui.off[p] ?? 0;
    // 位置が変わったら、0.1秒ほどかけて寄せる（飛び出し・スピンの有無が変わったら寄せない）
    ui.off[p] = a && !a.off === !b.off && !a.spin === !b.spin && Math.abs(a.d + o0 - b.d) < 400 ? a.d + o0 - b.d : 0;
  }
  ui.sim = { base: s, st };
}

function viewOf() {
  return ui.sim ? ui.sim.st : ui.cur.s;
}

// コースの絵（大きさが変わったときだけ描き直す）
function trackCanvas(k) {
  if (ui.bg && ui.bg.k === k) return ui.bg.c;
  const c = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(VW * k * dpr);
  c.height = Math.round(VH * k * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // 机
  g.fillStyle = '#b5824f';
  g.fillRect(0, 0, VW * k, VH * k);
  g.strokeStyle = 'rgba(110,64,28,.22)';
  g.lineWidth = Math.max(1, 3 * k);
  for (let i = 0; i < 14; i++) {
    const yy = (VH * (i + 0.5) * k) / 14;
    g.beginPath();
    g.moveTo(0, yy);
    g.bezierCurveTo(VW * 0.3 * k, yy + (i % 2 ? 16 : -12) * k, VW * 0.6 * k, yy + (i % 3 ? -14 : 18) * k, VW * k, yy + (i % 2 ? -5 : 7) * k);
    g.stroke();
  }
  const path = (o, from = 0, to = LAP, step = 6) => {
    g.beginPath();
    for (let q = from; q <= to; q += step) {
      const [x, y] = geomAt(o, q);
      if (q === from) g.moveTo(sx(x, k), sy(y, k)); else g.lineTo(sx(x, k), sy(y, k));
    }
  };
  g.lineJoin = 'round';
  g.lineCap = 'round';
  // 影と路面
  g.save();
  g.translate(6 * k, 8 * k);
  path(0); g.closePath();
  g.strokeStyle = 'rgba(40,20,5,.35)';
  g.lineWidth = (2 * HALF + 10) * k;
  g.stroke();
  g.restore();
  path(0); g.closePath();
  g.strokeStyle = '#25272b';
  g.lineWidth = (2 * HALF + 10) * k;
  g.stroke();
  g.strokeStyle = '#3b3f46';
  g.lineWidth = 2 * HALF * k;
  g.stroke();
  // カーブの外側の縁石（上の輪は右側＝−、下の輪は左側＝＋が外）
  const segLen = (o) => [DIAG, (R - o) * ALPHA, TOPS, (R - o) * ALPHA, DIAG, (R + o) * ALPHA, TOPS, (R + o) * ALPHA];
  const curb = (o, g0, g1) => {
    const sl = segLen(o);
    const a = sl.slice(0, g0).reduce((x, y) => x + y, 0);
    const b = a + sl.slice(g0, g1 + 1).reduce((x, y) => x + y, 0);
    path(o, a, b, 4);
    g.lineWidth = 9 * k;
    g.lineCap = 'butt';
    g.strokeStyle = '#f4f1ea';
    g.setLineDash([]);
    g.stroke();
    g.strokeStyle = '#d23a2e';
    g.setLineDash([16 * k, 16 * k]);
    g.stroke();
    g.setLineDash([]);
    g.lineCap = 'round';
  };
  curb(-HALF + 4, 1, 3);
  curb(HALF - 4, 5, 7);
  // 白い縁の線（交差点のまわりは引かない）
  for (const o of [-HALF + 2, HALF - 2]) {
    g.strokeStyle = 'rgba(255,255,255,.75)';
    g.lineWidth = 2.5 * k;
    let drawing = false;
    g.beginPath();
    for (let q = 0; q <= LAP; q += 6) {
      const [x, y] = geomAt(o, q);
      if (x * x + y * y < 150 * 150) { drawing = false; continue; }
      if (drawing) g.lineTo(sx(x, k), sy(y, k)); else { g.moveTo(sx(x, k), sy(y, k)); drawing = true; }
    }
    g.stroke();
  }
  // 溝とレール
  OFFS.forEach((o, L) => {
    for (const dx of [-6, 6]) {
      path(o + dx, 0, LAP, 6);
      g.strokeStyle = 'rgba(200,205,212,.55)';
      g.lineWidth = 1.6 * k;
      g.stroke();
    }
    path(o, 0, LAP, 6);
    g.strokeStyle = '#111';
    g.lineWidth = 3.2 * k;
    g.stroke();
    // スタートの所に車線の色の印
    const [x, y, h] = geomAt(o, START - 30);
    g.fillStyle = COLORS[L];
    g.beginPath();
    g.arc(sx(x - Math.cos(h) * 0, k), sy(y, k), 7 * k, 0, Math.PI * 2);
    g.fill();
  });
  // スタートとゴールの線（市松）
  {
    const [x, y, h] = geomAt(0, START);
    g.save();
    g.translate(sx(x, k), sy(y, k));
    g.rotate(-h);
    const sq = 12;
    for (let i = -HALF; i < HALF; i += sq) {
      for (let j = 0; j < 2; j++) {
        g.fillStyle = ((i + HALF) / sq + j) % 2 ? '#111' : '#fff';
        g.fillRect((j * sq - sq) * k, i * k, sq * k, sq * k);
      }
    }
    g.restore();
  }
  ui.bg = { k, c };
  return c;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawCar(g, k, x, y, ang, col, { mine: isMe = false, alpha = 1, glow = false } = {}) {
  g.save();
  g.globalAlpha = alpha;
  g.translate(sx(x, k), sy(y, k));
  g.rotate(-ang);
  const L = CAR_L * k;
  const W = CAR_W * k;
  if (isMe) {
    g.fillStyle = 'rgba(255,214,70,.45)';
    g.beginPath();
    g.ellipse(0, 0, L * 0.75, W * 0.95, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(0,0,0,.35)';
  roundRect(g, -L / 2 + 3 * k, -W / 2 + 4 * k, L, W, 8 * k);
  g.fill();
  // タイヤ
  g.fillStyle = '#151515';
  for (const fx of [-0.3, 0.3]) for (const fy of [-1, 1]) g.fillRect(fx * L - 6 * k, fy * (W / 2) - 3 * k + (fy < 0 ? -1 : 0) * k, 12 * k, 6 * k);
  // 車体
  g.fillStyle = col;
  roundRect(g, -L / 2, -W / 2, L, W, 9 * k);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,.45)';
  g.lineWidth = 1.2 * k;
  g.stroke();
  // 白い線と窓
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.fillRect(-L / 2 + 4 * k, -2.5 * k, L - 8 * k, 5 * k);
  g.fillStyle = '#1d2733';
  roundRect(g, -2 * k, -W / 2 + 4 * k, 12 * k, W - 8 * k, 4 * k);
  g.fill();
  // うしろの羽
  g.fillStyle = 'rgba(0,0,0,.55)';
  g.fillRect(-L / 2 - 2 * k, -W / 2 + 1 * k, 5 * k, W - 2 * k);
  if (glow) {
    g.fillStyle = 'rgba(255,170,60,.85)';
    g.beginPath();
    g.ellipse(-L / 2 - 7 * k, 0, 6 * k, 4 * k, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function bigText(g, k, text, x, y, { size = 90, fill = '#fff', edge = 'rgba(40,20,5,.85)', alpha = 1 } = {}) {
  g.save();
  g.globalAlpha = Math.max(0, Math.min(1, alpha));
  g.font = `900 ${size * k}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(3, size * 0.16 * k);
  g.strokeStyle = edge;
  g.strokeText(text, sx(x, k), sy(y, k));
  g.fillStyle = fill;
  g.fillText(text, sx(x, k), sy(y, k));
  g.restore();
}

// 車を描く位置（飛び出している間は、飛び出した向きへ転がっていく）
function carPose(st, p, now) {
  const c = st.c[p];
  const L = st.lane[p];
  const d = c.d + (ui.off[p] ?? 0);
  const [x, y, h] = geomAt(OFFS[L], posOf(d), L);
  const [g] = segOf(L, posOf(c.d));
  if (c.off > 0) {
    const e = OFF_T - c.off; // 飛び出してからの目盛り
    const f = Math.min(1, e / 22);
    const run2 = (1 - (1 - f) * (1 - f)) * (60 + (c.fv ?? VLIM) * 9);
    const turn = g === 5 || g === 7 ? -1 : 1;
    const out = h - turn * 0.45; // 外へそれる
    // 絵の外へは出さない
    const fx = Math.max(-VW / 2 + 34, Math.min(VW / 2 - 34, x + Math.cos(out) * run2));
    const fy = Math.max(-VH / 2 + 34, Math.min(VH / 2 - 34, y + Math.sin(out) * run2));
    return { x: fx, y: fy, a: h + f * 5.5 * turn, alpha: c.off < 25 ? 0.4 + 0.6 * ((Math.floor(c.off / 4) % 2)) : 1, off: true };
  }
  if (c.spin > 0) return { x, y, a: h + ((SPIN_T - c.spin) / SPIN_T) * Math.PI * 4, alpha: 1 };
  // 滑っている間は、お尻が外へ振れる（上の輪は左回り・下の輪は右回り）
  const turn = g === 5 || g === 7 ? -1 : g === 1 || g === 3 ? 1 : 0;
  return { x, y, a: h + turn * Math.min(1, c.sl / SL_MAX) * 0.75, alpha: 1, slide: c.sl / SL_MAX };
}

/* ---------- 演出（2026-12-10 の UI・UX の31回目。本人の答え「おすすめ7つを作る」のうちスロットカーの3つ。分かれ目は Claude の判断） ----------
   6. 名前の札の行をやめ、左の板を順位表にする（drawRanks。行は ui.rowY で滑って入れ替わる。部屋を出た人・応答なしの人の行は薄く）。
   8. 飛び出した車のまわりに、戻るまで減っていく輪（c.off / OFF_T）と、戻る所（同じ d のコースの上）に薄い車の影（drawOffRing）。
   9. ゴールのスロー（ui.rep）: だれかが周回を走り切って決着したら、REP_LEAD のあいだ盤を暗くし、最後の REP_TICKS 目盛り（1秒）を 0.5倍（REP_MS）で流し直して、
      勝った車の通り道を金の線で残し、流し終えたら勝った車を金の輪で囲み、ほかの車に「あと◯周」（drawEndMarks）。流し直すのは、この画面が描き替えごとに覚えた車の絵の位置（ui.trail）で、
      局面からは作らない（送りもしない）。時間切れの決着と、開き直した画面（覚えが無い）では流さず、輪と「あと◯周」だけ。判子は流し終えるまで待たせる（render の data-end-hold）。 */
const quiet = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const REP_TICKS = 50;
const REP_LEAD = 300;
const REP_MS = 2000;
const REP_TAIL = 400;
const doneOf = (s) => s.c.some((c) => c.d >= s.laps * LAP);

function drawOffRing(g, k, st, p, pose) {
  const c = st.c[p];
  const L = st.lane[p];
  const [x, y, h] = geomAt(OFFS[L], posOf(c.d), L);
  drawCar(g, k, x, y, h, COLORS[L], { alpha: 0.35 }); // 戻る所
  const cx = sx(pose.x, k), cy = sy(pose.y, k), r = 40 * k;
  g.lineWidth = 7 * k;
  g.strokeStyle = 'rgba(255,255,255,.28)';
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#ffd54a';
  g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (c.off / OFF_T)); g.stroke();
}

// 決着のあと: 勝った車の金の輪と、ほかの車の「あと◯周」（poses: 席 → 絵の位置）
function drawEndMarks(g, k, s, poses) {
  const goal = s.laps * LAP;
  const w = rankOf(s)[0];
  for (let p = 0; p < s.n; p++) {
    const ps = poses[p];
    if (!ps) continue;
    if (p === w) {
      g.strokeStyle = '#ffd54a';
      g.lineWidth = 7 * k;
      g.beginPath(); g.arc(sx(ps.x, k), sy(ps.y, k), 52 * k, 0, Math.PI * 2); g.stroke();
      continue;
    }
    const left = Math.max(0.1, Math.ceil(((goal - s.c[p].d) / LAP) * 10) / 10);
    bigText(g, k, `あと${left.toFixed(1)}周`, ps.x, ps.y - 52, { size: 30, fill: '#fff' });
  }
}

// 覚えた車の位置（ui.trail）から、時刻 t の位置を作る（前後の2つの間をならす）
function trailAt(t) {
  const tr = ui.trail;
  let i = tr.findIndex((f) => f.t >= t);
  if (i < 0) return tr[tr.length - 1];
  if (i === 0) return tr[0];
  const a = tr[i - 1], b = tr[i];
  const u = (t - a.t) / Math.max(1, b.t - a.t);
  return { t, poses: a.poses.map((pa, p) => {
    const pb = b.poses[p];
    if (!pa || !pb || Math.hypot(pb.x - pa.x, pb.y - pa.y) > 200) return u < 0.5 ? pa : pb;
    return { x: pa.x + (pb.x - pa.x) * u, y: pa.y + (pb.y - pa.y) * u, a: pa.a + (pb.a - pa.a) * u, alpha: pb.alpha };
  }) };
}

function drawReplay(g, k, s, st, now) {
  const rep = ui.rep;
  const e = now - rep.at;
  g.fillStyle = `rgba(0,0,0,${(0.4 * Math.min(1, e / REP_LEAD)).toFixed(3)})`;
  g.fillRect(0, 0, VW * k, VH * k);
  drawRanks(g, k, s, st);
  const u = quiet() ? 1 : Math.max(0, Math.min(1, (e - REP_LEAD) / REP_MS));
  const t = rep.t0 + (rep.t1 - rep.t0) * u;
  const fr = trailAt(t);
  const w = rankOf(s)[0];
  // 勝った車の通り道
  g.strokeStyle = 'rgba(255,214,70,.85)';
  g.lineWidth = 6 * k;
  g.lineCap = 'round';
  g.beginPath();
  let first = true;
  for (const f of ui.trail) {
    if (f.t < rep.t0 || f.t > t) continue;
    const ps = f.poses[w];
    if (!ps) continue;
    if (first) { g.moveTo(sx(ps.x, k), sy(ps.y, k)); first = false; } else g.lineTo(sx(ps.x, k), sy(ps.y, k));
  }
  g.stroke();
  fr.poses.forEach((ps, p) => { if (ps && p !== ui.me) drawCar(g, k, ps.x, ps.y, ps.a, COLORS[s.lane[p]], { alpha: ps.alpha }); });
  const mine = ui.me !== null ? fr.poses[ui.me] : null;
  if (mine) drawCar(g, k, mine.x, mine.y, mine.a, COLORS[s.lane[ui.me]], { mine: true, alpha: mine.alpha });
  if (u >= 1) {
    rep.done = true;
    drawEndMarks(g, k, s, fr.poses);
  } else if (e > REP_LEAD) bigText(g, k, 'スロー', 0, 560, { size: 40, fill: '#fff', alpha: 0.85 });
}

function draw(now) {
  const g = ui.ctx;
  const k = ui.scale / VW;
  const s = ui.cur.s;
  const st = viewOf();
  g.drawImage(trackCanvas(k), 0, 0, VW * k, VH * k);
  if (ui.rep) {
    drawReplay(g, k, s, st, now);
    drawHud(g, k, now, s, st);
    return;
  }
  drawRanks(g, k, s, st); // 板は車より先に描く（3〜4人の板は、左のカーブで飛び出した車が止まる所にかかり、上に描くと車が暗く沈んだ。2027-01-01）
  // 車（自分の車をいちばん上に）
  const order = [...Array(st.n).keys()].sort((a, b) => (a === ui.me) - (b === ui.me));
  const poses = [];
  for (const p of order) {
    const pose = carPose(st, p, now);
    poses[p] = pose;
    const c = st.c[p];
    if (pose.off && s.phase === 'play') drawOffRing(g, k, st, p, pose);
    if (pose.slide > 0.25) {
      // タイヤの煙
      g.fillStyle = `rgba(235,235,235,${Math.min(0.5, pose.slide * 0.5)})`;
      for (let i = 0; i < 3; i++) {
        const r = (8 + i * 6) * k;
        g.beginPath();
        g.arc(sx(pose.x - Math.cos(pose.a) * (30 + i * 12), k), sy(pose.y - Math.sin(pose.a) * (30 + i * 12), k), r, 0, Math.PI * 2);
        g.fill();
      }
    }
    drawCar(g, k, pose.x, pose.y, pose.a, COLORS[st.lane[p]], { mine: p === ui.me, alpha: pose.alpha, glow: !c.off && !c.spin && (c.auto ? false : c.th === 1) && s.phase === 'play' });
    if (pose.off && c.off > 25) {
      g.font = `800 ${30 * k}px ${FONT}`;
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.fillText('💫', sx(pose.x, k), sy(pose.y + 40, k));
    }
  }
  // ぶつかった所の光
  ui.fx = ui.fx.filter((f) => now - f.at < 900);
  for (const f of ui.fx) {
    if (f.kind !== 'crash') continue;
    const e = (now - f.at) / 900;
    g.strokeStyle = `rgba(255,230,90,${1 - e})`;
    g.lineWidth = 5 * k;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r0 = (20 + e * 40) * k;
      const r1 = (40 + e * 70) * k;
      g.beginPath();
      g.moveTo(sx(f.x, k) + Math.cos(a) * r0, sy(f.y, k) + Math.sin(a) * r0);
      g.lineTo(sx(f.x, k) + Math.cos(a) * r1, sy(f.y, k) + Math.sin(a) * r1);
      g.stroke();
    }
  }
  if (s.phase === 'end') drawEndMarks(g, k, s, poses); // 流し直しの覚えが無いとき（開き直した画面・動きを減らす設定・時間切れの決着。時間切れは 2026-12-15 の Codex の点検で足した）
  drawHud(g, k, now, s, st);
}

// 名前を幅に収める（はみ出す分を … にする）
function fitName(g, name, w) {
  if (g.measureText(name).width <= w) return name;
  const cs = [...name];
  while (cs.length > 1 && g.measureText(cs.join('') + '…').width > w) cs.pop();
  return cs.join('') + '…';
}

// 左の板: 順位表（色・名前・周回。抜かれたら行が滑って入れ替わる。UI・UX の31回目）
function drawRanks(g, k, s, st) {
  const order = rankOf(st);
  const rowH = 46, H = st.n * rowH + 52, top = H / 2; // 板は左の空いた所の縦のまん中（人が少ないと低くなる）
  const x0 = -515, w = 232;
  g.fillStyle = 'rgba(30,18,8,.6)';
  roundRect(g, sx(x0, k), sy(top, k), w * k, H * k, 18 * k);
  g.fill();
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillStyle = '#ffe9b8';
  g.font = `800 ${24 * k}px ${FONT}`;
  g.fillText(`${s.laps}周レース`, sx(x0 + w / 2, k), sy(top - 26, k));
  for (let p = 0; p < st.n; p++) {
    const want = order.indexOf(p);
    const y0 = ui.rowY[p] ?? want;
    ui.rowY[p] = quiet() ? want : y0 + (want - y0) * 0.18;
    const ry = top - 48 - (ui.rowY[p] + 0.5) * rowH;
    const c = st.c[p];
    const o = ui.cur.o;
    const faint = !!(o.away?.[p] || o.sub?.[p]);
    if (p === ui.me) {
      g.fillStyle = 'rgba(255,214,70,.28)';
      roundRect(g, sx(x0 + 6, k), sy(ry + rowH / 2 - 3, k), (w - 12) * k, (rowH - 6) * k, 10 * k);
      g.fill();
    }
    g.globalAlpha = faint ? 0.5 : 1;
    g.fillStyle = COLORS[st.lane[p]];
    g.beginPath();
    g.arc(sx(x0 + 18, k), sy(ry, k), 9 * k, 0, Math.PI * 2);
    g.fill();
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = `800 ${28 * k}px ${FONT}`;
    const name = p === ui.me ? 'あなた' : o.names?.[p] ?? '';
    g.fillText(fitName(g, name, 158 * k), sx(x0 + 32, k), sy(ry, k));
    // 周回は何周目かの数だけ（いくつで終わりかは板の上の「◯周レース」）
    g.textAlign = 'right';
    g.fillStyle = '#ffe9b8';
    g.font = `900 ${28 * k}px ${FONT}`;
    const mark = s.phase !== 'play' ? '' : c.off > 0 ? '💫' : c.spin > 0 ? '💥' : '';
    g.fillText(mark || `${Math.min(s.laps, lapOf(c.d) + 1)}`, sx(x0 + w - 12, k), sy(ry, k));
    g.globalAlpha = 1;
  }
}

// 右: 速さの目盛り（赤い線がカーブの限界）。始まる前は信号（左の順位表 drawRanks は、車より先に draw が描く）
function drawHud(g, k, now, s, st) {
  const me = ui.me;
  const c = me !== null ? st.c[me] : null;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (me !== null) {
    // 速さの目盛り
    const x0 = sx(412, k); // 板は「はやさ」の3文字が入る幅（目盛りの左右に 31 ずつ）
    const y0 = sy(-120, k);
    const h = 240 * k;
    const w = 34 * k;
    g.fillStyle = 'rgba(30,18,8,.55)';
    roundRect(g, x0 - 31 * k, y0 - h - 46 * k, w + 62 * k, h + 92 * k, 16 * k);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.18)';
    g.fillRect(x0, y0 - h, w, h);
    const f = Math.min(1, c.v / VTOP);
    const [sg] = segOf(st.lane[me], posOf(c.d));
    const over = c.v > VLIM;
    g.fillStyle = over ? (isArc(sg) ? (Math.floor(now / 120) % 2 ? '#ff3b2f' : '#ff9d2f') : '#ffb13b') : '#5fd17a';
    g.fillRect(x0, y0 - h * f, w, h * f);
    const ly = y0 - h * (VLIM / VTOP);
    g.strokeStyle = '#ff3b2f';
    g.lineWidth = 4 * k;
    g.beginPath();
    g.moveTo(x0 - 8 * k, ly);
    g.lineTo(x0 + w + 8 * k, ly);
    g.stroke();
    g.fillStyle = '#ffe9b8';
    g.font = `800 ${29 * k}px ${FONT}`;
    g.fillText('はやさ', x0 + w / 2, y0 - h - 24 * k);
    if (c.sl > SL_MAX * 0.35 && !c.off) bigText(g, k, 'すべってる！', 0, -400, { size: 54, fill: '#ffcf3a', alpha: 0.95 });
  }
  // 始まる前の信号
  if (s.phase === 'ready') {
    const e = now - ui.stateAt;
    const lit = Math.min(3, Math.floor(e / 800) + 1);
    g.fillStyle = 'rgba(20,20,24,.85)';
    roundRect(g, sx(-170, k), sy(-320, k), 340 * k, 160 * k, 26 * k);
    g.fill();
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i < lit ? '#ff3b2f' : '#3a1210';
      g.beginPath();
      g.arc(sx(-100 + i * 100, k), sy(-400, k), 42 * k, 0, Math.PI * 2);
      g.fill();
    }
  } else if (s.phase === 'play' && st.t < 70) {
    const a = 1 - st.t / 70;
    g.globalAlpha = a;
    g.fillStyle = 'rgba(20,20,24,.85)';
    roundRect(g, sx(-170, k), sy(-320, k), 340 * k, 160 * k, 26 * k);
    g.fill();
    for (let i = 0; i < 3; i++) {
      g.fillStyle = '#3cff6e';
      g.beginPath();
      g.arc(sx(-100 + i * 100, k), sy(-400, k), 42 * k, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  // 大きな字
  if (me !== null && st.c[me].off > 0 && s.phase === 'play') bigText(g, k, 'コースアウト！', 0, 400, { size: 74, fill: '#ff6b5a' });
  else if (me !== null && st.c[me].spin > 0) bigText(g, k, 'ガシャン！', 0, 400, { size: 80, fill: '#ffd54a' });
  else if (ui.banner && now - ui.banner.at < 1600) bigText(g, k, ui.banner.text, 0, 400, { size: 70, fill: '#ffe066', alpha: Math.min(1, (1600 - (now - ui.banner.at)) / 300) });
  if (s.phase === 'end' && !(ui.rep && !ui.rep.done)) {
    const w = rankOf(s)[0];
    const over = !doneOf(s); // 時間切れ（だれもゴールしていない）
    const text = me === null ? (over ? '時間切れ！' : 'ゴール！') : w === me ? (over ? '時間切れ！ 1位' : '1位でゴール！') : `${rankOf(s).indexOf(me) + 1}位でおわり`;
    bigText(g, k, text, 0, 400, { size: 78, fill: w === me ? '#ffe066' : '#fff' });
  }
}

// 押している・離しているが、送った（局面に積んだ）ものと違ったら、1回足す
function noteHold() {
  const s = ui.cur.s;
  if (ui.me === null || s.phase !== 'play' || !ui.tg) return;
  const tg = ui.tg;
  const want = ui.hold.size > 0 || ui.space;
  const cur = (tg.base + tg.ks.length) % 2 === 1;
  if (want === cur) return;
  const T = nowTick(s);
  const last = tg.ks.length ? tg.ks[tg.ks.length - 1] : s.c[ui.me].lk;
  tg.ks.push(Math.max(T, last));
  if (ui.sim) mine(ui.sim.st);
}

function sendHold(now) {
  const s = ui.cur.s;
  const tg = ui.tg;
  if (ui.me === null || !tg || s.phase !== 'play' || tg.key !== s.seed) return;
  const f = s.c[ui.me].f;
  // 読み込み直したときに覚えていた手がホストに届かず、局面の数が覚えより前へ戻ったら、局面から数え直す（2026-12-15 の Codex の点検。
  //   前は f < base のまま、そのレースの間は押しても送らず、自分の画面の先回りも止まった）。届かなかった押した・離したは捨て、次の描き替えの noteHold が今の指に合わせて足す
  if (f < tg.base) { tg.base = f; tg.ks = []; tg.sentTotal = f; tg.sentAt = -1e9; return; }
  const total = tg.base + tg.ks.length;
  if (f >= total || f < tg.base) return;
  const fresh = total > tg.sentTotal;
  if (now - tg.sentAt < (fresh ? sendMsOf(s) : RESEND_MS)) return;
  tg.sentAt = now;
  tg.sentTotal = total;
  ui.cur.o.onMove({ t: 'th', n: f, a: tg.ks.slice(f - tg.base, f - tg.base + MAX_A) });
}

// 描き替えごとに車の絵の位置を覚える（ゴールのスローの流し直し用。目盛りが進んだときだけ、直近 REP_TICKS + 30 目盛りぶん）
function noteTrail(now) {
  if (ui.cur.s.phase !== 'play' || !ui.sim) return;
  const st = ui.sim.st;
  const tr = ui.trail;
  if (tr.length && tr[tr.length - 1].t >= st.t) return;
  tr.push({ t: st.t, poses: st.c.map((_, p) => { const q = carPose(st, p, now); return { x: q.x, y: q.y, a: q.a, alpha: q.alpha }; }) });
  while (tr.length && tr[0].t < st.t - REP_TICKS - 30) tr.shift();
}

function frame(now) {
  noteHold();
  syncSim();
  for (const p of Object.keys(ui.off)) ui.off[p] *= 0.82; // 寄せる
  noteTrail(now);
  draw(now);
  sendHold(now);
}

function loop() {
  const me = ui;
  const step = (now) => {
    if (ui !== me || !me.canvas.isConnected) return;
    frame(now);
    if (ui.cur.s.phase !== 'end' || (ui.rep && !ui.rep.done)) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let keysBound = false;
function bindKeys() {
  if (keysBound || typeof document === 'undefined') return;
  keysBound = true;
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || !ui?.canvas.isConnected || ui.me === null || ui.cur.s.phase === 'end' || !keyForGame(e, ui.canvas)) return;
    e.preventDefault();
    ui.space = true;
  });
  document.addEventListener('keyup', (e) => { if (e.code === 'Space' && ui) ui.space = false; });
  const up = (e) => { if (!ui) return; ui.hold.delete(e.pointerId); if (ui.canvas.isConnected) noteHold(); };
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
  window.addEventListener('blur', () => { if (ui) { ui.hold.clear(); ui.space = false; } });
}

function noteText(s, me) {
  if (me === null) return '観戦中';
  if (s.phase === 'ready' || (s.phase === 'play' && s.t < 300)) return '押している間だけ走ります（PC はスペースキーも）。カーブで速すぎると飛び出します';
  return '';
}

const game = {
  id: 'slotcar',
  name: 'スロットカー',
  icon: '🏁',
  desc: '8の字のコースを全員同時に。押す間だけ加速、カーブで速すぎると飛び出す',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 4,
  settings: [
    { key: 'laps', label: '周回', desc: '先にこの数だけ回った人の勝ち', def: LAPS, choices: LAP_CHOICES },
  ],

  init(n, seed, { rules = {} } = {}) {
    return { n, seed, laps: lapsOf(rules), phase: 'ready', t: 0, k: 0, c: Array.from({ length: n }, car), pend: [], lane: lanesFor(n) };
  },

  turn() { return null; },
  canAct(s, p) { return (s.phase === 'ready' || s.phase === 'play') && !!s.c[p]; },
  result(s) {
    if (s.phase !== 'end') return null;
    const ranking = rankOf(s);
    return { winners: [ranking[0]], ranking, laps: s.laps, done: s.c[ranking[0]].d >= s.laps * LAP };
  },
  sound(a, b) {
    if (a.phase === 'ready' && b.phase === 'play') return 'turn';
    return null; // 飛び出した・ぶつかった・周回は画面の計算で鳴らす（onEvent）
  },
  resultText(res, me, pn) {
    const w = res.winners[0];
    const how = res.done ? `先に${res.laps}周！` : '時間切れ（いちばん先にいた）';
    return w === me ? `あなたの勝ち！🎉 ${how}` : `${pn(w)}の勝ち！ ${how}`;
  },
  phaseText(s) {
    if (s.phase === 'ready') return `${s.laps}周レース　まもなくスタート…`;
    if (s.phase === 'play') return `${s.laps}周レース`;
    return `${s.laps}周レース　おわり`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'r', ms: READY_MS, move: { t: 'go' } };
    if (s.phase !== 'play') return null;
    const to = advTarget(s);
    return { key: 'a' + s.k, ms: Math.max(0, (to + lagOf(s) - nowTick(s)) * TICK), move: { t: 'adv', to } };
  },

  apply(s0, m) {
    if (!m || typeof m !== 'object') return null;
    if (m.p === -1) {
      if (m.t === 'go') {
        if (s0.phase !== 'ready') return null;
        const s = clone(s0);
        s.phase = 'play';
        s.t = 0;
        s.k += 1;
        return s;
      }
      if (m.t === 'adv') {
        if (s0.phase !== 'play' || !Number.isInteger(m.to) || m.to <= s0.t || m.to > s0.t + HORIZON) return null;
        const s = run(clone(s0), m.to);
        s.k += 1;
        return s;
      }
      return null;
    }
    const p = m.p;
    if (!Number.isInteger(p) || p < 0 || p >= s0.n) return null;
    if (m.t === 'auto') {
      if ((s0.phase !== 'ready' && s0.phase !== 'play') || s0.c[p].auto) return null;
      const s = clone(s0);
      s.c[p].auto = true;
      s.k += 1;
      return s;
    }
    if (m.t !== 'th' || s0.phase !== 'play') return null;
    const s = clone(s0);
    if (!addToggles(s, p, m.n, m.a)) return null;
    s.k += 1;
    return s;
  },

  cpuDelay() { return 300; },
  cpu(s, p) {
    if ((s.phase !== 'ready' && s.phase !== 'play') || s.c[p]?.auto) return null;
    return { t: 'auto' };
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const key = `${s.seed}:${s.n}:${me}:${o.me}`;
    nowTick(s); // レースの始まりを見た時刻から時計を数える（描き替えが止まっていても）
    bindKeys();
    if (ui?.key === key && root.contains(ui.canvas)) {
      const prev = ui.cur.s;
      ui.cur = { s, o };
      if (prev.phase !== s.phase) ui.stateAt = performance.now();
      if (!ui.tg && me !== null && s.phase === 'play') ui.tg = { key: s.seed, base: s.c[me].f, ks: [], sentAt: -1e9, sentTotal: s.c[me].f };
      ui.note.textContent = noteText(s, me);
      // ゴールのスロー: 走っているのを見ていて、だれかが走り切って決着したとき
      if (prev.phase === 'play' && s.phase === 'end' && doneOf(s) && !ui.rep && ui.trail.length > 5 && !quiet()) {
        const t1 = Math.min(s.t, ui.trail[ui.trail.length - 1].t);
        ui.rep = { at: performance.now(), t0: Math.max(ui.trail[0].t, t1 - REP_TICKS), t1, done: false };
        if (o.fresh) ui.wrap.dataset.endHold = String(REP_LEAD + REP_MS + REP_TAIL);
        // 描き替え（loop）は走っている間から続いていて、ui.rep があるうちは止まらない
      }
      if (s.phase === 'end') frame(performance.now());
      return;
    }
    root.innerHTML = '';
    root.className = 'board ac slc';
    const wrap = document.createElement('div');
    wrap.className = 'ac-field';
    const canvas = document.createElement('canvas');
    canvas.className = 'ac-canvas';
    const note = document.createElement('p');
    note.className = 'ac-note';
    note.textContent = noteText(s, me);
    wrap.append(canvas);
    root.append(wrap, note); // 名前の札の行は置かない（順位は盤の左の板。UI・UX の31回目）
    const prev = ui?.key === key ? ui : null;
    ui = {
      key, canvas, ctx: canvas.getContext('2d'), wrap, note, me, cur: { s, o }, sim: null, off: {}, fx: [], banner: null, bg: null,
      hold: new Set(), space: false, stateAt: performance.now(), scale: 300, rowY: [], trail: [], rep: null,
      tg: prev?.tg ?? (me !== null && s.phase !== 'ready' ? { key: s.seed, base: s.c[me].f, ks: [], sentAt: -1e9, sentTotal: s.c[me].f } : null),
    };
    if (!ui.tg && me !== null) ui.tg = { key: s.seed, base: 0, ks: [], sentAt: -1e9, sentTotal: 0 };
    const fit = () => { if (canvas.isConnected) { ui.scale = fitCanvas(canvas, ui.ctx, VH / VW, { maxW: 460, below: 40 }); } };
    fit();
    const onResize = () => { if (!canvas.isConnected) { window.removeEventListener('resize', onResize); return; } fit(); if (ui.cur.s.phase === 'end') frame(performance.now()); };
    window.addEventListener('resize', onResize);
    const own = ui;
    // 盤のどこを押しても走る（下の字の所も）
    root.addEventListener('pointerdown', (e) => {
      if (ui !== own || own.me === null || !own.canvas.isConnected) return; // 別のゲームへ替わったあとは止めない（盤の入れ物は使い回すので、ウミガメの質問の欄が押せなかった）
      if (e.target.closest?.('button, a, select, input')) return;
      e.preventDefault();
      own.hold.add(e.pointerId);
      noteHold(); // 描き替えの間に押して離しても消えないよう、押したその場で1回足す（2026-12-15 の Codex の点検）
    });
    root.addEventListener('contextmenu', (e) => { if (ui === own && own.canvas.isConnected) e.preventDefault(); });
    if (s.phase === 'end') frame(performance.now());
    else loop();
  },
};
export default game;
