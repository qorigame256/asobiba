// ビリヤード（ナインボール）。2〜4人が順番に打ち、9番を落とした人の勝ち。足りない分は CPU。
// 2026-11-02 本人の決定（Claude が出した案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - 2〜4人が順番に打つ。
//   - 本式を少しやさしくする: 毎回、台に残るいちばん小さい番号の玉に最初に当てる・9番を落とした人の勝ち・
//     反則（手玉を落とす・違う玉に先に当てる・どの玉にも当たらない）のあとは、次の人が手玉を好きな所に置ける。「3回続けて反則で負け」と「プッシュアウト」は入れない。
//   - 手玉から指（PC はマウス）を引っ張って離して打つ（引いた長さで強さ）。狙いの線は最初に当たる玉まで見せる。回転（スピン）はなし。1打の時間制限はなし。
// Claude の判断:
//   - 引っ張り始めるのは台のどこを押してもよい（手玉の上から始めなくてよい。指で手玉が隠れないように）。手玉を好きな所に置けるときだけ、手玉の近くを押すと手玉を動かす。
//   - 最初の1打（ブレイク）は手玉を台の手前の線より下で好きな所に置ける。反則のあとは台のどこでも（ほかの玉に重ならない所）。
//   - 反則でなく玉を1つ以上落としたら、同じ人が続けて打つ。反則で9番を落としたら、9番は台の上の方の決まった点（ふさがっていれば少し上）に戻す。ほかの玉は落ちたまま。
//   - 9番をいつ落としても（ブレイクでも・ほかの玉と一緒でも）反則でなければ勝ち。
//   - 玉の動きは打った人の端末で計算し、全部の玉の止まった位置（盤の横幅を 10000 とした整数）と、最初に当たった玉・落ちた玉を手として送る
//     （端末どうしで結果が食い違わないように。ボウリングと同じ考え）。ほかの人の画面では、同じ打ち方で動きを再生してから送られた位置に合わせる。
//   - 名前の札の数は、その人が落とした玉の数（反則で落としたのも数える。見た目だけで勝ち負けには使わない）。
//   - CPU は落とせそうなポケットを探して狙うが、向きに 0.4〜2.0°のずれを入れ、強さも少しばらつかせて弱める。手玉を置けるときは狙いやすい所に置く。
// 2026-11-02 の32回目の案（本人がおすすめどおり選んだ。分かれ目は Claude の判断）:
//   - 詳細設定「玉の数」: 9個（最初。ナインボール）・6個（シックスボール。鍵は balls）。6個では1〜6番を3段の三角に並べ（1番が先頭・6番が後ろの段の真ん中）、
//     6番を落とした人の勝ち。この文の「9番」は、6個のときは6番と読む（勝ちの玉の番号は topOf）。反則で落としたら戻すのも6番。
//   - 詳細設定「狙いの線」: 長い・ふつう（最初。最初に当たる玉まで）・なし（鍵は guide。ボウリングの向きの線と同じく手助けなので、おまかせで抽選しない）。
//     長いでは、玉に当たったあと手玉が進む向き（当たった玉と手玉の真ん中を結ぶ線に直角）と、当たった玉が進む向きを長めに見せ、クッションに当たるときははね返った先の線も見せる（回転なしの見込み）。
//     なしでは点線と当たる所の丸を出さず、キューの向きだけで狙う。
// 2026-12-29 の65回目の案（本人が選んだ。実際にある遊び方。分かれ目は Claude の判断）: 詳細設定「玉の数」の3つ目「15個（エイトボール）」（balls: 15）。
//   - 2人用（seats が2を返す）。1〜7番（ぬりつぶし）と8番、9〜15番（しま模様）。自分の組を全部落としてから、最後に8番を落とした人の勝ち。
//   - 組は、ブレイクのあとに反則なしで最初に落ちた玉（同じ1打で両方の組が落ちたら先に落ちた方）で決まる。それまではだれのものでもなく、8番以外のどの玉に先に当ててもよい。ブレイクで落ちた玉では決めない（落とせば続けて打てる）。
//   - 決まったあとは自分の組（全部落としたら8番）に先に当てる。違えば反則で、相手が手玉を好きな所に置ける（ナインボールと同じ）。
//   - 自分の組を1つ以上落としたら続けて打てる。相手の組の玉も落ちたまま（相手が得をする）。反則で落ちた玉も戻さない。
//   - 8番を早く落とした・8番を反則と一緒に落としたら負け（自分の組の最後の玉と同じ1打で落としたのも早い）。ブレイクで落ちたときだけ台に戻す（運だけで決まらないように）。
//   - 落とすポケットを前もって言う決まり・クッションに当てる決まりは入れない（やさしくするため）。
//   - 局面の group: 組が決まるまで null、決まったら [席0の組, 席1の組]（0 = 1〜7番・1 = 9〜15番）。got は自分の組の落ちた数（決まるまで0）。どちらもエイトボールのときだけ使う。
// 2026-12-29 の UI・UX の41回目（本人が選んだ。分かれ目は Claude の判断）:
//   - 残りの玉を名前の札に（エイトボールだけ）: 自分の組の7個を並べ、落とした玉は点線の丸。全部落としたら、まん中に8番を出す。組が決まるまでは灰色の丸7つ（札の高さを変えず、台を動かさないため）。
//   - ねらう玉の輪: 自分の番に、当ててよい玉のまわりに白い輪（エイトボールは組が決まってから。それまでは14個全部に付いてしまうため）。「あなたの番」は状態の欄だけにし、台の上は「ねらうのは」だけ。
//   - 相手のねらい: 番の人の画面が、引いている向きと強さ・手玉を置く所を 0.2秒おきに送りっぱなしにし（o.stream。1秒に5通まで）、ほかの人の画面に薄く出す。
//     送る中身は { a: [向き x, y, 強さ]（×1000 の整数） | null, c: 手玉の位置 | null, n: 何打目, sd: 種 }。1.5秒届かなければ向きを消す（手玉の位置は次の手まで残す）。CPU の番は出さない。
//   - 決着の1打をもう一度: 勝ちの玉（8番・9番・6番）が落ちる 0.7秒前から 0.2秒後までを、台を暗くして 0.5倍で流し直し、玉の通った道を点線で残す（約1.8秒。判子はその分待つ）。
//     8番を早く落とした負けでは、残っていた自分の組の玉を赤い輪で囲み、「まだ◯個」を添える。動きを減らす設定では流さない。
//   - CPU の最初の1打は強さ 3.3〜3.7（前は平均 1.85 で、60局で1個も落ちなかった）。
// 手: { p, t: 'shot', n: 何打目（0 から）, cx, cy: 打つ前の手玉の位置, vx, vy: 打った速さ（×10000 の整数）, b: [[番号, x, y]…] 止まった玉, pot: [落ちた番号…], first: 最初に当たった番号 | null }
//   n が局面の打った数と同じときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。

import { mulberry32, shuffle } from './util.js';
import { scoreChips, fitInView } from './party.js';
import { fitCanvas, toBoard, clamp } from './action.js';
import { play } from '../sound.js';

