// 砂山崩し。砂の山のてっぺんに棒を立て、交代で山をなぞって砂を削り取る。棒を倒した人の負け。2〜8人・足りない分は CPU（弱め）。
// 2026-12-10 本人の決定（本人が自分の案として足した。言葉は「砂山崩し。砂の山に棒を立て、砂を少しずつ削り取る。棒を倒した人の負け。」。分かれ目はどちらも Claude の推奨を本人が承認）:
//   - 削り方: 指（PC はマウス）で山をなぞった所が削れる。1回に削る量には下限（少しは必ず取る）と上限がある。
//   - 棒: 砂が減るにつれて少しずつ傾き、倒れそうかが見て分かる。
//   - 棒を倒した人の負け（本人の言葉どおり）。
// Claude の判断:
//   - 倒した人のほかは全員勝ち。1回で決着（ペンギンの氷割り・シーソーにのせると同じ形）。
//   - 山は 41×41 のマスの高さ（整数）で持つ。始めは円すいの頭を丸めた形に、種から決めた小さなこぶを4つ足し、崩れが収まった形から始める（毎回少し違う山）。
//   - なぞった所の砂を、指の位置のまわり（半径2マス）から取る。取ったあと、となりとの高さの差が DMAX（ななめは DDIAG）を超えた所は、収まるまで低い方へ崩れる（崩れの計算は digger の relax）。
//   - 棒はまん中のマスに、てっぺんから 1000 埋まっている（埋まった所の高さが HB）。まわり半径4マスの「HB より上の砂」を近いほど重く数え（S）、その偏り（V）から傾きを決める。
//     倒れるのは、偏りの中心が棒から AFALL マス（1.1マス）より遠くなったときか、S が始めの LMIN（35%）以下になったとき。どちらも整数で比べる（fallen）。
//   - 1回に取る量は TAKE_MIN〜TAKE_MAX。指を離した時に下限に届いていれば番が終わる（届いていなければ、もう一度なぞって足せる）。上限に届いたら、それ以上は取れない。
//   - なぞっている間の様子は、ほかの人の画面にも見せる（0.2秒おきに送りっぱなし。見た目だけ）。手が届いたら、ほかの人の画面ではなぞった道を素早く流し直す。
//   - 先になぞるのは席0の人から順番。
//   - CPU はいくつかの「外から内へまっすぐなぞる」道を試し、倒れない中から選ぶ。2割は危ない道も選び、1割ほどはでたらめ（倒すこともある）。
// 「量を決める」（2026-12-10 の58回目の案。本人が選んだ。詳細設定 amt、最初は なし）: すくい終えた人が、次の人のすくう量を 少し・ふつう・たくさん から決める。
//   Claude の判断: 量ごとの下限・上限は AMOUNTS（ふつうは なし のときと同じ）。最初の人はふつう。倒さずにすくったら、同じ人が量を選ぶ場面（phase 'pick'）になり、
//   手 { t: 'amt', a: 0|1|2 } で次の人の番へ回る。量を選ぶ手では手の数 k を進めない（同じ手が2回届いた2回目は、もう 'pick' でないので弾かれる）。
//   ありのときだけ局面に amt: true と lim（いますくう人の量の番号）を持つ（なしでは今までと同じ局面と CPU の乱数の使い方）。
//   すくった手の記録（last）には、そのときの上限 mx を残す（ほかの人の画面で流し直すとき同じ上限で削るため）。量を選ぶと last に a（選んだ量）を足す。
//   CPU は、自分がすくったあとの棒の傾きが大きいほど「たくさん」を選ぶ（3割はでたらめ）。量が多いときは道を何本かつないで下限まですくう。
// 「削った分が点」（2026-12-14 の59回目の案。本人がおすすめの6つを選んだうちの1つ。詳細設定 score、最初は なし）: すくった砂の量が点になり、棒を倒した人は0点。
//   Claude の判断: 点は1回にすくった量の 1000 分の1（切り捨て。ptsOf。ふつうの量で1回 16〜40点）。倒した人はそれまでの点も0にする。
//   決着は今までどおり棒が倒れたとき（1回で決着）。倒した人のほかで点のいちばん多い人の勝ち（同じなら同じ順位）。倒した人はいちばん下（結果の place）。
//   ありのときだけ局面に pts（席ごとの点）を持つ（なしでは今までと同じ局面）。CPU の選び方は変えない（弱めのまま）。
// 手: { p, t: 'dig', k: 局面の手の数, d: なぞった点の列 } と、量を決める ありのときの { p, t: 'amt', a: 量の番号 }
//   d は「/」で始まる1本ごとの点の列。点は横・奥の位置（マスの 1/10 を1とした整数 0〜400）を36進の2文字ずつ（encodePts・decodePts）。
//   k が局面の手の数と同じときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。

import { mulberry32 } from './util.js';
import { fitCanvas, clamp } from './action.js';
import { play } from '../sound.js';
import { scoreChips, winnersText } from './party.js';

export const N = 41; // 1辺のマスの数
export const C = 20; // 棒のあるまん中のマス（横・奥とも）
const CI = C * N + C;
export const U = 10; // 1マス = 10（なぞった点の単位）
export const MAXP = (N - 1) * U; // 点の位置の上限（400）
const R0 = 15; // 山の半径（マス）
const SLOPE = 200; // 山の坂（1マスあたりの高さ）
const RTOP = 5; // てっぺんを丸める半径
export const DMAX = 240; // となりとの高さの差の上限（これを超えると崩れる）
export const DDIAG = 339; // ななめのとなりとの差の上限（DMAX × √2）
export const BURY = 1000; // 棒が埋まっている深さ
const RS = 4; // 棒を支える砂を数える半径（マス）
export const AFALL_NUM = 121, AFALL_DEN = 100; // 偏りの中心が 1.1マス（の2乗 = 1.21）より遠くなったら倒れる
export const LMIN_PCT = 35; // 支える砂が始めの 35% 以下になったら倒れる
export const TAKE_MIN = 16000; // 1回に必ず取る量
export const TAKE_MAX = 40000; // 1回に取れる量の上限
const RB = 20; // 指で取るまわりの半径（点の単位。2マス）
const RB2 = RB * RB;
const BITE = 110; // 指のまん中で1回に取る深さ
const STEP = 5; // なぞった点の間を、この間隔（点の単位）で埋める
export const MAX_PTS = 800; // 1回の手の点の数の上限
// 「量を決める」の量（ふつうは なし のときと同じ）
export const AMOUNTS = [
  { name: '少し', min: 8000, max: 16000 },
  { name: 'ふつう', min: TAKE_MIN, max: TAKE_MAX },
  { name: 'たくさん', min: 32000, max: 56000 },
];
export const limOf = (s) => (s.amt ? AMOUNTS[s.lim] : AMOUNTS[1]);
const limOfMax = (mx) => AMOUNTS.find((a) => a.max === mx) ?? AMOUNTS[1];
export const ptsOf = (taken) => Math.floor(taken / 1000); // 削った分が点（score）の1回の点

/* ---------- 山と崩れ ---------- */

const NB = [[-1, 0, DMAX], [1, 0, DMAX], [0, -1, DMAX], [0, 1, DMAX], [-1, -1, DDIAG], [1, -1, DDIAG], [-1, 1, DDIAG], [1, 1, DDIAG]];

// 崩れ: seeds のマスから始めて、となりとの差が上限を超えた所を、収まるまで低い方へ流す（順番は決まった形なので、どの端末でも同じになる）
// rec を渡すと、砂が流れ出たマスと量を [マス, 量, …] で書き留める（画面の砂つぶの演出だけが使う。崩れ方は変えない）
function relax(h, seeds, rec = null) {
  const inQ = new Uint8Array(N * N);
  const q = [];
  const push = (i) => { if (!inQ[i]) { inQ[i] = 1; q.push(i); } };
  for (const i of seeds) push(i);
  let moved = 0;
  for (let qi = 0; qi < q.length && qi < 400000; qi++) {
    const i = q[qi];
    inQ[i] = 0;
    const x = i % N, y = (i - x) / N;
    let changed = false;
    for (const [dx, dy, lim] of NB) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx;
      const diff = h[i] - h[j];
      if (diff > lim) {
        const t = (diff - lim + 1) >> 1;
        h[i] -= t; h[j] += t; moved += t;
        if (rec) rec.push(i, t);
        changed = true;
        push(j);
      }
    }
    if (changed) {
      for (const [dx, dy] of NB) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < N && ny < N) push(ny * N + nx);
      }
      push(i);
    }
    if (q.length > 4096 && qi > 2048) { q.splice(0, qi + 1); qi = -1; } // 読み終えた所を捨てる（長い崩れで配列が伸び続けないように）
  }
  return moved;
}

// 始めの山（種から決まる）
export function makeHill(seed) {
  const rnd = mulberry32((seed ^ 0x5a17) >>> 0);
  const h = new Array(N * N).fill(0);
  const top = SLOPE * R0 - (SLOPE * RTOP) / 2; // 2500
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d2 = (x - C) ** 2 + (y - C) ** 2;
    let v;
    if (d2 < RTOP * RTOP) v = top - Math.floor((SLOPE * d2) / (2 * RTOP));
    else v = Math.floor(SLOPE * (R0 - Math.sqrt(d2)));
    h[y * N + x] = Math.max(0, v);
  }
  // こぶ（山の坂の上に4つ。高さ ±80〜180、半径3マス）
  for (let b = 0; b < 4; b++) {
    let bx, by, d2;
    do { bx = C - 13 + Math.floor(rnd() * 27); by = C - 13 + Math.floor(rnd() * 27); d2 = (bx - C) ** 2 + (by - C) ** 2; } while (d2 < 36 || d2 > 169);
    const amp = (80 + Math.floor(rnd() * 101)) * (rnd() < 0.5 ? -1 : 1);
    for (let y = by - 3; y <= by + 3; y++) for (let x = bx - 3; x <= bx + 3; x++) {
      const e2 = (x - bx) ** 2 + (y - by) ** 2;
      if (e2 >= 9) continue;
      const i = y * N + x;
      if (h[i] > 0) h[i] = Math.max(0, h[i] + Math.floor((amp * (9 - e2)) / 9));
    }
  }
  relax(h, [...Array(N * N).keys()]);
  return h;
}

// 棒を支える砂: S（近いほど重く数えた HB より上の砂）と、その偏り V
export function support(h, hb) {
  let S = 0, vx = 0, vy = 0;
  for (let dy = -RS; dy <= RS; dy++) for (let dx = -RS; dx <= RS; dx++) {
    const d2 = dx * dx + dy * dy;
    if (d2 > RS * RS) continue;
    const s = h[(C + dy) * N + C + dx] - hb;
    if (s <= 0) continue;
    const w = RS * RS + 1 - d2;
    S += w * s; vx += w * s * dx; vy += w * s * dy;
  }
  return { S, vx, vy };
}
// 倒れたか（整数で比べる）
export function fallen(sup, s0) {
  if (sup.S <= 0 || sup.S * 100 <= LMIN_PCT * s0) return true;
  return (sup.vx * sup.vx + sup.vy * sup.vy) * AFALL_DEN >= AFALL_NUM * sup.S * sup.S;
}
// 倒れそうな度合い（0〜1。1 で倒れる。画面の傾きと CPU が使う。局面には使わない）
export function danger(sup, s0) {
  if (sup.S <= 0) return 1;
  const a = Math.sqrt(sup.vx * sup.vx + sup.vy * sup.vy) / sup.S / Math.sqrt(AFALL_NUM / AFALL_DEN);
  const l = (1 - sup.S / s0) / (1 - LMIN_PCT / 100);
  return clamp(Math.max(a, l), 0, 1);
}

// なぞって削る（apply・自分の手の下書き・ほかの人の様子・流し直し・CPU が同じものを使う）。
// point(x, y, start) で点を1つずつ足す（start: 新しい1本の始まり）。
// onSlide(px, py, rec, h) を渡すと、1回取るたびに崩れたマス（relax の rec）を知らせる（画面の演出だけ。apply は渡さない）
export function digger(h0, hb, s0, mx = TAKE_MAX, onSlide = null) {
  const h = h0.slice();
  let taken = 0, fell = false, lx = null, ly = null, slid = 0;
  const stamp = (px, py) => {
    if (taken >= mx) return;
    const seeds = [];
    const x0 = Math.max(0, Math.ceil((px - RB) / U)), x1 = Math.min(N - 1, Math.floor((px + RB) / U));
    const y0 = Math.max(0, Math.ceil((py - RB) / U)), y1 = Math.min(N - 1, Math.floor((py + RB) / U));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d2 = (x * U - px) ** 2 + (y * U - py) ** 2;
      if (d2 > RB2) continue;
      const i = y * N + x;
      const amt = Math.min(Math.floor((BITE * (RB2 - d2)) / RB2), h[i], mx - taken);
      if (amt <= 0) continue;
      h[i] -= amt; taken += amt;
      seeds.push(i);
    }
    if (!seeds.length) return;
    const rec = onSlide ? [] : null;
    slid += relax(h, seeds, rec);
    if (rec && rec.length) onSlide(px, py, rec, h);
    if (fallen(support(h, hb), s0)) fell = true;
  };
  return {
    h,
    get taken() { return taken; },
    get fell() { return fell; },
    get slid() { return slid; },
    point(x, y, start) {
      if (fell) return;
      if (start || lx === null) stamp(x, y);
      else {
        const dx = x - lx, dy = y - ly;
        const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / STEP);
        for (let k = 1; k <= n && !fell; k++) stamp(lx + Math.floor((dx * k) / n), ly + Math.floor((dy * k) / n));
      }
      lx = x; ly = y;
    },
  };
}

// 点の列 ⇔ 文字（[[x, y, 1本の始まりか], …]）
const enc2 = (v) => v.toString(36).padStart(2, '0');
export function encodePts(pts) {
  let s = '';
  for (const [x, y, st] of pts) s += (st ? '/' : '') + enc2(x) + enc2(y);
  return s;
}
export function decodePts(d) {
  if (typeof d !== 'string' || d.length > MAX_PTS * 5 || !/^(\/([0-9a-z]{4})+)+$/.test(d)) return null;
  const out = [];
  for (const part of d.split('/').slice(1)) {
    for (let i = 0; i < part.length; i += 4) {
      const x = parseInt(part.slice(i, i + 2), 36), y = parseInt(part.slice(i + 2, i + 4), 36);
      if (!(x >= 0 && x <= MAXP && y >= 0 && y <= MAXP)) return null;
      out.push([x, y, i === 0]);
    }
  }
  return out.length && out.length <= MAX_PTS ? out : null;
}
// 点の列を最初から削る
export function digAll(s, pts, upto = pts.length) {
  const g = digger(s.h, s.hb, s.s0, limOf(s).max);
  for (let i = 0; i < upto && !g.fell; i++) g.point(pts[i][0], pts[i][1], pts[i][2]);
  return g;
}

/* ---------- CPU ---------- */