export const H = 1.9; // 台の縦の長さ（横幅 1 に対して）
export const L = 0.07, R = 0.93, T = 0.07, B = 1.83; // クッションの内側
export const BR = 0.024; // 玉の半径
const PR = 0.046; // ポケットの半径（玉の真ん中がこの中に入ったら落ちる）
export const POCKETS = [[L, T], [R, T], [L - 0.008, (T + B) / 2], [R + 0.008, (T + B) / 2], [L, B], [R, B]];
export const HEAD_Y = 1.42; // ブレイクの手玉はこれより下（手前）
const FOOT = [0.5, 0.52]; // 9番（6個のときは6番）を戻す点・ラックの真ん中
const BALLS = [[9, '9個（ナインボール）'], [6, '6個（シックスボール）'], [15, '15個（エイトボール・2人）']];
const GUIDES = [['long', '長い（当たったあとの向きも）'], ['normal', 'ふつう（最初に当たる玉まで）'], ['none', 'なし']];
const MAX_V = 4.2; // いっぱいに引いたときの速さ（横幅 / 秒）
const PULL_MAX = 0.32;
const U = 10000;
const SIM_MAX = 25;
const COLORS = ['#ffffff', '#f2c230', '#2f5fd0', '#d8342c', '#6a3aa8', '#ef7d22', '#1f8a4c', '#8a2a1e', '#222222', '#f2c230', '#2f5fd0', '#d8342c', '#6a3aa8', '#ef7d22', '#1f8a4c', '#8a2a1e'];

/* ---------- 物の動き（打った人の端末で計算する） ---------- */

const nearPocket = (x, y) => POCKETS.some(([px, py]) => Math.sqrt((x - px) ** 2 + (y - py) ** 2) < PR * 1.6);
const offCloth = (b) => b.x < L + BR || b.x > R - BR || b.y < T + BR || b.y > B - BR;

// balls: [{ id, x, y }]（台の上の玉）。手玉 (id 0) を (vx, vy) で打つ。
// 返り値: { balls: 止まった玉 [{ id, x, y }], pot: 落ちた番号, first: 最初に当たった番号 | null, frames: 1/30 秒ごとの位置（record のとき） }
export function simulate(balls0, vx, vy, { record = false } = {}) {
  const bs = balls0.map((b) => ({ ...b, vx: b.id === 0 ? vx : 0, vy: b.id === 0 ? vy : 0, on: true }));
  const dt = 1 / 240;
  const pot = [];
  let first = null;
  const frames = [];
  let steps = 0;
  for (let i = 0; i * dt < SIM_MAX; i++) {
    steps = i;
    if (record && i % 8 === 0) frames.push(bs.map((b) => (b.on ? [b.id, b.x, b.y] : null)).filter(Boolean));
    let moving = false;
    for (const b of bs) {
      if (!b.on) continue;
      const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (sp < 0.008) {
        b.vx = 0; b.vy = 0;
        if (offCloth(b)) { b.on = false; pot.push(b.id); } // ポケットの口（クッションの線より外）で止まった玉は落ちる
        continue;
      }
      moving = true;
      const ns = Math.max(0, sp - (0.22 + 0.45 * sp) * dt);
      b.vx *= ns / sp; b.vy *= ns / sp;
      b.x += b.vx * dt; b.y += b.vy * dt;
      // ポケット
      if (POCKETS.some(([px, py]) => (b.x - px) ** 2 + (b.y - py) ** 2 < PR * PR)) { b.on = false; pot.push(b.id); continue; }
      // クッション（ポケットの口の辺りでは跳ね返らない）
      if (!nearPocket(b.x, b.y)) {
        if (b.x < L + BR) { b.x = L + BR; b.vx = Math.abs(b.vx) * 0.8; }
        if (b.x > R - BR) { b.x = R - BR; b.vx = -Math.abs(b.vx) * 0.8; }
        if (b.y < T + BR) { b.y = T + BR; b.vy = Math.abs(b.vy) * 0.8; }
        if (b.y > B - BR) { b.y = B - BR; b.vy = -Math.abs(b.vy) * 0.8; }
      } else if (b.x < L - 0.06 || b.x > R + 0.06 || b.y < T - 0.06 || b.y > B + 0.06) { b.on = false; pot.push(b.id); continue; }
    }
    // 玉どうし
    for (let a = 0; a < bs.length; a++) {
      const p = bs[a];
      if (!p.on) continue;
      for (let c = a + 1; c < bs.length; c++) {
        const q = bs[c];
        if (!q.on) continue;
        const dx = q.x - p.x, dy = q.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * BR * BR || d2 < 1e-12) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        const over = 2 * BR - d;
        p.x -= (nx * over) / 2; p.y -= (ny * over) / 2;
        q.x += (nx * over) / 2; q.y += (ny * over) / 2;
        const rel = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
        if (rel <= 0) continue;
        const j = rel * 0.97; // 同じ重さ（はね返りの係数 0.94）
        p.vx -= j * nx; p.vy -= j * ny;
        q.vx += j * nx; q.vy += j * ny;
        if (first === null && (p.id === 0 || q.id === 0)) first = p.id === 0 ? q.id : p.id;
        moving = true;
      }
    }
    if (!moving) break;
  }
  if (record) frames.push(bs.map((b) => (b.on ? [b.id, b.x, b.y] : null)).filter(Boolean));
  return { balls: bs.filter((b) => b.on).map(({ id, x, y }) => ({ id, x, y })), pot, first, frames, d: Math.ceil(steps / 8) };
}

// 手玉を (x, y) から (dx, dy) の向きへ転がしたとき、最初に当たる玉（と当たる所の手玉の真ん中）。当たらなければクッションまで
export function aimHit(balls, x, y, dx, dy) {
  let best = null;
  for (const b of balls) {
    if (b.id === 0) continue;
    const ox = b.x - x, oy = b.y - y;
    const t = ox * dx + oy * dy;
    if (t <= 0) continue;
    const m2 = ox * ox + oy * oy - t * t;
    const r2 = 4 * BR * BR;
    if (m2 >= r2) continue;
    const tt = t - Math.sqrt(r2 - m2);
    if (!best || tt < best.t) best = { t: tt, id: b.id, bx: b.x, by: b.y };
  }
  if (best) return { ...best, x: x + dx * best.t, y: y + dy * best.t };
  // クッションまで
  let t = Infinity;
  if (dx > 1e-9) t = Math.min(t, (R - BR - x) / dx);
  if (dx < -1e-9) t = Math.min(t, (L + BR - x) / dx);
  if (dy > 1e-9) t = Math.min(t, (B - BR - y) / dy);
  if (dy < -1e-9) t = Math.min(t, (T + BR - y) / dy);
  return { t, id: null, x: x + dx * t, y: y + dy * t };
}

/* ---------- 局面 ---------- */

const ballsOf = (s) => s.balls.map(([id, x, y]) => ({ id, x: x / U, y: y / U }));
export const lowestOf = (s) => Math.min(...s.balls.map(([id]) => id).filter((id) => id > 0));
export const isEight = (s) => s.rules?.balls === 15;
const groupOf = (id) => (id > 0 && id < 8 ? 0 : id > 8 ? 1 : null); // エイトボールの組（8番と手玉は null）
const GROUPS = ['1〜7番', '9〜15番'];
// 席 p が最初に当ててよい玉の番号
export function targetsOf(s, p) {
  if (!isEight(s)) return [lowestOf(s)];
  const ids = s.balls.map(([id]) => id).filter((id) => id > 0);
  const own = ids.filter((id) => (s.group ? groupOf(id) === s.group[p] : id !== 8));
  return own.length ? own : [8];
}
// 「ねらうのは」の文
const aimText = (s, p) => {
  if (!isEight(s)) return `${lowestOf(s)}番`;
  if (!s.group) return '8番以外';
  return targetsOf(s, p)[0] === 8 ? '8番' : GROUPS[s.group[p]];
};
const hasCue = (s) => s.balls.some(([id]) => id === 0);
// 手玉をそこに置けるか（台の中・ほかの玉に重ならない・ブレイクは手前の線より下）
export function canPlace(s, x, y) {
  if (x < L + BR || x > R - BR || y < T + BR || y > B - BR) return false;
  if (s.shots === 0 && y < HEAD_Y) return false;
  return s.balls.every(([id, bx, by]) => id === 0 || (bx / U - x) ** 2 + (by / U - y) ** 2 >= (2 * BR + 0.002) ** 2);
}