const atPt = (an, r, first) => [clamp(Math.round((C + Math.cos(an) * r) * U), 0, MAXP), clamp(Math.round((C + Math.sin(an) * r) * U), 0, MAXP), first];
// 外から内へまっすぐなぞる道（角度 an・内の端の半径 r1 マス）
function cpuPath(an, r1) {
  const pts = [];
  for (let r = R0 + 2; r >= r1; r -= 0.6) pts.push(atPt(an, r, pts.length === 0));
  return pts;
}
// 山のすそを弧になぞる道（半径 r マス・角度 an から da だけ）
function cpuArc(an, r, da) {
  const pts = [];
  const n = Math.max(2, Math.ceil((Math.abs(da) * r) / 0.6));
  for (let i = 0; i <= n; i++) pts.push(atPt(an + (da * i) / n, r, i === 0));
  return pts;
}
const cpuStroke = (rnd) => (rnd() < 0.5 ? cpuPath(rnd() * Math.PI * 2, 4 + rnd() * 10) : cpuArc(rnd() * Math.PI * 2, 7 + rnd() * 8, (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 1.6)));
export function cpuMove(s, rnd = Math.random) {
  const cands = [];
  const L = limOf(s);
  const strokes = s.amt ? 6 : 1; // 量を決める ありのときだけ、下限に届くまで道をつなぐ（なしの乱数の使い方は前のまま）
  for (let tries = 0; tries < 18; tries++) {
    const pts = [];
    const g = digger(s.h, s.hb, s.s0, L.max);
    for (let k = 0; k < strokes && !g.fell && g.taken < L.min; k++) {
      const add = cpuStroke(rnd);
      for (const p of add) { pts.push(p); g.point(p[0], p[1], p[2]); }
    }
    if (!g.fell && g.taken < L.min) continue;
    cands.push({ pts, fell: g.fell, risk: g.fell ? 2 : danger(support(g.h, s.hb), s.s0) });
  }
  if (!cands.length) {
    // どの道でも下限に届かない（山がとても小さい）: 4方からまん中までなぞる（まん中を削れば棒は倒れるので、必ず受け付けられる手になる）
    const a = rnd() * Math.PI * 2;
    return { t: 'dig', k: s.k, d: encodePts([0, 1, 2, 3].flatMap((q) => cpuPath(a + (q * Math.PI) / 2, 0))) };
  }
  const safe = cands.filter((c) => c.risk < 0.6);
  const ok = cands.filter((c) => !c.fell);
  const roll = rnd();
  const pool = roll < 0.1 ? cands : roll < 0.3 && ok.length ? ok : safe.length ? safe : ok.length ? ok : cands;
  let pick = pool[Math.floor(rnd() * pool.length)];
  if (pool === ok && !safe.length) pick = ok.reduce((a, b) => (b.risk < a.risk ? b : a));
  return { t: 'dig', k: s.k, d: encodePts(pick.pts) };
}
// 次の人のすくう量を選ぶ（棒が傾いているほど「たくさん」。3割はでたらめ）
export function cpuAmount(s, rnd = Math.random) {
  if (rnd() < 0.3) return Math.floor(rnd() * 3);
  const d = danger(support(s.h, s.hb), s.s0);
  return d > 0.35 || rnd() < 0.4 ? 2 : 1;
}

/* ---------- 画面 ---------- */

const BW = 360, BH = 340; // 砂を描く絵の大きさ（あとで画面の大きさに引きのばす）
const ASPECT = BH / BW;
const SXp = BW / 44; // 1マスの横の長さ（絵の点）
const SYp = SXp * 0.6; // 1マスの奥行きの長さ
const KH = 0.042; // 高さ1あたりの点
const TOP = 104; // 奥の端（y = -2）の絵の上からの位置
const gyOf = (y) => TOP + (y + 2) * SYp;
const STICK_Z = 2100; // 棒の見える長さ（高さの単位）
const TILT_MAX = 0.5; // 倒れる直前の傾き（ラジアン）
const FALL_MS = 700;
const meOf = (o) => (o.me >= 0 && !o.watching ? o.me : null);
const now = () => performance.now();
const quiet = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const replayMs = (n) => clamp(n * 9, 500, 1800);

let ui = null;
// 確認の台本（tools/probes/sunayama-two.mjs）が画面の様子を読む口。ゲームの動きには使わない
export function peekUi() {
  if (!ui) return null;
  const s = ui.cur.s, g = shownDig();
  const hs = (h) => h.reduce((a, b, i) => (a * 31 + b * (i + 1)) % 1000000007, 7);
  return {
    me: ui.me, k: s.k, turn: s.turn, phase: s.phase, stateHash: hs(s.h), shownHash: hs(g ? g.h : s.h),
    ghostN: ui.ghost?.n ?? 0, ghosts: ui.ghosts ?? 0, rep: !!ui.rep, fall: !!ui.fall, gauge: !ui.gauge.classList.contains('off'), log: ui.log.textContent,
    parts: ui.parts.length, hist: ui.hist.length, tiltK: ui.tilt?.k ?? -1, slideMax: ui.slideMax ?? -1, quiet: quiet(),
  };
}
const hill0 = new Map(); // 種 → 始めの山（濡れた色を出すため）
const hillOf = (seed) => { if (!hill0.has(seed)) { hill0.clear(); hill0.set(seed, makeHill(seed)); } return hill0.get(seed); };