// ラック: 1番が手玉に近い先頭、9番が真ん中、ほかはばらばら（種から）。6個では1番が先頭・6番が後ろの段の真ん中（9個の9番と同じ所）
// 15個では5段の三角で、8番が真ん中・一番奥の両はしは別の組
function rack(seed, top = 9) {
  const rnd = mulberry32(seed);
  if (top === 8) {
    const ids = shuffle([1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15], rnd);
    ids.splice(4, 0, 8); // 手前から5つ目が3段目の真ん中
    if (groupOf(ids[10]) === groupOf(ids[14])) {
      const k = ids.findIndex((id, i) => i !== 4 && i < 14 && i !== 10 && groupOf(id) !== groupOf(ids[14]));
      [ids[k], ids[14]] = [ids[14], ids[k]];
    }
    const dy = 2 * BR * 0.866 + 0.001, dx = BR + 0.0006;
    let i = 0;
    const out = [];
    for (let r = 0; r < 5; r++) for (let c = 0; c <= r; c++) out.push([ids[i++], Math.round((FOOT[0] + (2 * c - r) * dx) * U), Math.round((FOOT[1] + (2 - r) * dy) * U)]);
    return out;
  }
  if (top === 6) {
    const rest = shuffle([2, 3, 4, 5], rnd);
    const dy = 2 * BR * 0.866 + 0.001, dx = BR + 0.0006;
    const spots = [[0, 2], [-1, 1], [1, 1], [-2, 0], [2, 0]];
    const ids = [1, ...rest];
    const out = spots.map(([c, r], i) => [ids[i], Math.round((FOOT[0] + c * dx) * U), Math.round((FOOT[1] + r * dy) * U)]);
    out.push([6, Math.round(FOOT[0] * U), Math.round(FOOT[1] * U)]);
    return out;
  }
  const rest = shuffle([2, 3, 4, 5, 6, 7, 8], rnd);
  const dy = 2 * BR * 0.866 + 0.001, dx = BR + 0.0006;
  const spots = [[0, 2], [-1, 1], [1, 1], [-2, 0], [2, 0], [-1, -1], [1, -1], [0, -2]]; // [横, 縦]（縦は上が負）
  const ids = [1, ...rest];
  const out = spots.map(([c, r], i) => [ids[i], Math.round((FOOT[0] + c * dx) * U), Math.round((FOOT[1] + r * dy) * U)]);
  out.push([9, Math.round(FOOT[0] * U), Math.round(FOOT[1] * U)]);
  return out;
}

// 勝ちの玉の番号（9個なら9・6個なら6・15個なら8）
export const topOf = (s) => (isEight(s) ? 8 : s.rules?.balls === 6 ? 6 : 9);
const guideOf = (s) => (GUIDES.some(([v]) => v === s.rules?.guide) ? s.rules.guide : 'normal');

const clone = (s) => ({ ...s, balls: s.balls.map((b) => b.slice()), got: s.got.slice() });
const meOf = (o) => (o.me >= 0 && !o.watching ? o.me : null);
const now = () => performance.now();
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- 画面 ---------- */

let ui = null;
const animMs = (a) => (a.frames.length * 1000) / 30; // 打球を見せる長さ
const animLeft = () => (ui?.anim ? Math.max(0, ui.anim.at + animMs(ui.anim) - now()) : 0); // その残り（裏へ回ってその場で送った手（sendNow）は、転がりの途中で局面になる）
// ほかの人（CPU を含む）の打球が転がっている間か。その間は、打った結果（落とした数・勝ちの色・一言）を出さない。自分の打球は、見せ終えてから手を送るので当たらない（裏へ回ったときだけは先に送るので、残りはほかの人の打球と同じ。sendNow）
// 決着の1打をもう一度見せている間も同じ（判子より先に勝ち負けが読めないように）
const rolling = () => (!!ui.anim && !ui.anim.send) || !!ui.rep;

const AIM_SEND_MS = 200; // ねらいを送る間隔
const AIM_KEEP_MS = 900; // 同じねらいでも送り直す間隔（受け手が消す AIM_GONE_MS より短く）
const AIM_GONE_MS = 1500;
const REP_BEFORE = 21, REP_AFTER = 6; // 決着の1打: 勝ちの玉が落ちる前と後ろに見せるコマ数（1コマ 1/30 秒）
const REP_WAIT = 300; // 玉が止まってから流し直すまで
const REP_SLOW = 2; // 何倍に延ばすか

// 打つ前の局面と打った手（s.last）から、動きを作り直す（ほかの人の画面・決着の1打）
export const framesOf = (x) => simulate(x.from.filter(([id]) => id !== 0).map(([id, bx, by]) => ({ id, x: bx / U, y: by / U })).concat([{ id: 0, x: x.cx / U, y: x.cy / U }]), x.vx / U, x.vy / U, { record: true }).frames;
// 決着の1打のうち、流し直すコマ [始め, 終わり]。勝ちの玉が落ちていなければ null
export function replayRange(frames, top) {
  const at = frames.findIndex((f) => !f.some(([id]) => id === top));
  return at < 1 ? null : [Math.max(0, at - REP_BEFORE), Math.min(frames.length - 1, at + REP_AFTER)];
}
// 8番を早く落とした負けで、まだ台に残っていた自分の組の玉（組が決まっていなければ無し）
export const leftOwn = (s) => (s.last?.bust && s.group ? s.balls.filter(([id]) => groupOf(id) === s.group[s.last.p]) : []);

// 自分のねらいを、ほかの人の画面へ送る（変わったときだけ）
function sendAim() {
  const { s, o } = ui.cur;
  if (!o.stream || ui.me === null || !ui.mine || ui.anim) { ui.aimSent = null; return; }
  const a = ui.aim ? [Math.round(ui.aim.dx * 1000), Math.round(ui.aim.dy * 1000), Math.round(ui.aim.pw * 1000)] : null;
  const c = ui.place ? [Math.round(ui.place.x * U), Math.round(ui.place.y * U)] : null;
  const key = JSON.stringify([s.shots, a, c]), t = now(), last = ui.aimSent;
  if (last ? t - last.at < (last.key === key ? AIM_KEEP_MS : AIM_SEND_MS) : !a && !c) return;
  ui.aimSent = { key, at: t };
  o.stream({ a, c, n: s.shots, sd: s.seed });
}
// 番の人（自分でない人）から届いているねらい。1.5秒とだえたら向きは消すが、手玉の位置（c）は次の手が届く（n が進む）まで残す（打つと送りが止まり、転がりを見せ終えるまで手が届かないため）
function aimSeen() {
  const { s } = ui.cur, d = ui.seen?.[s.turn];
  if (s.winner !== null || s.turn === ui.me || ui.anim || !d || d.n !== s.shots || d.sd !== s.seed) return null;
  return now() - d.at < AIM_GONE_MS ? d : { ...d, a: null };
}

function draw() {
  const { s, o } = ui.cur;
  const ctx = ui.ctx;
  const k = ui.scale;
  // 枠とラシャ
  ctx.fillStyle = '#6b3f1f';
  ctx.fillRect(0, 0, k, k * H);
  ctx.fillStyle = '#1f7a4d';
  ctx.fillRect(L * k, T * k, (R - L) * k, (B - T) * k);
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(L * k, HEAD_Y * k); ctx.lineTo(R * k, HEAD_Y * k); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.3)';
  ctx.beginPath(); ctx.arc(FOOT[0] * k, FOOT[1] * k, 2, 0, Math.PI * 2); ctx.fill();
  for (const [px, py] of POCKETS) { ctx.beginPath(); ctx.arc(px * k, py * k, PR * k, 0, Math.PI * 2); ctx.fillStyle = '#111'; ctx.fill(); }
  // 玉
  let balls;
  if (ui.anim) {
    const f = ui.anim.frames[Math.min(ui.anim.frames.length - 1, Math.floor((now() - ui.anim.at) / (1000 / 30)))];
    balls = f.map(([id, x, y]) => ({ id, x, y }));
  } else if (ui.rep) {
    const f = ui.rep.frames[Math.min(ui.rep.to, repFrame())];
    balls = f.map(([id, x, y]) => ({ id, x, y }));
  } else balls = ballsOf(s);
  const seen = aimSeen();
  if (seen?.c && s.hand) balls = balls.filter((b) => b.id !== 0).concat([{ id: 0, x: seen.c[0] / U, y: seen.c[1] / U }]);
  if (ui.place && !ui.anim) balls = balls.filter((b) => b.id !== 0).concat([{ id: 0, x: ui.place.x, y: ui.place.y }]);
  const cue = balls.find((b) => b.id === 0);
  // 狙いの線（ふつうは最初に当たる玉まで。長いは当たったあとの向きも。なしは出さない）
  const guide = guideOf(s);
  const targets = targetsOf(s, s.turn);
  if (ui.aim && cue && !ui.anim && guide !== 'none') {
    const { dx, dy } = ui.aim;
    const hit = aimHit(balls, cue.x, cue.y, dx, dy);
    const long = guide === 'long';
    ctx.save();
    ctx.setLineDash([k * 0.012, k * 0.014]);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(1.5, k * 0.004);
    ctx.beginPath(); ctx.moveTo(cue.x * k, cue.y * k); ctx.lineTo(hit.x * k, hit.y * k); ctx.stroke();
    if (long) {
      const after = afterLine(balls, hit, dx, dy);
      if (after) {
        ctx.strokeStyle = 'rgba(255,255,255,.55)';
        ctx.beginPath(); ctx.moveTo(hit.x * k, hit.y * k); ctx.lineTo(after.x * k, after.y * k); ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.arc(hit.x * k, hit.y * k, BR * k, 0, Math.PI * 2); ctx.stroke();
    if (hit.id !== null) {
      // 当たった玉が進む向き（ふつうは短い線・長いは長い線）
      const nx = hit.bx - hit.x, ny = hit.by - hit.y, d = Math.sqrt(nx * nx + ny * ny) || 1;
      ctx.strokeStyle = targets.includes(hit.id) ? 'rgba(255,255,255,.85)' : 'rgba(255,90,90,.9)';
      const len = long ? 0.35 : 0.12;
      ctx.beginPath(); ctx.moveTo(hit.bx * k, hit.by * k); ctx.lineTo((hit.bx + (nx / d) * len) * k, (hit.by + (ny / d) * len) * k); ctx.stroke();
    }
    ctx.restore();
  }
  if (seen?.a && cue && guide !== 'none') { // 相手のねらい（短い点線）
    const dx = seen.a[0] / 1000, dy = seen.a[1] / 1000, t = Math.min(0.4, aimHit(balls, cue.x, cue.y, dx, dy).t);
    ctx.save();
    ctx.setLineDash([k * 0.012, k * 0.014]);
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = Math.max(1.5, k * 0.004);
    ctx.beginPath(); ctx.moveTo(cue.x * k, cue.y * k); ctx.lineTo((cue.x + dx * t) * k, (cue.y + dy * t) * k); ctx.stroke();
    ctx.restore();
  }
  const pull = ui.aim ?? (seen?.a ? { dx: seen.a[0] / 1000, dy: seen.a[1] / 1000, pw: seen.a[2] / 1000 } : null);
  if (pull && cue && !ui.anim) {
    const { dx, dy, pw } = pull;
    ctx.globalAlpha = ui.aim ? 1 : 0.6;
    // キュー（引いた分だけ下がる）
    const back = 0.03 + pw * 0.1;
    ctx.strokeStyle = '#d9b27a'; ctx.lineWidth = Math.max(3, k * 0.012); ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo((cue.x - dx * (BR + back)) * k, (cue.y - dy * (BR + back)) * k);
    ctx.lineTo((cue.x - dx * (BR + back + 0.5)) * k, (cue.y - dy * (BR + back + 0.5)) * k);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const ring = (x, y, r, color, w) => { ctx.beginPath(); ctx.arc(x * k, y * k, r * k, 0, Math.PI * 2); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, k * w); ctx.stroke(); };
  if (ui.rep && !ui.anim) drawTrail(ctx, k);
  // ねらってよい玉の輪（ゆっくり大きさが変わる。動きを減らす設定では止めたまま）
  if (ui.mine && !ui.anim && (!isEight(s) || s.group)) {
    const p = calm() ? 1.5 : 1.5 + 0.12 * Math.sin(now() / 260);
    for (const b of balls) if (targets.includes(b.id)) ring(b.x, b.y, BR * p, 'rgba(255,255,255,.95)', 0.006);
  }
  for (const b of balls) drawBall(ctx, k, b);
  if (!rolling()) for (const [, x, y] of leftOwn(s)) ring(x / U, y / U, BR * 1.6, '#ff6a5a', 0.009); // 8番が早かった負け: 残っていた自分の玉
  // 手玉を置けるときの印
  if (ui.canPlace && cue && !ui.anim && !ui.aim) {
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cue.x * k, cue.y * k, BR * 2.2 * k, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
  }
  // 文字
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.max(12, k * 0.04)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  const last = rolling() ? s.last : null; // ほかの人の1打・決着の1打が転がっている間は、打つ前の字のまま
  if (s.winner === null || last) {
    const p = last ? last.p : s.turn;
    const head = `${p === ui.me ? '' : `${o.names[p]}の番 ・ `}ねらうのは ${aimText(last ? { ...s, balls: last.from, group: last.group } : s, p)}`; // 自分の番は状態の欄の「あなたのターン」だけにする
    const hw = ctx.measureText(head).width; // 名前が長いときは、台の幅に収まるまで字を小さくする
    if (hw > k * 0.94) ctx.font = `bold ${(Math.max(12, k * 0.04) * k * 0.94) / hw}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.fillText(head, k / 2, T * k - 8 > 10 ? T * k * 0.7 : 14);
  }
  const age = now() - ui.msgAt;
  if (ui.msg && age >= 0 && age < 2200) { // msgAt は転がり終わる時刻なので、それまでは出さない
    ctx.font = `bold ${k * 0.06}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    const mw = ctx.measureText(ui.msg).width; // 長い一言は、台の幅に収まるまで字を小さくする（2026-12-29）
    if (mw > k * 0.84) ctx.font = `bold ${(k * 0.06 * k * 0.84) / mw}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = k * 0.01;
    ctx.strokeText(ui.msg, k / 2, k * 0.95); ctx.fillText(ui.msg, k / 2, k * 0.95);
  } else if (ui.mine && !ui.anim && !ui.aim) {
    // 左右の下のポケット（黒い穴）にかからない幅（台の7割）に収まるよう、長いときは字を小さくする（2026-11-17 見た目の点検。両端が穴に重なっていた）
    const tip = ui.canPlace ? '手玉は動かせる・ほかを引くと打つ' : '押して引っ張り、離すと反対の向きへ打つ';
    let fs = Math.max(11, k * 0.032);
    ctx.font = `${fs}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    const tw = ctx.measureText(tip).width;
    if (tw > k * 0.7) { fs = Math.max(9, fs * (k * 0.7) / tw); ctx.font = `${fs}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`; }
    ctx.fillText(tip, k / 2, (B + (H - B) * 0.65) * k, k * 0.7);
  }
}

// 「狙いの線」が長いときの、当たったあとの手玉の線の終わり（回転なしの見込み）。
// 玉に当たったら、当たった玉と手玉の真ん中を結ぶ線に直角の向きへ（まっすぐ当たると止まるので出さない）。クッションならはね返った向きへ、次に当たる所まで
export function afterLine(balls, hit, dx, dy) {
  let ax, ay;
  if (hit.id !== null) {
    const nx = hit.bx - hit.x, ny = hit.by - hit.y, d = Math.sqrt(nx * nx + ny * ny) || 1;
    const dot = (dx * nx + dy * ny) / d;
    ax = dx - (nx / d) * dot; ay = dy - (ny / d) * dot;
  } else {
    ax = Math.abs(hit.x - (L + BR)) < 1e-6 || Math.abs(hit.x - (R - BR)) < 1e-6 ? -dx : dx;
    ay = Math.abs(hit.y - (T + BR)) < 1e-6 || Math.abs(hit.y - (B - BR)) < 1e-6 ? -dy : dy;
  }
  const al = Math.sqrt(ax * ax + ay * ay);
  if (al < 0.08) return null;
  ax /= al; ay /= al;
  const rest = balls.filter((b) => b.id !== 0 && b.id !== hit.id);
  const next = aimHit(rest, hit.x, hit.y, ax, ay);
  const t = Math.min(next.t, 0.45 * (hit.id !== null ? al : 1));
  return { x: hit.x + ax * t, y: hit.y + ay * t };
}

const repFrame = () => Math.max(ui.rep.from, ui.rep.from + Math.floor((now() - ui.rep.at) / ((1000 / 30) * REP_SLOW)));
// 決着の1打をもう一度: 台を暗くして、勝ちの玉の通った道を点線で引く
function drawTrail(ctx, k) {
  const { frames, top, from, to } = ui.rep;
  if (now() < ui.rep.at) return;
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.fillRect(0, 0, k, k * H);
  const pts = [];
  for (let i = 0; i <= Math.min(to, repFrame()); i++) { const b = frames[i].find(([id]) => id === top); if (b) pts.push([b[1], b[2]]); }
  const [lx, ly] = pts[pts.length - 1];
  if (repFrame() >= Math.min(to, from + REP_BEFORE) && !frames[Math.min(to, repFrame())].some(([id]) => id === top)) pts.push(POCKETS.reduce((a, q) => ((q[0] - lx) ** 2 + (q[1] - ly) ** 2 < (a[0] - lx) ** 2 + (a[1] - ly) ** 2 ? q : a)));
  ctx.save();
  ctx.setLineDash([k * 0.02, k * 0.016]);
  ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = Math.max(2, k * 0.01);
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * k, y * k) : ctx.moveTo(x * k, y * k)));
  ctx.stroke();
  ctx.restore();
}