function hAt(h, x, y) {
  if (x < 0 || y < 0 || x > N - 1 || y > N - 1) return 0;
  const i = Math.min(N - 2, Math.floor(x)), j = Math.min(N - 2, Math.floor(y));
  const fx = x - i, fy = y - j;
  const a = h[j * N + i], b = h[j * N + i + 1], c = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// 砂の絵を描く（高さが変わったときだけ）。奥行きの順に手前から描き、見えている所の奥の位置を pick に覚える（なぞった所を山の上の位置にするため）
function paintSand(h, base) {
  const img = ui.img, px = img.data, pick = ui.pick;
  const L = [-0.45, 0.3, 0.84]; // 光は左の上から（少し手前から）
  const ll = Math.hypot(...L);
  pick.fill(-99);
  for (let sx = 0; sx < BW; sx++) {
    const x = sx / SXp - 2;
    let ymin = BH;
    for (let y = 42; y > -2 - TOP / SYp; y -= 0.2) {
      const z = hAt(h, x, y);
      const sy = gyOf(y) - z * KH;
      if (sy >= ymin) continue;
      const top = Math.max(0, Math.floor(sy));
      // 色: 坂の向きで明るさ、元より深く削れた所は湿って濃い
      const gx = (hAt(h, x + 0.5, y) - hAt(h, x - 0.5, y)) * KH / SXp * 1.5;
      const gy = (hAt(h, x, y + 0.5) - hAt(h, x, y - 0.5)) * KH / SXp * 1.5;
      const nl = Math.hypot(gx, gy, 1);
      const li = clamp(0.4 + 0.7 * ((-gx * L[0] - gy * L[1] + L[2]) / nl / ll), 0.5, 1.15);
      const wet = clamp((hAt(base, x, y) - z - 60) / 450, 0, 1); // 元より深く削れた所は湿って濃い
      const far = clamp((-y) / 18, 0, 1);
      for (let yy = top; yy < Math.ceil(ymin) && yy < BH; yy++) {
        const g = (((sx * 73856093) ^ (yy * 19349663)) >>> 0) % 13 - 6; // 砂つぶ
        const o = (yy * BW + sx) * 4;
        const r = (243 - 62 * wet) * li + g, gg = (219 - 70 * wet) * li + g, b = (168 - 66 * wet) * li + g;
        px[o] = r + (248 - r) * far * 0.25; px[o + 1] = gg + (232 - gg) * far * 0.25; px[o + 2] = b + (200 - b) * far * 0.25; px[o + 3] = 255;
        pick[yy * BW + sx] = y;
      }
      ymin = sy;
      if (ymin <= 0) break;
    }
  }
  ui.bctx.putImageData(img, 0, 0);
}

// 画面の点 → 山の上の位置（点の単位の整数）
function toWorld(e) {
  const r = ui.canvas.getBoundingClientRect();
  const bx = clamp(Math.floor(((e.clientX - r.left) / r.width) * BW), 0, BW - 1);
  const by = clamp(Math.floor(((e.clientY - r.top) / r.height) * BH), 0, BH - 1);
  let y = ui.pick[by * BW + bx];
  if (y === -99) y = (by - TOP) / SYp - 2;
  const x = bx / SXp - 2;
  return [clamp(Math.round(x * U), 0, MAXP), clamp(Math.round(y * U), 0, MAXP)];
}
// 山の位置 → 画面の絵の点（z は高さ）
const proj = (x, y, z) => [(x + 2) * SXp, gyOf(y) - z * KH];

// いま見せる高さ・棒の様子
function shownDig() {
  if (ui.drag) return ui.drag.g;
  if (ui.rep) return ui.rep.g;
  if (ui.ghost) return ui.ghost.g;
  if (ui.held) return ui.held;
  return null;
}

function draw() {
  const { s } = ui.cur;
  const ctx = ui.ctx, k = ui.scale, f = k / BW;
  const g = shownDig();
  const h = g ? g.h : s.h;
  if (ui.painted !== h || ui.paintedLen !== ui.paintN) { paintSand(h, hillOf(s.seed)); ui.painted = h; ui.paintedLen = ui.paintN; }
  ctx.clearRect(0, 0, k, k * ASPECT);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(ui.buf, 0, 0, k, k * ASPECT);
  // 周りを少し暗く
  const vg = ctx.createRadialGradient(k / 2, k * ASPECT * 0.55, k * 0.3, k / 2, k * ASPECT * 0.55, k * 0.8);
  vg.addColorStop(0, 'rgba(60,40,10,0)'); vg.addColorStop(1, 'rgba(60,40,10,.28)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, k, k * ASPECT);

  // 棒
  const sup = support(h, s.hb);
  let dg = danger(sup, s.s0);
  let dir = Math.hypot(sup.vx, sup.vy) > 1e-6 ? [-sup.vx / Math.hypot(sup.vx, sup.vy), -sup.vy / Math.hypot(sup.vx, sup.vy)] : [0.3, 0.95];
  let th = TILT_MAX * dg ** 1.5;
  const thBase = th; // ぐらぐらを足す前（傾いた分の角度に使う）
  const fa = ui.fall;
  let bz = Math.max(hAt(h, C, C), s.hb + 120);
  if (fa) {
    dir = fa.dir;
    const u = quiet() ? 1 : clamp((now() - fa.at) / FALL_MS, 0, 1);
    th = fa.th0 + (fa.thEnd - fa.th0) * u * u;
    bz = fa.bz0 + (fa.bz1 - fa.bz0) * u * u;
    if (u >= 1 && !fa.thud) { fa.thud = true; play('wall'); }
  } else if (dg > 0.55 && !quiet()) th += Math.sin(now() / 90) * 0.025 * dg; // ぐらぐら
  const [b0x, b0y] = proj(C, C, bz);
  const lc = LC; // 横に倒れたときの長さ（マス）
  const [t0x, t0y] = tipOf(dir, th, bz);
  ctx.save();
  ctx.scale(f, f);
  ctx.lineCap = 'round';
  // ふりかえり（倒れたあと）: 盤を少し暗くして、全員のなぞった道を順に引き直す
  const rv = fa && s.phase === 'end' ? reviewAt(fa) : null;
  if (rv !== null && now() > rv) {
    ctx.fillStyle = `rgba(40,25,10,${(0.28 * clamp((now() - rv) / 300, 0, 1)).toFixed(3)})`;
    ctx.fillRect(0, 0, BW, BH);
    drawReview(ctx, h, rv, false);
  }
  drawGrains(ctx, h);
  // 棒が傾いた分（次の人がなぞり始めるまで）
  const tm = ui.tilt;
  if (tm && tm.k === s.k && !fa && !ui.drag && !ui.rep && !ui.ghost && s.phase !== 'end') {
    const raw = deg(thBase) - deg(tm.th);
    if (Math.abs(raw) >= 1) drawTilt(ctx, tm, dir, thBase, bz, Math.round(raw), [b0x, b0y]); // 1°に満たない差は出さない（丸める前で比べる。2026-12-15 の Codex の点検）
  }
  // 影（光と反対の右奥へ、砂の上をなぞって落ちる）
  ctx.strokeStyle = `rgba(80,50,15,${(0.22 * Math.max(0, Math.cos(th))).toFixed(3)})`; ctx.lineWidth = 3.5; // 寝るほど影は棒の下に隠れる
  ctx.beginPath(); ctx.moveTo(b0x, b0y);
  for (let q = 1; q <= 6; q++) {
    const u = (q / 6) * lc;
    const wx = C + u * (Math.sin(th) * dir[0] + Math.cos(th) * 0.55), wy = C + u * (Math.sin(th) * dir[1] - Math.cos(th) * 0.35);
    ctx.lineTo(...proj(wx, wy, hAt(h, wx, wy)));
  }
  ctx.stroke();
  // 棒
  ctx.strokeStyle = '#7a4a1f'; ctx.lineWidth = 4.2;
  ctx.beginPath(); ctx.moveTo(b0x, b0y); ctx.lineTo(t0x, t0y); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,220,170,.45)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(b0x - 0.8, b0y); ctx.lineTo(t0x - 0.8, t0y); ctx.stroke();
  // 先の旗
  const ux = (t0x - b0x) / Math.hypot(t0x - b0x, t0y - b0y), uy = (t0y - b0y) / Math.hypot(t0x - b0x, t0y - b0y);
  const fx0 = t0x - ux * 2, fy0 = t0y - uy * 2;
  const nx = uy, ny = -ux; // 棒に直角（右向き）
  const sgn = nx >= 0 ? 1 : -1;
  ctx.fillStyle = '#d8342a';
  ctx.beginPath(); ctx.moveTo(fx0, fy0); ctx.lineTo(fx0 + sgn * nx * 22 - ux * 7, fy0 + sgn * ny * 22 - uy * 7); ctx.lineTo(fx0 - ux * 14, fy0 - uy * 14); ctx.closePath(); ctx.fill();
  // なぞっている指のまわり
  const hand = ui.drag?.hand ?? ui.rep?.hand ?? ui.ghost?.hand ?? null;
  if (hand) {
    const [wx, wy] = [hand[0] / U, hand[1] / U];
    const [hx, hy] = proj(wx, wy, hAt(h, wx, wy));
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(hx, hy, (RB / U) * SXp, (RB / U) * SYp, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fill();
  }
  if (rv !== null && now() > rv) drawReview(ctx, h, rv, true); // 名前の札は棒より上に
  // 倒れた
  if (fa && now() - fa.at > FALL_MS * 0.8) {
    const u = clamp((now() - fa.at - FALL_MS * 0.8) / 300, 0, 1);
    ctx.globalAlpha = Math.min(1, u * 2);
    ctx.font = `bold ${Math.round(30 + 6 * (1 - u))}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 6; ctx.strokeStyle = '#fffaf0'; ctx.strokeText('バタン！', BW / 2, 46);
    ctx.fillStyle = '#c0392b'; ctx.fillText('バタン！', BW / 2, 46);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  ui.dg = dg;
}

// 届いたほかの人の手を流し直す（ui.rep: { pts, i: 削った点の数, from: 流し始めの点, g: 削り, t0, dur, hand, doneAt }）
function stepReplay() {
  const r = ui.rep;
  const want = Math.min(r.pts.length, r.from + Math.floor(((now() - r.t0) / r.dur) * (r.pts.length - r.from)) + 1);
  const before = r.g.taken;
  while (r.i < want && !r.g.fell) { const p = r.pts[r.i++]; r.g.point(p[0], p[1], p[2]); r.hand = [p[0], p[1]]; }
  if (r.g.taken !== before) { ui.paintN++; scrapeSound(); updGauge(); }
  if (r.g.fell && !ui.fall) startFall(r.g);
  if (r.i >= r.pts.length || r.g.fell) {
    r.doneAt ??= now();
    if (now() - r.doneAt > (r.g.fell ? FALL_MS + 900 : 250)) {
      ui.held = r.g.fell ? r.g : null;
      ui.rep = null;
      updGauge();
    }
  }
}

function loop(token) {
  if (ui !== token || !ui.canvas.isConnected) return;
  if (ui.wrap.clientWidth !== ui.boxW) resize();
  if (ui.rep) stepReplay();
  draw();
  requestAnimationFrame(() => loop(token));
}

// 倒れる: 傾いていた向きへ、先が砂に着くまで倒す（thEnd）
function fallOf(h, s, at) {
  const sup = support(h, s.hb);
  const l = Math.hypot(sup.vx, sup.vy);
  const dir = l > 1e-6 ? [-sup.vx / l, -sup.vy / l] : [0.3, 0.95];
  const th0 = TILT_MAX * danger(sup, s.s0) ** 1.5;
  // 根もとは砂の上まで沈み（bz1）、先が砂に着くまで倒れる（溝の上では水平より下へ向く。2.0 ラジアンまで）
  const bz0 = Math.max(hAt(h, C, C), s.hb + 120), bz1 = Math.max(0, hAt(h, C, C)), lc = (STICK_Z * KH) / SXp;
  let thEnd = 2.0;
  for (let th = th0; th < 2.0; th += 0.02) {
    const wx = C + dir[0] * lc * Math.sin(th), wy = C + dir[1] * lc * Math.sin(th);
    if (bz1 + STICK_Z * Math.cos(th) <= hAt(h, wx, wy) + 40) { thEnd = th; break; }
  }
  return { at, dir, th0, thEnd, bz0, bz1, thud: at < 0 };
}
function startFall(g) { ui.fall = fallOf(g.h, ui.cur.s, now()); }

/* ---------- 演出（2026-12-10 の UI・UX の31回目。本人の答え「おすすめ7つを作る」のうち砂山崩しの4つ。分かれ目は Claude の判断） ----------
   1. 棒が傾いた分（ui.tilt）: 手が届くたび、すくう前の棒を点線で残し、今の棒まで弧の矢印と角度（1°未満は出さない）。次の人がなぞり始めるまで（自分のなぞり・ほかの人の様子・流し直しの間は消す）。
      角度は画面の棒の傾き（TILT_MAX × danger^1.5）の差で、倒れる決まりには関わらない。
   2. 崩れた砂つぶ（ui.parts・ui.dust）: 1回取るたび、指の輪より外のマスから流れ出た砂が SLIDE_MIN を超えたら、そのマスから砂つぶが山の外へ坂を転がり、ふもとで砂けむり。
      崩れた所は digger の onSlide で知る。自分のなぞり・ほかの人の様子（前の様子より先の所だけ）・届いた手の流し直し（様子でもう見せた所より先だけ）で出す。
   3. ふりかえり（ui.hist）: 倒れたあと（倒れる動きの REVIEW_GAP 後）、盤を少し暗くし、手の届いた順に全員のなぞった道をその人の色で引き直し、倒した一手を太くする。
      覚えるのはこの画面で受け取った手だけ（開き直した画面では、開き直したあとの分と最後の一手）。判子はふりかえりのあと（render の data-end-hold）。
   4. 量を決める ありでは、なぞる前からすくう量の目盛りと量の名前を出す（updGauge）。 */
const SEAT_COL = ['#e0553a', '#2f6fb3', '#2e9a52', '#d9a20c', '#8e5bd0', '#d0609a', '#1a9a9a', '#8a6236'];
const LC = (STICK_Z * KH) / SXp;
const SLIDE_MIN = 400;
const REVIEW_GAP = 500;
const deg = (r) => (r * 180) / Math.PI;
const tipOf = (dir, th, bz, frac = 1) => proj(C + dir[0] * LC * frac * Math.sin(th), C + dir[1] * LC * frac * Math.sin(th), bz + STICK_Z * frac * Math.cos(th));
function tiltOf(h, s) {
  const sup = support(h, s.hb);
  const l = Math.hypot(sup.vx, sup.vy);
  return { dir: l > 1e-6 ? [-sup.vx / l, -sup.vy / l] : [0.3, 0.95], th: TILT_MAX * danger(sup, s.s0) ** 1.5 };
}
function drawTilt(ctx, tm, dir, th, bz, d, [bx, by]) {
  tm.at ??= now();
  const al = quiet() ? 1 : clamp((now() - tm.at) / 300, 0, 1);
  ctx.save();
  ctx.globalAlpha = al;
  // すくう前の棒
  const [gx, gy] = tipOf(tm.dir, tm.th, bz);
  ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(90,55,20,.55)'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(gx, gy); ctx.stroke();
  ctx.setLineDash([]);
  // 弧の矢印（すくう前 → 今）
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    let vx = tm.dir[0] + (dir[0] - tm.dir[0]) * u, vy = tm.dir[1] + (dir[1] - tm.dir[1]) * u;
    const l = Math.hypot(vx, vy) || 1;
    vx /= l; vy /= l;
    pts.push(tipOf([vx, vy], tm.th + (th - tm.th) * u, bz, 0.78));
  }
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 1.8;
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
  const [ex, ey] = pts[12], [px, py] = pts[10];
  const al2 = Math.atan2(ey - py, ex - px);
  ctx.fillStyle = '#c0392b';
  ctx.beginPath(); ctx.moveTo(ex + Math.cos(al2) * 4, ey + Math.sin(al2) * 4);
  ctx.lineTo(ex + Math.cos(al2 + 2.5) * 6, ey + Math.sin(al2 + 2.5) * 6); ctx.lineTo(ex + Math.cos(al2 - 2.5) * 6, ey + Math.sin(al2 - 2.5) * 6); ctx.closePath(); ctx.fill();
  // 角度: 棒の中ほどの、傾いた側の横（先の旗とぶつからないように）
  const [tx0, ty0] = tipOf(dir, th, bz, 0.55);
  const [ttx] = tipOf(dir, th, bz);
  const side = ttx >= bx ? 1 : -1;
  ctx.font = `bold 15px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  ctx.textAlign = side > 0 ? 'left' : 'right'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const tx = tx0 + side * 12, ty = ty0;
  const label = `${d > 0 ? '+' : '−'}${Math.abs(d)}°`;
  ctx.lineWidth = 4; ctx.strokeStyle = '#fffaf0'; ctx.strokeText(label, tx, ty);
  ctx.fillStyle = '#c0392b'; ctx.fillText(label, tx, ty);
  ctx.restore();
}

// 崩れた所から砂つぶを転がす（digger の onSlide。fxOn が偽の間は出さない）
let fxOn = true;
function slideFx(px, py, rec, h) {
  if (!ui || !fxOn || quiet()) return;
  const fx = px / U, fy = py / U, R = RB / U + 1.2;
  const cells = new Map();
  for (let q = 0; q < rec.length; q += 2) {
    const i = rec[q], x = i % N, y = (i - x) / N;
    if ((x - fx) ** 2 + (y - fy) ** 2 <= R * R) continue;
    cells.set(i, (cells.get(i) ?? 0) + rec[q + 1]);
  }
  let sum = 0;
  for (const v of cells.values()) sum += v;
  ui.slideMax = Math.max(ui.slideMax ?? 0, sum); // 確認の台本が読む（peekUi）
  if (sum < SLIDE_MIN) return;
  const pick = [...cells].sort((a, b) => b[1] - a[1]).slice(0, Math.min(10, Math.ceil(sum / 120)));
  for (const [i] of pick) {
    const cx = i % N, cy = (i - cx) / N;
    for (let n = 0; n < 3 && ui.parts.length < 120; n++) {
      const x0 = cx + Math.random() - 0.5, y0 = cy + Math.random() - 0.5;
      let dx = x0 - C, dy = y0 - C;
      const l = Math.hypot(dx, dy);
      if (l < 1e-3) { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dy = Math.sin(a); } else { dx /= l; dy /= l; }
      let dist = 0;
      while (dist < 12 && hAt(h, x0 + dx * dist, y0 + dy * dist) > 150) dist += 0.5;
      dist = Math.max(1.5, dist + Math.random());
      ui.parts.push({ x0, y0, dx, dy, dist, at: now() + Math.random() * 200, life: 600 + dist * 70, r: 1.4 + Math.random() * 1.4, c: Math.floor(105 + Math.random() * 50) });
    }
  }
}
function drawGrains(ctx, h) {
  const t = now();
  ui.parts = ui.parts.filter((p) => {
    if ((t - p.at) / p.life < 1) return true;
    if (ui.dust.length < 24 && Math.random() < 0.4) ui.dust.push({ x: p.x0 + p.dx * p.dist, y: p.y0 + p.dy * p.dist, at: t });
    return false;
  });
  for (const p of ui.parts) {
    const e = (t - p.at) / p.life;
    if (e < 0) continue;
    const dd = p.dist * (0.4 * e + 0.6 * e * e); // だんだん速く
    const x = p.x0 + p.dx * dd, y = p.y0 + p.dy * dd;
    const [sx, sy] = proj(x, y, hAt(h, x, y));
    ctx.fillStyle = `rgba(${p.c + 30},${p.c},${Math.floor(p.c * 0.5)},${(1 - e * 0.5).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(sx, sy - p.r, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ui.dust = ui.dust.filter((d) => t - d.at < 800);
  for (const d of ui.dust) {
    const e = (t - d.at) / 800;
    const [sx, sy] = proj(d.x, d.y, hAt(h, d.x, d.y));
    ctx.fillStyle = `rgba(248,234,205,${(0.45 * (1 - e)).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(sx, sy - 2 - e * 4, 3 + e * 9, 2 + e * 5, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// ふりかえり
const reviewStep = (n) => clamp(3000 / Math.max(1, n), 120, 700); // 1本を引く長さ（手が多くても全部で3〜4秒ほどに収める）
const reviewAt = (fa) => fa.at + FALL_MS + REVIEW_GAP;
const reviewLen = (n) => REVIEW_GAP + n * reviewStep(n) + 500; // 倒れる動きのあと、引き終わるまで
function drawReview(ctx, h, rv, labels) {
  const list = ui.hist;
  const n = list.length;
  if (!n) return;
  const D = reviewStep(n);
  const e = quiet() ? 1e9 : now() - rv;
  const names = ui.cur.o.names, me = ui.me;
  const firstOf = new Map(); // 名前の札は、その人の最初の1本と、倒した一手にだけ付ける（手の数だけ並ぶと込み合うため）
  list.forEach((m, i) => { if (!firstOf.has(m.p)) firstOf.set(m.p, i); });
  list.forEach((m, i) => {
    const u = clamp((e - i * D) / (D * 0.85), 0, 1);
    if (u <= 0) return;
    const pts = m.pts;
    const upto = Math.max(1, Math.round(pts.length * u));
    const col = SEAT_COL[m.p % SEAT_COL.length];
    const last = i === n - 1 && m.fell;
    const at = (q) => { const x = q[0] / U, y = q[1] / U; return proj(x, y, hAt(h, x, y)); };
    if (!labels) {
      ctx.save();
      ctx.strokeStyle = col; ctx.lineWidth = last ? 4.5 : 2.6; ctx.lineJoin = 'round';
      if (!last) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      for (let j = 0; j < upto; j++) { const [sx, sy] = at(pts[j]); if (j === 0 || pts[j][2]) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); }
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (firstOf.get(m.p) !== i && !last) return;
    const name = m.p === me ? 'あなた' : names?.[m.p] ?? '';
    if (!name) return;
    const [sx, sy] = at(pts[0]);
    ctx.save();
    ctx.font = `bold 10px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    const w = ctx.measureText(name).width + 10;
    const x = clamp(sx, w / 2 + 2, BW - w / 2 - 2), y = clamp(sy + 6, 2, BH - 18);
    ctx.globalAlpha = clamp(u * 3, 0, 1);
    ctx.fillStyle = 'rgba(255,253,248,.95)'; ctx.strokeStyle = col; ctx.lineWidth = last ? 2.2 : 1.4;
    ctx.beginPath(); ctx.roundRect(x - w / 2, y, w, 15, 7.5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3a2e22'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, x, y + 8);
    ctx.restore();
  });
}
// 届いた手を覚える（ふりかえり用。同じ手の数は1回だけ）
function noteHist(x) {
  if (!x?.d || ui.hist.some((m) => m.k === x.k)) return;
  const pts = decodePts(x.d);
  if (pts) ui.hist.push({ k: x.k, p: x.p, pts, fell: !!x.fell });
}

let lastScrape = 0;
function scrapeSound() {
  if (now() - lastScrape < 260) return;
  lastScrape = now();
  play('line');
}

function resize() {
  if (!ui?.canvas.isConnected) return;
  ui.scale = fitCanvas(ui.canvas, ui.ctx, ASPECT, { below: 110, maxW: 460 });
  ui.boxW = ui.wrap.clientWidth;
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => resize());

// 手の中の砂の目盛り（自分がなぞっている・ほかの人の様子・流し直しの間だけ）
function updGauge() {
  const s = ui.cur.s;
  // 量を決める ありでは、なぞる前から（番が来た時点で）目盛りを出す（UI・UX の31回目）
  const pre = s.amt && s.phase === 'play' && !ui.held ? { taken: 0, fell: false } : null;
  const g = ui.drag?.g ?? ui.rep?.g ?? ui.ghost?.g ?? pre;
  const box = ui.gauge;
  box.classList.toggle('off', !g);
  if (!g) return;
  // 目盛りの幅: 量を決める ありでは「たくさん」の上限を端にして、量の違いが目盛りの長さで分かるようにする
  const L = ui.rep && !ui.drag ? limOfMax(ui.rep.mx) : limOf(s);
  const full = s.amt ? AMOUNTS[2].max : TAKE_MAX;
  box.querySelector('.sy-fill').style.width = `${(g.taken / full) * 100}%`;
  box.querySelector('.sy-min').style.left = `${(L.min / full) * 100}%`;
  const mxEl = box.querySelector('.sy-max');
  mxEl.style.left = `${(L.max / full) * 100}%`;
  mxEl.hidden = L.max >= full;
  box.querySelector('.sy-glabel').textContent = (s.amt ? `すくう量「${L.name}」` : 'すくった砂') + (s.pts && g.taken ? ` ${ptsOf(g.taken)}点` : '');
  box.classList.toggle('ok', g.taken >= L.min);
  box.classList.toggle('full', g.taken >= L.max);
  const mine = !!ui.drag;
  box.querySelector('.sy-gtext').textContent = g === pre ? (ui.mine ? 'なぞってすくう' : 'これから') : g.fell ? '倒れた！' : g.taken >= L.max ? '手いっぱい' : g.taken >= L.min ? (mine ? '離すと決まる' : 'すくった') : (mine ? 'もっとすくう' : 'すくっている…');
}

function logText(s, nameP, asking = false) {
  const x = s.last;
  if (!x) return '';
  if (x.fell) return `${nameP(x.p)}が棒を倒した！`;
  const L = limOfMax(x.mx ?? TAKE_MAX);
  // 量を決める ありでは、決まった量の中での多い少ないを言うと「たくさん」と食い違って読めるので言わない
  const much = s.amt ? '' : x.taken >= L.max * 0.95 ? '手いっぱい' : x.taken >= (L.min + L.max) / 2 ? 'たっぷり' : x.taken <= L.min * 1.2 ? 'ちょっとだけ' : '';
  const t = `${nameP(x.p)}が\u200B砂を${much}すくった${s.pts ? `（+${ptsOf(x.taken)}点）` : ''}${x.slid > x.taken * 2 ? '（ざざっと崩れた）' : ''}。`;
  if (!s.amt) return t;
  if (s.phase === 'pick') return asking ? t : `${t} 次の人の量を選んでいる…`;
  return x.a === undefined ? t : `${t} ${nameP(s.turn)}の量は「${AMOUNTS[x.a].name}」。`;
}

export default {
  id: 'sunayama',
  name: '砂山崩し',
  icon: '🏖️',
  desc: '交代で砂山をなぞって砂を取る。てっぺんの棒を倒した人の負け',
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 8,
  settings: [
    { key: 'amt', label: '量を決める', desc: 'すくい終えた人が、次の人のすくう量（少し・ふつう・たくさん）を決める', def: false },
    { key: 'score', label: '削った分が点', desc: 'すくった砂の量が点になる。棒を倒した人は0点。点のいちばん多い人の勝ち', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const h = makeHill(seed);
    const hb = h[CI] - BURY;
    return { n, seed, h, hb, s0: support(h, hb).S, k: 0, turn: 0, phase: 'play', last: null, ...(rules.amt ? { amt: true, lim: 1 } : {}), ...(rules.score ? { pts: Array(n).fill(0) } : {}) };
  },

  turn(s) { return s.phase !== 'end' ? s.turn : null; },
  canAct(s, p) { return s.phase !== 'end' && s.turn === p; },
  result(s) {
    if (s.phase !== 'end') return null;
    const all = [...Array(s.n).keys()];
    if (s.pts) {
      // 削った分が点: 倒した人のほかで点の多い人が上、倒した人はいちばん下
      const loser = s.last.p;
      const str = s.pts.map((v, p) => (p === loser ? -1 : v));
      const top = Math.max(...str);
      return { winners: all.filter((p) => str[p] === top), loser, scores: s.pts.slice(), place: str.map((v) => 1 + str.filter((w) => w > v).length) };
    }
    return { winners: all.filter((p) => p !== s.last.p), loser: s.last.p };
  },
  resultText(res, me, pn) {
    if (res.scores) return `🏖️ ${res.loser === me ? 'あなた' : pn(res.loser)}が棒を倒した（0点）。${winnersText(res.winners, me, pn)}`;
    if (res.loser === me) return '🏖️ 棒が倒れた！あなたの負け…';
    return `🏖️ ${pn(res.loser)}が棒を倒した！${me !== null && me >= 0 ? 'セーフ！あなたの勝ち🎉' : ''}`;
  },
  sound() { return null; }, // すくう音・倒れる音は動きを見せる中で鳴らす
  turnLag() { return ui?.rep ? Math.round(ui.rep.dur + 250) : 0; }, // 「あなたのターン」の音と帯は、前の人のなぞりを流し終わってから

  apply(s0, m) {
    if (!m || !this.canAct(s0, m.p)) return null;
    if (m.t === 'amt') { // 量を決める: 次の人の量を選んで番を回す
      if (s0.phase !== 'pick' || !AMOUNTS[m.a] || !Number.isInteger(m.a)) return null;
      return { ...s0, phase: 'play', lim: m.a, turn: (s0.turn + 1) % s0.n, last: { ...s0.last, a: m.a } };
    }
    if (m.t !== 'dig' || s0.phase !== 'play' || m.k !== s0.k) return null;
    const pts = decodePts(m.d);
    if (!pts) return null;
    const L = limOf(s0);
    const g = digAll(s0, pts);
    if (!g.fell && g.taken < L.min) return null;
    const s = { ...s0, h: g.h, k: s0.k + 1 };
    if (s0.pts) { s.pts = s0.pts.slice(); s.pts[m.p] = g.fell ? 0 : s.pts[m.p] + ptsOf(g.taken); }
    s.last = { p: m.p, k: s0.k, d: m.d, taken: g.taken, slid: g.slid, fell: g.fell, h0: s0.h, ...(s0.amt ? { mx: L.max } : {}) }; // h0: なぞる前の山（ほかの人の画面で流し直すため。前の局面の配列をそのまま指す）
    if (g.fell) s.phase = 'end';
    else if (s0.amt) s.phase = 'pick';
    else s.turn = (s0.turn + 1) % s.n;
    return s;
  },

  // CPU は前の人のなぞりの流し直し（と倒れる動き）を見せ終わってから。量を選んだ直後は、流し直しはもう見せ終わっている
  cpuDelay(s) {
    const x = s?.last;
    if (s?.phase === 'play' && x?.a !== undefined) return 900;
    return (s?.phase === 'pick' ? 600 : 900) + (x ? replayMs(decodePts(x.d)?.length ?? 0) + 250 : 0);
  },
  ffDelay(s) { return Math.max(200, this.cpuDelay(s) - 700); },
  cpu(s, p) {
    if (!this.canAct(s, p)) return null;
    if (s.phase === 'pick') return { t: 'amt', a: cpuAmount(s) };
    return cpuMove(s);
  },

  // ほかの人がなぞっている様子（見た目だけ）
  onStream(d, from) {
    if (!ui || !d || from === ui.me || from < 0) return;
    const s = ui.cur.s;
    if (d.k !== s.k || s.turn !== from || s.phase !== 'play' || ui.rep) return;
    // 前の様子より短い（先に送られた）様子が後から届いたら使わない（見ている山が巻き戻らないように。2026-12-15 の Codex の点検）
    if (ui.ghost && ui.ghost.k === s.k && d.d.length < ui.ghost.d.length && ui.ghost.d.startsWith(d.d)) return;
    const pts = decodePts(d.d);
    if (!pts) return;
    // 毎回最初から削り直し、前の様子より先の所の崩れからだけ砂つぶを出す（2026-12-11 本人の決定「直す」。前は様子では砂つぶを出さず、
    // 流し直しも様子で見せた所までは出さないので、見ている人の画面には最後の0.2秒ぶんしか出なかった）
    const prev = ui.ghost && ui.ghost.k === s.k && d.d.startsWith(ui.ghost.d) ? ui.ghost.n : 0;
    const g = digger(s.h, s.hb, s.s0, limOf(s).max, slideFx);
    fxOn = false;
    for (let i = 0; i < pts.length && !g.fell; i++) { if (i === prev) fxOn = true; g.point(pts[i][0], pts[i][1], pts[i][2]); }
    fxOn = true;
    ui.ghost = { k: s.k, d: d.d, n: pts.length, g, hand: [pts[pts.length - 1][0], pts[pts.length - 1][1]] };
    ui.ghosts = (ui.ghosts ?? 0) + 1;
    ui.paintN++;
    scrapeSound();
    updGauge();
  },

  render(root, s, o) {
    const me = meOf(o);
    const nameP = (p) => (p === me ? 'あなた' : o.names[p]);
    const res = this.result(s);
    const key = s.seed; // 自分の席は入れない: なぞりの流し直しの最中に空いた席へ入ったとき盤を作り直すと、流し直しが消えて、削ったあとの山と次の番がほかの人より先に見える（2027-01-02。輪投げと同じ）
    const fresh = !(ui?.key === key && root.contains(ui.canvas));
    if (fresh) {
      root.innerHTML = '';
      root.className = 'board sy';
      const wrap = document.createElement('div');
      wrap.className = 'ac-field sy-field';
      const canvas = document.createElement('canvas');
      canvas.className = 'ac-canvas sy-canvas';
      wrap.append(canvas);
      const gauge = document.createElement('div');
      gauge.className = 'sy-gauge off';
      gauge.innerHTML = `<span class="sy-glabel">すくった砂</span><span class="sy-bar"><span class="sy-fill"></span><span class="sy-min" style="left:${(TAKE_MIN / TAKE_MAX) * 100}%"></span><span class="sy-max" hidden></span></span><span class="sy-gtext"></span>`;
      const log = document.createElement('p');
      log.className = 'cc-log sy-log';
      // 量を決める: すくい終えた人が押すボタン
      const amtBox = document.createElement('div');
      amtBox.className = 'sy-amt';
      amtBox.hidden = true;
      amtBox.innerHTML = `<span class="sy-amt-q">次の人のすくう量は？</span>${AMOUNTS.map((a, i) => `<button type="button" class="btn secondary sy-amt-b" data-a="${i}">${a.name}</button>`).join('')}`;
      amtBox.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-a]');
        const st = ui.cur.s;
        if (!b || !ui.mine || st.phase !== 'pick' || ui.sentA === st.k) return;
        ui.sentA = st.k;
        amtBox.hidden = true;
        ui.cur.o.onMove({ t: 'amt', a: Number(b.dataset.a) });
      });
      const chipsBox = document.createElement('div'); // 削った分が点: 点数の札
      chipsBox.className = 'sy-chips';
      const gone = document.createElement('p'); // 点の札が無いときの「応答なし」「CPU が代わりに」
      gone.className = 'cc-log sy-gone';
      root.append(chipsBox, wrap, gauge, amtBox, log, gone);
      const buf = document.createElement('canvas');
      buf.width = BW; buf.height = BH;
      const bctx = buf.getContext('2d');
      ui = {
        key, canvas, ctx: canvas.getContext('2d'), buf, bctx, img: bctx.createImageData(BW, BH), pick: new Float32Array(BW * BH),
        wrap, gauge, amtBox, chipsBox, sentA: -1, log, gone, me, cur: { s, o }, scale: 300, shown: s.k, drag: null, rep: null, ghost: null, held: null, fall: null,
        painted: null, paintN: 0, paintedLen: -1, send: o.stream, sentK: -1, lastSend: 0, dg: 0,
        tilt: null, parts: [], dust: [], hist: [],
      };
      noteHist(s.last); // 開き直した画面のふりかえりは、最後の一手から
      if (s.phase === 'end' && s.last?.fell) { // 開き直した: 倒れたまま見せる
        ui.held = { h: s.h, taken: 0, fell: true };
        ui.fall = fallOf(s.h, s, -1e9);
      }
      resize();
      hook(canvas);
      loop(ui);
    } else {
      if (ui.me !== me) Object.assign(ui, { me, drag: null, ghost: s.turn === me ? null : ui.ghost, boxW: -1 }); // 出た人のなぞりかけは、その席に入った人の画面に残さない。boxW: 「観戦中です…」の行が消えて場所が空くので、次のこまで大きさを測り直す
      ui.cur = { s, o };
      ui.send = o.stream;
    }
    // 新しい手が届いた
    if (s.k > ui.shown) {
      const x = s.last;
      const mine = ui.sentK === s.k - 1 && x?.p === me;
      ui.shown = s.k;
      ui.drag = null;
      ui.rep = null;
      if (x && x.k === s.k - 1) {
        noteHist(x);
        if (!x.fell && x.h0) ui.tilt = { k: s.k, ...tiltOf(x.h0, s), at: null }; // すくう前の棒（傾いた分を出す）
      }
      if (x && x.k === s.k - 1 && !fresh && !mine) {
        const pts = decodePts(x.d) ?? [];
        // ほかの人の様子をもう見ていたら、その続きから流す（そこまでは一気に削る）
        const from = ui.ghost && ui.ghost.k === x.k && x.d.startsWith(ui.ghost.d) ? ui.ghost.n : 0;
        const mx = x.mx ?? TAKE_MAX; // そのときの上限で削り直す（量を決める）
        const g = digger(x.h0, s.hb, s.s0, mx, slideFx);
        fxOn = false; // 様子でもう見せた所までは砂つぶを出さない
        for (let i = 0; i < from && !g.fell; i++) g.point(pts[i][0], pts[i][1], pts[i][2]);
        fxOn = true;
        ui.rep = { pts, mx, i: from, from, g, t0: now(), dur: quiet() ? 1 : replayMs(pts.length - from) * (from ? 0.5 : 1), hand: null, doneAt: null };
        ui.paintN++;
      }
      ui.ghost = null;
      if (!x?.fell) ui.held = null;
    }
    ui.mine = me !== null && o.canMove && this.canAct(s, me);
    if (res && o.fresh && !quiet()) { // 決着の判子は、なぞりの流し直しと倒れる動きのあと
      const left = ui.rep ? Math.max(0, ui.rep.dur - (now() - ui.rep.t0)) : 0;
      const fallLeft = ui.fall ? Math.max(0, FALL_MS - (now() - ui.fall.at)) : FALL_MS;
      ui.wrap.dataset.endHold = String(Math.round(left + fallLeft + reviewLen(ui.hist.length) + 300)); // ふりかえりを引き終わるまで
      if (left > 0) { // だれが倒したかの文・札・勝った人の色は、流し直しが終わってから
        const u = ui;
        u.tellAt = now() + left;
        setTimeout(() => { if (ui === u && u.cur.s.k === s.k && u.canvas.isConnected) this.render(root, u.cur.s, { ...u.cur.o, fresh: false }); }, left + 20);
      }
    }
    const wait = res && ui.tellAt ? Math.max(0, ui.tellAt - now()) : 0;

    // 削った分が点: 点数の札（倒した人は「💥 倒した」）
    ui.chipsBox.hidden = !s.pts;
    if (s.pts) {
      const extra = (p) => (res && !wait && p === res.loser ? '<span class="pt-ng">💥 倒した</span>' : '');
      ui.chipsBox.replaceChildren(scoreChips(o, s.pts, { turn: s.phase !== 'end' ? s.turn : null, won: (!wait && res?.winners) || [], extra, steady: true, gainDelay: wait }));
    }
    ui.gone.textContent = s.pts || res ? '' : o.names.map((x, p) => (o.away?.[p] ? `${x}: 応答なし` : o.sub?.[p] ? `${x}: CPU が代わりに` : '')).filter(Boolean).join(' ／ ');
    ui.gone.hidden = !ui.gone.textContent;
    // だれの番か・名前は上の順番の帯に出ている（盤の中には名前の札を置かない。Claude の判断）
    const ask = ui.mine && s.phase === 'pick';
    const last = wait ? '' : logText(s, nameP, ask);
    ui.amtBox.hidden = !ask || ui.sentA === s.k;
    ui.log.textContent = s.phase !== 'play' || !ui.mine ? last : `${last}${last ? ' ' : ''}山をなぞって砂をすくう`;
    updGauge();
  },
};

// なぞる: 押して動かした所の砂を取る。離したときに下限に届いていれば手を送る
function hook(canvas) {
  const ready = () => ui.mine && !ui.rep && ui.cur.s.phase === 'play' && ui.sentK !== ui.cur.s.k;
  const finish = () => {
    const d = ui.drag;
    if (!d) return;
    const s = ui.cur.s;
    if (!d.g.fell && d.g.taken < limOf(s).min) { d.up = true; sendLate(); return; } // 下限に届いていない: もう一度なぞれる
    const m = { t: 'dig', k: s.k, d: encodePts(d.pts) };
    ui.sentK = s.k;
    ui.held = d.g;
    if (d.g.fell) startFall(d.g);
    ui.drag = null;
    updGauge();
    ui.cur.o.onMove(m);
  };
  const sendLive = (force) => {
    const d = ui.drag;
    if (!d || !ui.send || (!force && now() - ui.lastSend < 200)) return;
    clearTimeout(ui.liveT); // 離したときに予約した送り（sendLate）が、いまの送りのすぐあとに重ねて出ないように（2026-12-22 に確かめで見つけた）
    ui.lastSend = now();
    ui.send({ k: ui.cur.s.k, d: encodePts(d.pts) });
  };
  // 指を離したところまでを、送る間隔（0.2秒）を守って送る（2026-12-15 の Codex の点検。前は離すたびに間隔を飛ばして送り、短く押して離すのを続けると
  //   1秒に8通を超えた。CLAUDE.md の中継サーバーの項）。間隔の中なら、残りの時間のあとに1回だけ送る
  const sendLate = () => {
    clearTimeout(ui.liveT);
    const d = ui.drag;
    const wait = 200 - (now() - ui.lastSend);
    if (wait <= 0) { sendLive(true); return; }
    ui.liveT = setTimeout(() => { if (ui.drag === d) sendLive(true); }, wait);
  };
  const draft = (id) => { const s = ui.cur.s; return { id, pts: [], g: digger(s.h, s.hb, s.s0, limOf(s).max, slideFx), hand: null, up: false }; };
  const add = (e, start) => {
    const d = ui.drag;
    const [x, y] = toWorld(e);
    const lp = d.pts[d.pts.length - 1];
    if (!start && lp && lp[0] === x && lp[1] === y) return;
    if (d.pts.length >= MAX_PTS) {
      if (d.g.fell || d.g.taken >= limOf(ui.cur.s).min) { finish(); return; }
      // 点の数の上限まで来ても下限に届かない: なぞった分を捨てて、はじめからなぞり直す（前は番が止まった。2026-12-15 の Codex の点検のあと本人が推奨を承認）
      clearTimeout(ui.liveT);
      ui.drag = draft(d.id);
      updGauge();
      add(e, true);
      return;
    }
    d.pts.push([x, y, start]);
    const before = d.g.taken;
    d.g.point(x, y, start);
    d.hand = [x, y];
    if (d.g.taken > before) { ui.paintN++; scrapeSound(); }
    updGauge();
    if (d.g.fell) finish();
    else sendLive(false);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!ready()) return;
    if (ui.drag && !ui.drag.up) return;
    if (!ui.drag) ui.drag = draft(e.pointerId);
    ui.drag.id = e.pointerId; ui.drag.up = false;
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れていたとき */ }
    add(e, true);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!ui.drag || ui.drag.up || ui.drag.id !== e.pointerId) return;
    add(e, false);
    e.preventDefault();
  });
  const up = (e) => {
    if (!ui.drag || ui.drag.up || ui.drag.id !== e.pointerId) return;
    finish();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
}