function drawBall(ctx, k, b) {
  const x = b.x * k, y = b.y * k, r = BR * k;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = COLORS[b.id]; ctx.fill();
  if (b.id >= 9) { // 9番からは白地に色の帯
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#fff'; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = COLORS[b.id]; ctx.fillRect(x - r, y - r * 0.55, r * 2, r * 1.1);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1; ctx.stroke();
  if (b.id > 0) {
    ctx.beginPath(); ctx.arc(x, y, r * 0.52, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = `bold ${Math.max(8, r * 0.85) * (b.id > 9 ? 0.8 : 1)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(b.id), x, y + 0.5);
    ctx.textBaseline = 'alphabetic';
  }
}

// 玉がポケットに落ちたコマで落ちた音を鳴らす（同じ描き替えで2つ以上なら1回）
function dropSound() {
  const a = ui.anim;
  if (!a) return;
  const n = a.frames[Math.min(a.frames.length - 1, Math.floor((now() - a.at) / (1000 / 30)))].length;
  if (n < (a.left ?? a.frames[0].length)) play('drop');
  a.left = n;
}

function loop(token) {
  if (ui !== token || !ui.canvas.isConnected) return;
  if (ui.wrap.clientWidth !== ui.boxW) resize();
  dropSound();
  if (ui.anim && now() - ui.anim.at > animMs(ui.anim)) {
    const a = ui.anim;
    ui.anim = null;
    if (a.send) { hideInfo(); ui.cur.o.onMove(a.send); } // 送った手が断られても、一言は見えるように戻す
    else if (!ui.rep) drawHead(true); // 待たせていた分を出す（決着のあとは main.js が盤を描き直さないので、ここで）
  }
  if (ui.rep && !ui.anim && now() >= ui.rep.end) { ui.rep = null; drawHead(true); }
  // 決着の1打を見せている間に上の欄が増えて台が下がったら、下のポケットまで見える所へ送る（ゲストの画面では、成績の行がホストの知らせのあとで増えるので、場所が変わるたびに見る。
  // 決着のあとの描き直しでは main.js が render を呼ばないことがあるので、ここで見る）
  if (ui.cur.s.winner !== null && rolling()) {
    const y = Math.round(ui.canvas.getBoundingClientRect().top + window.scrollY);
    if (y !== ui.fitY) { ui.fitY = y; fitInView(ui.canvas, ui.canvas); }
  }
  sendAim();
  draw();
  requestAnimationFrame(() => loop(token));
}

function resize() {
  if (!ui?.canvas.isConnected) return;
  ui.scale = fitCanvas(ui.canvas, ui.ctx, H, { below: 20, maxW: 380 });
  ui.boxW = ui.wrap.clientWidth;
}
if (typeof window !== 'undefined') window.addEventListener('resize', resize);

// 打った結果の一言（全員の画面に出す）
function shotMsg(s) {
  const x = s.last;
  if (!x) return '';
  const left = leftOwn(s).length;
  if (x.bust) return `${x.foul ? '反則で8番が落ちた！' : '8番を早く落とした！'}${left ? `まだ${left}個` : ''}`;
  if (x.win !== undefined) return `${topOf(s)}番が落ちた！`;
  if (x.foul) return x.foul;
  if (!x.pot.length) return '';
  const own = x.took ? `${x.took[x.p] === 0 ? '1〜7番' : '9〜15番'}の組に決まり！` : ''; // エイトボールで組が決まった1打
  return `${x.pot.join('・')}番が落ちた！${own}${s.turn === x.p ? '続けて打てる' : ''}`;
}

// エイトボールの残りの玉（名前の札の中）。each: 番号 = 残っている玉、0 = 落とした玉（点線）、null = 組がまだ決まっていない（灰色）
export function trayOf(s, p) {
  if (!s.group) return Array(7).fill(null);
  const ids = s.balls.map(([id]) => id), own = s.group[p] === 0 ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
  const row = own.map((id) => (ids.includes(id) ? id : 0));
  if (row.every((v) => v === 0) && ids.includes(8)) row[3] = 8; // 全部落としたら、次は8番
  return row;
}
function trayEl(s, p) {
  const row = trayOf(s, p), box = document.createElement('div');
  box.className = 'bl-tray';
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', !s.group ? '組はまだ決まっていない' : row.includes(8) ? 'のこりは8番だけ' : `${GROUPS[s.group[p]]}・のこり${row.filter(Boolean).length}個`);
  for (const id of row) {
    const b = document.createElement('span');
    b.className = id ? 'on' : id === 0 ? 'off' : '';
    if (id) {
      b.style.background = id > 8 ? `linear-gradient(#fff 22%, ${COLORS[id]} 22% 78%, #fff 78%)` : COLORS[id];
      const n = document.createElement('i');
      n.textContent = id;
      b.append(n);
    }
    box.append(b);
  }
  return box;
}

// 名前の札と、その下の一言
function drawHead(fresh) {
  const { s, o } = ui.cur;
  const x = s.last, wait = rolling(), over = s.winner !== null;
  const got = wait ? s.got.map((v, p) => (x.got0 ? x.got0[p] : p === x.p ? v - x.pot.length : v)) : s.got;
  const chips = scoreChips({ ...o, fresh }, got, { turn: wait ? x.p : over ? null : s.turn, won: over && !wait ? [s.winner] : [] }); // 転がっている間は打った人の札のまま（台の上の「○○の番」とそろえる）
  chips.querySelectorAll('.pt-score small').forEach((e) => { e.textContent = '個'; });
  if (isEight(s)) { // エイトボール: 数の代わりに、自分の組の残りの玉を並べる
    const st = wait ? { ...s, balls: x.from, group: x.group } : s;
    chips.querySelectorAll('.pt-score').forEach((e, p) => e.replaceWith(trayEl(st, p)));
  }
  const info = document.createElement('p');
  info.className = 'cc-log bl-info';
  const lastTxt = wait ? '' : shotMsg(s);
  info.textContent = over ? '' : ui.mine && s.hand && !wait ? (s.last?.foul ? 'ファウル！　' : '') + '手玉を好きな所に置ける' : lastTxt; // 自分が置く番は短く（わけも並べると幅320で2行になり、台が23px 下がった）
  chips.scrollLeft = ui.chips.scrollLeft;
  ui.chips.replaceWith(chips);
  ui.info.replaceWith(info);
  Object.assign(ui, { chips, info });
  hideInfo();
}
// 自分の打球が転がっている間は、札の下の一言（前の1打の結果・「手玉を好きな所に置ける」）を見えなくする。字を消すと2行のときに台が上へずれるので、場所は残す
function hideInfo() { ui.info.style.visibility = ui.anim?.send ? 'hidden' : ''; }

// 打つ（自分の画面）: 動きを計算して見せ、見せ終わったら手を送る（その前に裏へ回ったら、下の visibilitychange がその場で送る）
function shoot(s, o, vx, vy) {
  vx = Math.round(vx * U) / U; vy = Math.round(vy * U) / U; // 送る速さに丸めてから計算する（丸める前の速さで計算すると、ほかの人の画面の転がりが途中から別の道になる）
  const balls = ballsOf(s);
  const cueAt = ui.place ?? balls.find((b) => b.id === 0);
  const start = balls.filter((b) => b.id !== 0).concat([{ id: 0, x: cueAt.x, y: cueAt.y }]);
  const res = simulate(start, vx, vy, { record: true });
  ui.place = null;
  ui.anim = {
    frames: res.frames, at: now(), n: s.shots,
    send: { t: 'shot', n: s.shots, cx: Math.round(cueAt.x * U), cy: Math.round(cueAt.y * U), vx: Math.round(vx * U), vy: Math.round(vy * U), b: res.balls.map((b) => [b.id, Math.round(b.x * U), Math.round(b.y * U)]), pot: res.pot, first: res.first, d: res.d },
  };
  ui.shown = s.shots + 1; // 自分の打った手は再生し直さない
  hideInfo();
  play('smack');
}

// 打った玉が転がっている間に裏へ回ったら、手をその場で送る（転がりは戻ってから見せ終える）。戻ってから送る形だと、裏から戻った直後は main.js がホストの一覧を待って
// 打たせない（fallBehind）ので、打った1打が黙って消えた。読み込み直し・裏での終了でも残る
function sendNow() {
  const a = ui?.anim;
  if (!a?.send || !ui.canvas.isConnected) return;
  const m = a.send;
  a.send = null;
  ui.cur.o.onMove(m);
  if (ui.anim === a && ui.cur.s.shots === m.n) a.send = m; // 断られた（代打が戻る前など、まだ打てない間）。見せ終えたところでもう一度送る
}
if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'hidden') sendNow(); });
if (typeof window !== 'undefined') window.addEventListener?.('pagehide', sendNow);

export default {
  id: 'billiards',
  name: 'ビリヤード',
  icon: '🎱',
  desc: 'ナインボール。順番に打ち、いちばん小さい番号の玉から当てて、9番を落とした人の勝ち。2人ならエイトボールも選べる',
  settings: [
    { key: 'balls', label: '玉の数', desc: '6個にすると1〜6番で遊び、6番を落とした人の勝ち（早く終わる）。15個はエイトボール（2人用）: 1〜7番と9〜15番に分かれ、自分の組を全部落としてから8番を落とした人の勝ち', def: 9, choices: BALLS },
    { key: 'guide', label: '狙いの線', desc: '長い: 当たったあとの手玉と当たった玉の向きも見せる／ふつう: 最初に当たる玉まで／なし: キューの向きだけで狙う', def: 'normal', choices: GUIDES },
  ],
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 4,
  seats(rules) { return rules?.balls === 15 ? 2 : null; }, // エイトボールは2人だけ（ほかは2〜4人で自由）

  init(n, seed, { rules = {} } = {}) {
    const r = { balls: 9, guide: 'normal', ...rules };
    return {
      n, seed, rules: r, balls: [[0, Math.round(0.5 * U), Math.round(1.6 * U)], ...rack(seed, topOf({ rules: r }))], turn: 0, hand: true, shots: 0,
      got: Array(n).fill(0), last: null, winner: null, step: 0, ...(isEight({ rules: r }) ? { group: null } : {}),
    };
  },

  turn(s) { return s.winner === null ? s.turn : null; },
  canAct(s, p) { return s.winner === null && s.turn === p; },
  result(s) { return s.winner === null ? null : { winner: s.winner, top: topOf(s), ...(s.last?.bust ? { bust: true, ...(s.last.foul ? { foul: true } : {}) } : {}) }; },
  sound() { return null; }, // 打つ音・落ちる音は動きを見せる中で鳴らす
  turnLag() { return Math.round(animLeft()); }, // 「あなたのターン」の音と帯は、相手の玉が止まってから
  // CPU は前の打球の動き（d は 1/30 秒の数）を見せ終わってから打つ
  cpuDelay(s) { return 1400 + ((s.last?.d ?? 0) * 1000) / 30; },
  ffDelay(s) { return this.cpuDelay(s) - 1200; }, // 早送りでは考える間だけ縮め、玉の転がりは見せ終わる

  apply(s0, m) {
    if (!m || m.t !== 'shot' || s0.winner !== null || m.p !== s0.turn || m.n !== s0.shots) return null;
    const ints = (...v) => v.every((x) => Number.isInteger(x));
    if (!ints(m.cx, m.cy, m.vx, m.vy) || !Array.isArray(m.b) || !Array.isArray(m.pot) || !(m.first === null || Number.isInteger(m.first))) return null;
    const ids = s0.balls.map(([id]) => id);
    // 打つ前の手玉: 置けるときは置いた所、ほかは今の所
    if (s0.hand) {
      if (!canPlace(s0, m.cx / U, m.cy / U)) return null;
    } else {
      const c = s0.balls.find(([id]) => id === 0);
      if (!c || c[1] !== m.cx || c[2] !== m.cy) return null;
    }
    // 止まった玉と落ちた玉で、打つ前の玉がちょうど分かれていること
    const after = m.b.map((x) => x?.[0]);
    if (!m.b.every((x) => Array.isArray(x) && x.length === 3 && ints(...x) && x[1] >= 0 && x[1] <= U && x[2] >= 0 && x[2] <= H * U)) return null;
    const all = [...after, ...m.pot].sort((a, b) => a - b);
    const want = (s0.hand && !ids.includes(0) ? [0, ...ids] : ids).slice().sort((a, b) => a - b);
    if (all.length !== want.length || all.some((v, i) => v !== want[i])) return null;
    if (m.first !== null && (m.first === 0 || !want.includes(m.first))) return null;
    const s = clone(s0);
    s.step += 1;
    s.shots += 1;
    const eight = isEight(s0), low = lowestOf(s0), targets = targetsOf(s0, m.p);
    const cueIn = m.pot.includes(0);
    let foul = '';
    if (cueIn) foul = 'ファウル: 手玉が落ちた';
    else if (m.first === null) foul = 'ファウル: どの玉にも当たらなかった';
    else if (!targets.includes(m.first)) foul = eight ? (targets[0] === 8 ? `ファウル: 8番より先に${m.first}番に当たった` : `ファウル: ${m.first}番に先に当たった`) : `ファウル: ${low}番より先に${m.first}番に当たった`;
    s.balls = m.b.map((x) => x.slice());
    const potted = m.pot.filter((id) => id > 0);
    if (!eight) s.got[m.p] += potted.length;
    s.last = { p: m.p, n: s0.shots, cx: m.cx, cy: m.cy, vx: m.vx, vy: m.vy, from: s0.balls.map((b) => b.slice()), pot: potted, foul, d: Number.isInteger(m.d) ? clamp(m.d, 0, SIM_MAX * 30) : 0 };
    const top = topOf(s0);
    let took = false; // エイトボール: 自分の組を落とした（続けて打てる）
    if (eight) {
      s.last.group = s0.group;
      s.last.got0 = s0.got.slice();
      const balls = potted.filter((id) => id !== 8);
      if (!s.group && !foul && s0.shots > 0 && balls.length) {
        const g = groupOf(balls[0]);
        s.group = m.p === 0 ? [g, 1 - g] : [1 - g, g];
        s.last.took = s.group;
      }
      took = balls.some((id) => !s.group || groupOf(id) === s.group[m.p]);
      if (s.group) s.got = s.group.map((g) => 7 - s.balls.filter(([id]) => groupOf(id) === g).length);
      if (potted.includes(8) && s0.shots > 0 && (foul || targets[0] !== 8)) { // 8番を早く・反則と一緒に落としたら負け
        s.winner = 1 - m.p;
        s.last.win = s.winner;
        s.last.bust = true;
        if (cueIn) s.balls = s.balls.filter(([id]) => id !== 0);
        return s;
      }
    }
    if (potted.includes(top) && !foul && !(eight && s0.shots === 0)) {
      s.winner = m.p;
      s.last.win = m.p;
      return s;
    }
    if (potted.includes(top)) {
      // 反則で9番（6個のときは6番）を落としたら戻す（ふさがっていれば少し上へ）。エイトボールはブレイクで8番が落ちたとき
      let y = FOOT[1];
      while (s.balls.some(([, bx, by]) => (bx / U - FOOT[0]) ** 2 + (by / U - y) ** 2 < (2 * BR + 0.002) ** 2) && y > T + BR) y -= 0.01;
      s.balls.push([top, Math.round(FOOT[0] * U), Math.round(y * U)]);
    }
    if (foul) {
      s.turn = (m.p + 1) % s.n;
      s.hand = true;
    } else {
      s.hand = false;
      if (eight ? !took && !potted.includes(8) : !potted.length) s.turn = (m.p + 1) % s.n;
    }
    if (cueIn) s.balls = s.balls.filter(([id]) => id !== 0);
    return s;
  },

  // CPU: 狙ってよい玉（いちばん小さい番号・エイトボールでは自分の組）を落とせそうなポケットを探して狙う。向きと強さに少しずれを入れて弱める
  cpu(s, p) {
    if (s.winner !== null || s.turn !== p) return null;
    const balls = ballsOf(s);
    const targets = targetsOf(s, p);
    let cue = balls.find((b) => b.id === 0) ?? null;
    const plans = [];
    for (const tb of balls.filter((b) => targets.includes(b.id))) for (const [px, py] of POCKETS) {
      const ex = px - tb.x, ey = py - tb.y, ed = Math.sqrt(ex * ex + ey * ey);
      const gx = tb.x - (ex / ed) * 2 * BR, gy = tb.y - (ey / ed) * 2 * BR; // 当てる所の手玉の真ん中
      let from = cue;
      if (s.hand) {
        // 狙いやすい所に置く: 当てる所からポケットと逆の向きへ少し下がった所
        const tries = [0.25, 0.18, 0.32, 0.12];
        from = null;
        for (const back of tries) {
          // 手で送る位置（×10000 の整数）に丸めてから確かめる（丸める前に確かめると、丸めた位置がほかの玉に近すぎて手が弾かれることがあった。2026-11-20）
          const x = Math.round((gx - (ex / ed) * back) * U) / U, y = Math.round((gy - (ey / ed) * back) * U) / U;
          if (canPlace(s, x, y)) { from = { id: 0, x, y }; break; }
        }
        if (!from) continue;
      }
      const ax = gx - from.x, ay = gy - from.y, ad = Math.sqrt(ax * ax + ay * ay);
      if (ad < 1e-6) continue;
      const cut = Math.acos(clamp((ax * ex + ay * ey) / (ad * ed), -1, 1));
      if (cut > (75 * Math.PI) / 180) continue;
      const hit = aimHit(balls.filter((b) => b.id !== 0), from.x, from.y, ax / ad, ay / ad);
      if (hit.id !== tb.id) continue; // ほかの玉にじゃまされる
      // 当てる所までの道がポケットをかすめる筋は選ばない（手玉が先に落ちる。手玉を置ける番では局面が変わらず、CPU だけだと同じ置き方を永遠に繰り返した。2026-11-20）
      if (POCKETS.some(([qx, qy]) => {
        const t = clamp(((qx - from.x) * ax + (qy - from.y) * ay) / (ad * ad), 0, 1);
        return Math.sqrt((from.x + ax * t - qx) ** 2 + (from.y + ay * t - qy) ** 2) < PR + BR;
      })) continue;
      plans.push({ from, ax: ax / ad, ay: ay / ad, cost: cut * 1.5 + ad + ed, dist: ad + ed });
    }
    let plan = plans.sort((a, b) => a.cost - b.cost)[0];
    if (!plan) {
      // 落とせる筋が無ければ、とにかく狙う玉にまっすぐ当てる
      if (!cue || s.hand) {
        const spots = [[0.5, 1.6], [0.3, 1.6], [0.7, 1.6], [0.5, 1.2], [0.25, 1.0], [0.75, 1.0]];
        const sp = spots.find(([x, y]) => canPlace(s, x, y)) ?? [0.5, 1.7];
        cue = { id: 0, x: sp[0], y: sp[1] };
      }
      // エイトボールで狙える玉がいくつもあるときは、まっすぐ当てられる玉のうち近いもの
      const near = balls.filter((b) => targets.includes(b.id)).map((b) => {
        const d = Math.sqrt((b.x - cue.x) ** 2 + (b.y - cue.y) ** 2) || 1;
        const open = targets.length > 1 && aimHit(balls.filter((q) => q.id !== 0), cue.x, cue.y, (b.x - cue.x) / d, (b.y - cue.y) / d).id === b.id;
        return { b, k: d - (open ? 10 : 0) };
      }).sort((a, b) => a.k - b.k);
      const tb = near[0].b;
      const ax = tb.x - cue.x, ay = tb.y - cue.y, ad = Math.sqrt(ax * ax + ay * ay) || 1;
      plan = { from: cue, ax: ax / ad, ay: ay / ad, dist: ad + 0.4 };
    }
    const brk = s.shots === 0; // 最初の1打は強く打って玉を散らす
    const err = (((0.4 + Math.random() * 1.6) * Math.PI) / 180) * (Math.random() < 0.5 ? -1 : 1);
    const a = Math.atan2(plan.ay, plan.ax) + err;
    const speed = brk ? 3.3 + Math.random() * 0.4 : clamp((0.6 + plan.dist * 0.9) * (0.85 + Math.random() * 0.3), 0.6, MAX_V);
    const vx = Math.round(Math.cos(a) * speed * U) / U, vy = Math.round(Math.sin(a) * speed * U) / U; // 送る速さに丸めてから計算する（shoot と同じ）
    const start = balls.filter((b) => b.id !== 0).concat([{ id: 0, x: plan.from.x, y: plan.from.y }]);
    const res = simulate(start, vx, vy);
    return {
      t: 'shot', n: s.shots, cx: Math.round(plan.from.x * U), cy: Math.round(plan.from.y * U), vx: Math.round(vx * U), vy: Math.round(vy * U),
      b: res.balls.map((b) => [b.id, Math.round(b.x * U), Math.round(b.y * U)]), pot: res.pot, first: res.first, d: res.d,
    };
  },

  resultText(res, me, pn) { const top = res.top ?? 9; if (res.bust) return res.winner === me ? 'あなたの勝ち！🎉 相手が8番を落としてしまった' : `${pn(res.winner)}の勝ち！（${pn(1 - res.winner)}が${res.foul ? '反則で8番を落とした' : '8番を先に落とした'}）`; return res.winner === me ? `あなたの勝ち！🎉 ${top}番を落とした` : `${pn(res.winner)}の勝ち！（${top}番を落とした）`; },

  // 番の人のねらい（見た目だけ。届かなくても対局はずれない）
  onStream(d, from) {
    const ints = (v, n) => Array.isArray(v) && v.length === n && v.every((x) => Number.isInteger(x));
    if (!ui || !d || !Number.isInteger(from) || from < 0 || !Number.isInteger(d.n)) return;
    if (!(d.a === null || (ints(d.a, 3) && Math.abs(Math.hypot(d.a[0], d.a[1]) - 1000) < 5 && d.a[2] >= 0 && d.a[2] <= 1000))) return;
    if (!(d.c === null || (ints(d.c, 2) && d.c[0] >= 0 && d.c[0] <= U && d.c[1] >= 0 && d.c[1] <= H * U))) return;
    ui.seen = { ...ui.seen, [from]: { a: d.a, c: d.c, n: d.n, sd: d.sd, at: now() } };
  },

  render(root, s, o) {
    const me = meOf(o);
    const myTurn = me !== null && s.winner === null && s.turn === me && o.canMove;
    const key = `${s.seed}:${me}`;
    const held = !!ui && root.contains(ui.canvas), fresh = !(ui?.key === key && held);
    // 転がっている最中に空いた席へ入った画面は、作り直しても転がりの続きから見せる（切ると、玉が止まった所へ飛び、結果がほかの人より先に見える。2027-01-02）
    const keep = fresh && held && ui.seed === s.seed && s.winner === null && !ui.anim?.send ? ui : null, cut = fresh && !keep;
    if (fresh) {
      root.innerHTML = '';
      root.className = 'board ac bl';
      const wrap = document.createElement('div');
      wrap.className = 'ac-field';
      const canvas = document.createElement('canvas');
      canvas.className = 'ac-canvas';
      wrap.append(canvas);
      const chips = document.createElement('div'), info = document.createElement('p'); // 中身は下の drawHead が入れる
      root.append(chips, info, wrap);
      ui = { key, seed: s.seed, canvas, ctx: canvas.getContext('2d'), chips, info, wrap, me, cur: { s, o }, scale: 300, anim: keep?.anim ?? null, aim: null, place: null, msg: keep?.msg ?? '', msgAt: keep?.msgAt ?? -1e9, lastMsgN: keep?.lastMsgN, seen: keep?.seen, shown: keep?.shown ?? s.shots };
    } else ui.cur = { s, o };
    ui.mine = myTurn;
    // ほかの人（CPU を含む）が打った手: 同じ打ち方で動きを再生してから、送られた位置に合わせる
    if (s.shots > ui.shown) {
      ui.shown = s.shots;
      const x = s.last;
      const over = s.winner !== null;
      ui.anim = null;
      ui.rep = null;
      if (x && x.n === s.shots - 1 && !cut && !(over && calm())) { // 動きを減らす設定では main.js が判子を待たせないので、決着の1打は止まった所から出す
        ui.anim = { frames: framesOf(x).concat([ballsOf(s).map((b) => [b.id, b.x, b.y])]), at: now(), send: null };
        play('smack');
      }
    }
    // 決着の1打をもう一度（自分の打った手でも）。判子と勝ち負けの音・文は、玉が止まって流し直しが終わってから（main.js の render）
    if (s.winner !== null && o.fresh && !fresh && !calm() && s.last && ui.repN !== s.last.n) {
      ui.repN = s.last.n;
      const rest = animLeft(), top = topOf(s), frames = framesOf(s.last), range = replayRange(frames, top);
      if (range) {
        const at = now() + rest + REP_WAIT;
        ui.rep = { frames, top, from: range[0], to: range[1], at, end: at + ((range[1] - range[0] + 1) * 1000 * REP_SLOW) / 30 };
      }
      const hold = ui.rep ? ui.rep.end - now() : rest;
      if (hold) ui.wrap.dataset.endHold = String(Math.round(hold + 200));
    }
    drawHead(o.fresh);
    if (fresh) {
      resize();
      hook(ui.canvas);
      loop(ui);
    }
    if (s.last && (ui.lastMsgN ?? -1) < s.last.n) {
      ui.lastMsgN = s.last.n;
      ui.msg = shotMsg(s);
      ui.msgAt = ui.rep ? ui.rep.end : now() + animLeft();
    }
    ui.canPlace = myTurn && s.hand;
    // 置いた所は、自分の番の同じ1打の間は残す（裏から戻った直後など、少しの間打てないだけのときに捨てない）
    const placing = me !== null && s.winner === null && s.turn === me && s.hand;
    if (!placing || ui.placeN !== s.shots) ui.place = null;
    if (placing && !ui.place) {
      ui.placeN = s.shots;
      const c = s.balls.find(([id]) => id === 0);
      const def = c && canPlace(s, c[1] / U, c[2] / U) ? { x: c[1] / U, y: c[2] / U } : [[0.5, 1.6], [0.3, 1.6], [0.7, 1.6], [0.5, 1.7], [0.5, 1.2]].map(([x, y]) => ({ x, y })).find((q) => canPlace(s, q.x, q.y));
      ui.place = def ?? { x: 0.5, y: 1.7 };
    }
  },
};

// 押す・引っ張る・離す
function hook(canvas) {
  let drag = null;
  const ready = () => ui.mine && !ui.anim && ui.cur.s.winner === null;
  canvas.addEventListener('pointerdown', (e) => {
    if (drag || !ready()) return;
    const b = toBoard(canvas, e);
    const { s } = ui.cur;
    const cue = ui.place ?? ballsOf(s).find((q) => q.id === 0);
    const mode = ui.canPlace && cue && (b.x - cue.x) ** 2 + (b.y - cue.y) ** 2 < (BR * 3.2) ** 2 ? 'move' : 'aim';
    drag = { id: e.pointerId, from: b, mode };
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れていたとき */ }
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const b = toBoard(canvas, e);
    if (drag.mode === 'move') {
      const { s } = ui.cur;
      const x = Math.round(clamp(b.x, L + BR, R - BR) * U) / U, y = Math.round(clamp(b.y, s.shots === 0 ? HEAD_Y : T + BR, B - BR) * U) / U;
      if (canPlace(s, x, y)) ui.place = { x, y };
    } else {
      const px = drag.from.x - b.x, py = drag.from.y - b.y;
      const len = Math.sqrt(px * px + py * py);
      ui.aim = len < 0.012 ? null : { dx: px / len, dy: py / len, pw: Math.min(1, len / PULL_MAX) };
    }
    e.preventDefault();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (drag?.id !== e.pointerId) return;
    const mode = drag.mode;
    drag = null;
    const aim = ui.aim;
    ui.aim = null;
    if (mode !== 'aim' || !aim || aim.pw < 0.04 || !ready()) return;
    const sp = 0.15 + (MAX_V - 0.15) * aim.pw;
    shoot(ui.cur.s, ui.cur.o, aim.dx * sp, aim.dy * sp);
  });
  canvas.addEventListener('pointercancel', () => { drag = null; ui.aim = null; });
}
