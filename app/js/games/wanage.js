// 輪投げ（輪投げの横取り）。順番に輪を投げ、景品の棒にかかればその景品は自分のもの。だれかの輪がかかった棒に重ねてかければ横取り。2〜6人・足りない分は CPU（弱め）。
// 2026-12-03 本人の決定（Claude が出した「昔ながらのおもちゃ・パーティー」の案から本人が選んだ。分かれ目は Claude の問いに本人が答えた）:
//   - 2〜6人。順番に1本ずつ投げる。
//   - 指（PC はマウス）で輪を前へなでて投げる（ボウリングと同じ操作）。なでた向きで飛ぶ向き、なでた速さで飛ぶ遠さが決まる。
//   - 棒は手前ほど低い点・奥ほど高い点（1・3・5点）。最後に、各棒のいちばん上にかかった輪の人がその棒の点をもらう（重ねてかければ横取り）。
//   - 1人5本（詳細設定で 3本・5本・8本。鍵は rounds）。
// Claude の判断:
//   - 場は上から見た縁日の台。棒は8本: 手前3本（1点）・まん中3本（3点）・奥2本（5点）。
//   - 輪は押した所の横の位置から出る（手もとの帯の中だけで押せる。押したまま横へ動かすと輪も付いて動き、離した時の横の位置から出る。ボウリングと同じ）。向きはまっすぐから左右35°まで。遠さはなでた速さで決まり、場の外へは出ない（ふちで止まる）。
//   - 輪の落ちる所は、投げた人の端末で少しぶらす（向き ±1.5°・遠さ ±4%）。ぶれたあとの落ちた所を手として送る（ボウリング・ビリヤードと同じく、端末どうしで結果が食い違わないように）。
//   - 落ちた所（輪の真ん中）から棒までが CATCH より近ければその棒にかかる（いちばん近い棒。同じなら番号の小さい棒）。どの棒にもかからなかった輪は、その場に残る（見た目だけ）。
//   - 自分の輪がいちばん上の棒に重ねても、点は変わらない（守りになる）。
//   - 投げる順は1周ごとに1人ずつずらす（最後に投げる人が毎周同じにならないように）。
//   - 点の札は「いま持っている点」（各棒のいちばん上の輪で数える。横取りされると減る）。全員が投げ終えたら、その点の多い人の勝ち（同じなら同点で1位。全員0点なら引き分け）。
//   - CPU は、自分のものでない棒のうち「点 ×（横取りなら1.5倍）× かかりやすさ」が大きい棒をねらう（4回に1回は適当な棒）。向きと遠さに人より大きいずれを入れて弱める。
// 手: { p, t: 'toss', n: 何本目（全員の通し。0 から）, sx: 投げた横の位置, x, y: 落ちた所（どれも盤の横幅を 10000 とした整数） }
//   n が局面の投げた数と同じときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。かかった棒は apply が落ちた所から決める。
// 演出（2026-12-03 の UI・UX の20回目。本人が選んだ。分かれ目は Claude の判断）。どれも見た目だけで、局面と手は変えない:
//   - かかった輪は、棒の上に着いてから SETTLE の間、揺れながら棒を下り、先の輪（無ければ台）に当たって小さく光って止まる。かかる音は止まったときに鳴らす。
//   - 横取り: 止まった瞬間、下になった輪が押し下げられ、前の持ち主の札が揺れて点が減り、その点（「3点」）が横取りした人の札へ飛ぶ。着いたら横取りした人の札に「+3」。
//   - 点数の札は、飛んでいる・下りている輪をまだ数えない（chipPts。局面より先に点が動くと、輪が着く前に結果が分かるため）。
//   - 決着: 最後の輪が止まり（横取りなら点が札に着き）0.7秒たったら、札の点を0に戻して、点の高い棒から（同じ点なら番号順に）COUNT_STEP ごとに、いちばん上の輪が光ってその点が持ち主の札へ飛び、札の点が0から増えていく。
//     数え終わるまで勝った人の札の光と判子・勝ち負けの音を待たせる（盤の data-end-hold。main.js の render）。新しく届いた手で決着したときだけ数える。
//   - 動きを減らす設定の端末では、下りる動き・飛ぶ字・数え上げをしない。

import { scoreChips, leaders, winnersText, SEAT_COLORS } from './party.js';
import { fitCanvas, toBoard, clamp } from './action.js';
import { flyText } from './util.js';
import { play } from '../sound.js';

export const H = 1.55; // 場の縦の長さ（横幅 1 に対して）
export const START_Y = 1.42; // 輪を投げ出す高さ
const HAND_Y = 1.22; // ここより手前（下）を押すと投げ始められる
const U = 10000;
export const CATCH = 0.045; // 輪の真ん中と棒がこれより近ければかかる
const RING_R = 0.05;
const FLIGHT = 900; // 輪が飛んでいる時間（ms）
const quiet = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const SETTLE_MS = 650; // かかった輪が棒を下りる時間（ms）
const settleMs = () => (quiet() ? 0 : SETTLE_MS);
const COUNT_STEP = 420; // 決着の数え上げで、棒1本ごとの間（ms）
const COUNT_FLY = 600; // 数え上げの点が札へ飛ぶ時間（ms）
const MAX_ANGLE = (35 * Math.PI) / 180;
const CPU_ANG = (3.5 * Math.PI) / 180, CPU_DIST = 0.06; // CPU の向きと遠さのずれ（散らばり）
const ROUNDS = [[3, '3本'], [5, '5本'], [8, '8本']];
export const roundsOf = (r) => (ROUNDS.some(([v]) => v === Number(r?.rounds)) ? Number(r.rounds) : 5);
// 棒: 手前3本 1点・まん中3本 3点・奥2本 5点
export const PEGS = [
  { x: 0.2, y: 1.0, v: 1, prize: '🎀' }, { x: 0.5, y: 1.0, v: 1, prize: '🎈' }, { x: 0.8, y: 1.0, v: 1, prize: '🍭' },
  { x: 0.2, y: 0.7, v: 3, prize: '🧸' }, { x: 0.5, y: 0.7, v: 3, prize: '🎁' }, { x: 0.8, y: 0.7, v: 3, prize: '🚂' },
  { x: 0.35, y: 0.4, v: 5, prize: '🏆' }, { x: 0.65, y: 0.4, v: 5, prize: '👑' },
];

// なでた速さ（横幅 / 秒）→ 飛ぶ遠さ
export const distOf = (sp) => clamp((sp - 0.5) * 0.36 + 0.25, 0.2, 1.35);
// 投げた横の位置・向き・遠さ → 落ちた所（盤の整数）
export function landing(sx, ang, dist) {
  const x = clamp(sx + Math.sin(ang) * dist, 0.03, 0.97);
  const y = clamp(START_Y - Math.cos(ang) * dist, 0.03, H - 0.03);
  return { x: Math.round(x * U), y: Math.round(y * U) };
}
// 落ちた所（整数）でかかる棒の番号。かからなければ -1。整数だけで数えるので、どの端末でも同じになる
export function pegAt(x, y) {
  const lim = Math.round(CATCH * U) ** 2;
  let best = -1, bd = Infinity;
  PEGS.forEach((g, i) => {
    const dx = x - Math.round(g.x * U), dy = y - Math.round(g.y * U);
    const d = dx * dx + dy * dy;
    if (d < lim && d < bd) { best = i; bd = d; }
  });
  return best;
}

const total = (s) => roundsOf(s.rules) * s.n;
export const turnOf = (s) => (Math.floor(s.k / s.n) + (s.k % s.n)) % s.n;
// p がもう投げた本数（周 r の中で p は (p − r) mod 人数 番目に投げる）
export function thrownBy(s, p) {
  const r = Math.floor(s.k / s.n);
  return r + (((p - (r % s.n)) + s.n) % s.n < s.k % s.n ? 1 : 0);
}
const topOf = (stack) => (stack.length ? stack[stack.length - 1] : null);
// いま持っている点（各棒のいちばん上の輪で数える）
export function pointsOf(s) {
  const pts = Array(s.n).fill(0);
  s.stacks.forEach((st, i) => { const t = topOf(st); if (t !== null) pts[t] += PEGS[i].v; });
  return pts;
}
const meOf = (o) => (o.me >= 0 && !o.watching ? o.me : null);
const now = () => performance.now();
const col = (p) => SEAT_COLORS[p % SEAT_COLORS.length];

// 棒のすぐそばで外れた輪（輪の円が棒を囲んで見える所）は、棒から弾かれた所に描く（見た目だけ。局面の位置は変えない）。
// 輪の半径（RING_R）はかかる距離（CATCH）より大きいので、そのまま描くと「棒を囲んでいるのに外れ」に見えるため
const NEAR = RING_R + 0.025;
export function nearPeg(x, y) {
  let best = null;
  for (const g of PEGS) {
    const d = Math.hypot(x - g.x, y - g.y);
    if (d < NEAR && (!best || d < best.d)) best = { g, d };
  }
  return best;
}
function bounced(x, y) {
  const n = nearPeg(x, y);
  if (!n) return { x, y };
  const ux = n.d > 1e-6 ? (x - n.g.x) / n.d : 0, uy = n.d > 1e-6 ? (y - n.g.y) / n.d : 1;
  return { x: n.g.x + ux * NEAR, y: n.g.y + uy * NEAR };
}

/* ---------- 画面 ---------- */

let ui = null;

function drawRing(ctx, k, x, y, color, { scale = 1, tilt = 1, alpha = 1, lw = 0.016 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  // 濃いふち（黄色など明るい色の輪も、台の色に溶けないように）
  ctx.strokeStyle = 'rgba(40,20,0,.55)';
  ctx.lineWidth = Math.max(3, lw * k * scale + 2);
  ctx.beginPath();
  ctx.ellipse(x * k, y * k, RING_R * k * scale, RING_R * k * scale * tilt, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, lw * k * scale);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.45)';
  ctx.lineWidth = Math.max(1, lw * k * scale * 0.3);
  ctx.beginPath();
  ctx.ellipse(x * k, y * k - lw * k * scale * 0.15, RING_R * k * scale, RING_R * k * scale * tilt, 0, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();
  ctx.restore();
}

function draw() {
  const { s, o } = ui.cur;
  const ctx = ui.ctx;
  const k = ui.scale;
  const font = (px, bold = true) => `${bold ? 'bold ' : ''}${px}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  // 飛んでいる間は、その輪をまだ場に置かない
  const hide = ui.anim ? ui.anim.k : -1;
  // 台（ござ）と、手もとの帯
  ctx.fillStyle = '#7a2e22';
  ctx.fillRect(0, 0, k, k * H);
  ctx.fillStyle = '#e8d4a6';
  ctx.fillRect(0.02 * k, 0.02 * k, 0.96 * k, (HAND_Y - 0.04) * k);
  ctx.strokeStyle = 'rgba(120,80,30,.18)'; ctx.lineWidth = 1;
  for (let y = 0.06; y < HAND_Y - 0.03; y += 0.04) { ctx.beginPath(); ctx.moveTo(0.02 * k, y * k); ctx.lineTo(0.98 * k, y * k); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,.08)';
  ctx.fillRect(0.02 * k, (HAND_Y - 0.02) * k, 0.96 * k, (H - HAND_Y) * k);
  ctx.setLineDash([k * 0.015, k * 0.012]);
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0.04 * k, (HAND_Y - 0.02) * k); ctx.lineTo(0.96 * k, (HAND_Y - 0.02) * k); ctx.stroke();
  ctx.setLineDash([]);
  // 外れた輪（その場に残る）
  for (const [i, [p, x, y]] of s.floor.entries()) {
    if (s.floorK[i] === hide) continue;
    const at = bounced(x / U, y / U);
    drawRing(ctx, k, at.x, at.y, col(p), { tilt: 0.85, alpha: 0.6 });
  }
  // 棒と景品
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  PEGS.forEach((g, i) => {
    const st = s.stacks[i].filter((_, j) => s.stackK[i][j] !== hide);
    const owner = topOf(st);
    // 景品（色の絵文字も fillStyle の透けを受けるので、透けない色にしてから描く）
    ctx.fillStyle = '#000';
    ctx.font = font(Math.round(k * 0.075), false);
    ctx.fillText(g.prize, g.x * k, (g.y - 0.075) * k);
    // 点の札
    ctx.font = font(Math.max(10, Math.round(k * 0.032)));
    const tag = `${g.v}点`;
    const tw = ctx.measureText(tag).width + k * 0.02;
    ctx.fillStyle = owner === null ? 'rgba(60,40,20,.75)' : col(owner);
    ctx.beginPath(); ctx.roundRect?.(g.x * k - tw / 2, (g.y + 0.04) * k, tw, k * 0.042, k * 0.012); if (!ctx.roundRect) ctx.rect(g.x * k - tw / 2, (g.y + 0.04) * k, tw, k * 0.042); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(tag, g.x * k, (g.y + 0.061) * k);
    // かかった輪（古いものから下に。少しずつずらして重なりが見えるように）
    const ringY = (j) => g.y + 0.012 - Math.min(j, 6) * 0.004;
    const fx = ui.fx?.peg === i ? ui.fx : null; // いま止まった輪（横取りなら下の輪を押し下げる・当たった所が光る）
    const ft = fx ? (now() - fx.at) / 350 : 1;
    const glow = countGlow(i); // 決着の数え上げで、いま数えている棒
    st.forEach((p, j) => {
      const top = j === st.length - 1;
      const push = fx?.steal && j === fx.j - 1 && ft < 1 ? Math.sin(Math.PI * ft) * 0.014 : 0;
      if (top && glow) { ctx.save(); ctx.shadowColor = '#fff3a0'; ctx.shadowBlur = k * 0.06 * glow; }
      drawRing(ctx, k, g.x, ringY(j) + push, col(p), { tilt: 0.55, alpha: top ? 1 : 0.6, lw: top ? 0.018 : 0.012, scale: top && glow ? 1 + 0.12 * glow : 1 });
      if (top && glow) ctx.restore();
    });
    // 棒を下りている輪（揺れながら下り、先の輪か台に当たって止まる）
    const a = ui.anim;
    if (a && a.peg === i && now() - a.at >= FLIGHT) {
      const u = clamp((now() - a.at - FLIGHT) / Math.max(1, settleMs()), 0, 1);
      const drop = (1 - (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2)) * 0.035;
      const wob = Math.sin(u * Math.PI * 7) * (1 - u);
      drawRing(ctx, k, g.x + wob * 0.01, ringY(st.length) - drop, col(a.p), { tilt: 0.55 + wob * 0.2, lw: 0.018, scale: 1 + drop * 4 });
    }
    if (fx && ft < 1) { // 当たった所が小さく光る
      ctx.save();
      ctx.globalAlpha = 1 - ft;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(1.5, k * 0.005);
      for (let q = 0; q < 6; q++) {
        const an = (q * Math.PI) / 3 + 0.3, r0 = RING_R * (1.15 + ft * 0.2), r1 = RING_R * (1.4 + ft * 0.45);
        ctx.beginPath();
        ctx.moveTo((g.x + Math.cos(an) * r0) * k, (ringY(fx.j) + Math.sin(an) * r0 * 0.6) * k);
        ctx.lineTo((g.x + Math.cos(an) * r1) * k, (ringY(fx.j) + Math.sin(an) * r1 * 0.6) * k);
        ctx.stroke();
      }
      ctx.restore();
    }
    // 棒（上から見た丸）
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.arc((g.x + 0.006) * k, (g.y + 0.006) * k, 0.016 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a8743d';
    ctx.beginPath(); ctx.arc(g.x * k, g.y * k, 0.015 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d7a868';
    ctx.beginPath(); ctx.arc((g.x - 0.004) * k, (g.y - 0.004) * k, 0.007 * k, 0, Math.PI * 2); ctx.fill();
  });
  // 飛んでいる輪（かかった輪は、棒の上に着いたら上の「棒を下りている輪」で描く）
  if (ui.anim && (now() - ui.anim.at < FLIGHT || ui.anim.peg < 0)) {
    const a = ui.anim;
    const t = clamp((now() - a.at) / FLIGHT, 0, 1);
    const e = 1 - (1 - t) * (1 - t);
    const to = a.res === 'miss' ? bounced(a.x, a.y) : a; // 外れた輪は、場に残る所（弾かれた所）へ飛ばす
    const x = a.sx + (to.x - a.sx) * e, y = START_Y + (to.y - START_Y) * e;
    const h = Math.sin(Math.PI * t);
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.beginPath(); ctx.ellipse(x * k, y * k, RING_R * k, RING_R * k * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    drawRing(ctx, k, x, y - h * 0.12, col(a.p), { scale: 1 + h * 0.5, tilt: 0.35 + 0.5 * Math.abs(Math.cos(t * Math.PI * 3)) });
  }
  // なでている間の輪（手もと）
  const mine = ui.mine && !ui.anim && s.phase === 'play';
  if (mine) drawRing(ctx, k, ui.handX, ui.handY, col(ui.me), { tilt: 0.6 });
  // 文字
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  if (now() - ui.msgAt < 2200 && ui.msg && !ui.anim) {
    ctx.font = font(Math.round(k * 0.055));
    ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = k * 0.01;
    ctx.strokeText(ui.msg, k / 2, 0.58 * k, k * 0.92); ctx.fillText(ui.msg, k / 2, 0.58 * k, k * 0.92);
  } else if (mine && !ui.drag) {
    ctx.font = font(Math.max(11, Math.round(k * 0.034)), false);
    ctx.fillText('輪を押して、前へなでて投げる', k / 2, (H - 0.025) * k, k * 0.9);
  }
}

function loop(token) {
  if (ui !== token || !ui.canvas.isConnected) return;
  if (ui.wrap.clientWidth !== ui.boxW) resize();
  const a = ui.anim;
  if (a && !a.sent && now() - a.at > FLIGHT) {
    a.sent = true;
    if (a.send) ui.cur.o.onMove(a.send); // 手は棒の上に着いた時に送る（下りる間を待たない）。自分の輪の一言は、局面が戻ってきたとき（render）か止まったときに出す
    if (a.peg < 0) { // 外れた輪はここで終わり
      ui.anim = null;
      play('place');
      if (!a.send || ui.lastMsgK === a.k) ui.msgAt = now(); // 自分の輪は、送った手の局面がもう戻っていればここで出す（まだなら render が出す）
    }
  }
  if (ui.anim && ui.anim.peg >= 0 && now() - ui.anim.at > FLIGHT + settleMs()) landed(ui.anim);
  countStep();
  showLine();
  draw();
  requestAnimationFrame(() => loop(token));
}

function resize() {
  if (!ui?.canvas.isConnected) return;
  ui.scale = fitCanvas(ui.canvas, ui.ctx, H, { below: 20, maxW: 420 });
  ui.boxW = ui.wrap.clientWidth;
}
if (typeof window !== 'undefined') window.addEventListener('resize', resize);
// 投げた輪が飛んでいる間に裏へ回ったら、手をその場で送る（戻ってから送ると main.js の fallBehind に捨てられる。ビリヤードの sendNow と同じ）。a.sent は loop が付ける（外れた輪の後片付けがそこにあるため）
function sendNow() {
  const a = ui?.anim;
  if (!a?.send || a.sent || !ui.canvas.isConnected) return;
  const m = a.send;
  a.send = null;
  ui.cur.o.onMove(m);
  if (ui.anim === a && ui.cur.s.k === m.n) a.send = m; // 断られたら、輪が着いたところでもう一度送る
}
if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'hidden') sendNow(); });
if (typeof window !== 'undefined') window.addEventListener?.('pagehide', sendNow);

/* ---------- 点数の札と、止まった・数え上げの演出（2026-12-03 の UI・UX の20回目。先頭のコメント） ---------- */

// 札に出す点: 飛んでいる・下りている輪はまだ数えない。止まったのに局面がまだ戻っていない自分の輪（virt）は数える。横取りの点が飛んでいる間（pending）は、横取りした人に足さない
function chipPts() {
  const { s } = ui.cur;
  if (ui.count) return ui.count.sums.slice();
  const hideK = ui.anim ? ui.anim.k : -1;
  const pts = Array(s.n).fill(0);
  PEGS.forEach((g, i) => {
    const st = s.stacks[i].filter((_, j) => s.stackK[i][j] !== hideK);
    if (ui.virt?.peg === i && s.k <= ui.virt.k) st.push(ui.virt.p);
    const t = topOf(st);
    if (t !== null) pts[t] += g.v;
  });
  if (ui.pending) pts[ui.pending.p] -= ui.pending.v;
  return pts;
}
// 盤の上の行（投げた結果の一言・のこりの本数）も、輪が飛んでいる・下りている間は前のままにする
function showLine() { if (!ui.anim && ui.info.textContent !== ui.line) ui.info.textContent = ui.line; }
function refreshChips(fresh) {
  const { s, o } = ui.cur;
  const fin = pointsOf(s);
  const won = s.phase === 'end' && !ui.count && !ui.countWant && fin.some((v) => v) ? leaders(fin) : [];
  const chips = scoreChips({ ...o, fresh }, chipPts(), { turn: s.phase === 'play' ? turnOf(s) : null, won });
  chips.querySelectorAll('.cc-opp-name').forEach((el, p) => { el.style.borderBottom = `3px solid ${col(p)}`; }); // 輪の色（ダーツ・イライラ棒と同じ印）
  if (ui.chips?.isConnected) {
    chips.scrollLeft = ui.chips.scrollLeft;
    ui.chips.replaceWith(chips);
  }
  ui.chips = chips;
}
const chipOf = (p) => ui.chips?.children[p] ?? null;
const midOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

// かかった輪が止まった
function landed(a) {
  const tok = ui;
  const s = ui.cur.s;
  ui.anim = null;
  play(a.res === 'steal' ? 'hit' : 'chip');
  ui.msgAt = now();
  // この輪より前にかかっていた輪だけ（早送りの CPU が続けて同じ棒にかけると、局面には後の輪も入っている。2026-12-03 の Codex の点検）
  const st = s.stacks[a.peg].filter((_, j) => s.stackK[a.peg][j] < a.k);
  const from = topOf(st);
  const steal = from !== null && from !== a.p;
  ui.fx = { peg: a.peg, j: st.length, at: now(), steal };
  ui.calmAt = now();
  if (s.k <= a.k) ui.virt = { k: a.k, peg: a.peg, p: a.p };
  if (!steal) { refreshChips(true); return; }
  const v = PEGS[a.peg].v;
  ui.pending = { p: a.p, v };
  refreshChips(false);
  const victim = chipOf(from);
  victim?.classList.add('fly-hit');
  if (!victim) { ui.pending = null; refreshChips(true); return; }
  flyText(`${v}点`, midOf(victim), chipOf(a.p), { onLand: () => { if (ui !== tok) return; ui.pending = null; ui.calmAt = now(); refreshChips(true); } });
}

// 決着の数え上げ（最後の輪が止まり、横取りの点が着いてから始める）
function countStep() {
  const c = ui.count;
  if (!c) {
    if (!ui.countWant || ui.anim || ui.pending || now() - ui.calmAt < 700) return; // 最後の輪の「+3」を見せてから数え始める
    const s = ui.cur.s;
    const owner = PEGS.map((_, i) => topOf(s.stacks[i]));
    const order = PEGS.map((_, i) => i).filter((i) => owner[i] !== null).sort((x, y) => PEGS[y].v - PEGS[x].v || x - y);
    if (!order.length) { ui.countWant = false; refreshChips(false); return; }
    ui.count = { at: now() + 250, order, owner, next: 0, landed: 0, sums: Array(s.n).fill(0) };
    refreshChips(false);
    return;
  }
  const tok = ui;
  while (c.next < c.order.length && now() >= c.at + c.next * COUNT_STEP) {
    const i = c.order[c.next++];
    const g = PEGS[i], p = c.owner[i];
    const r = ui.canvas.getBoundingClientRect();
    flyText('+' + g.v, { x: r.left + g.x * ui.scale, y: r.top + (g.y - 0.03) * ui.scale }, chipOf(p), {
      ms: COUNT_FLY,
      onLand: () => {
        if (ui !== tok || ui.count !== c) return;
        c.sums[p] += g.v;
        c.landed++;
        if (c.landed < c.order.length) { refreshChips(true); return; }
        ui.count = null; // 数え終わった: 札は局面の点（同じ値）に戻し、勝った人の札を光らせる
        ui.countWant = false;
        refreshChips(true);
      },
    });
  }
}
// 数え上げで、いま数えている棒の光の強さ（0〜1）
function countGlow(i) {
  const c = ui.count;
  const idx = c ? c.order.indexOf(i) : -1;
  if (idx < 0) return 0;
  const t = (now() - c.at - idx * COUNT_STEP) / (COUNT_STEP + 200);
  return t >= 0 && t <= 1 ? Math.sin(Math.PI * t) : 0;
}

// その投げがどうなるか（かかった・横取り・外れ）
function outcome(s, p, x, y) {
  const i = pegAt(x, y);
  if (i < 0) return { peg: -1, res: 'miss', from: null };
  const before = topOf(s.stacks[i]);
  return { peg: i, res: before !== null && before !== p ? 'steal' : 'ring', from: before };
}

// 投げた結果の一言（全員の画面に出す）
function tossMsg(s, nameP) {
  const x = s.last;
  if (!x) return '';
  if (x.peg < 0) return `${nameP(x.p)}: ${nearPeg(x.x / U, x.y / U) ? 'おしい！' : 'はずれ'}`;
  const v = PEGS[x.peg].v;
  if (x.from !== null && x.from !== x.p) return `${nameP(x.p)}が\u200B${nameP(x.from)}から${v}点を横取り！`;
  return `${nameP(x.p)}: ${v}点の棒にかかった！`;
}

export default {
  id: 'wanage',
  name: '輪投げ',
  icon: '🛟',
  desc: '順番に輪を投げて景品の棒にかける。だれかの輪に重ねてかければ横取り',
  settings: [
    { key: 'rounds', label: '1人の輪の数', desc: '1人が投げる輪の数。多いほど横取りの取り合いが長く続く', def: 5, choices: ROUNDS },
  ],
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 6,

  init(n, seed, { rules = {} } = {}) {
    return {
      n, seed, rules: { rounds: roundsOf(rules) }, k: 0, phase: 'play',
      stacks: PEGS.map(() => []), stackK: PEGS.map(() => []), floor: [], floorK: [], last: null, step: 0,
    };
  },

  turn(s) { return s.phase === 'play' ? turnOf(s) : null; },
  canAct(s, p) { return s.phase === 'play' && turnOf(s) === p; },
  turnHead(s) { return s.phase === 'play' ? `${Math.floor(s.k / s.n) + 1}本目 / ${roundsOf(s.rules)}` : ''; },
  result(s) {
    if (s.phase !== 'end') return null;
    const scores = pointsOf(s);
    if (scores.every((v) => v === 0)) return { winners: [], scores, draw: true };
    return { winners: leaders(scores), scores };
  },
  resultText(res, me, pn) { return res.draw ? '全員0点で引き分け' : winnersText(res.winners, me, pn); },
  sound() { return null; }, // 投げる音・かかる音は輪の動きを見せる中で鳴らす
  turnLag() { const a = ui?.anim; return a ? Math.round(a.at + FLIGHT + (a.peg < 0 ? 0 : settleMs()) - now()) : 0; }, // 「あなたのターン」の音と帯は、前の人の輪が止まってから
  // CPU は前の輪が落ちるのを見せ終わってから投げる
  cpuDelay() { return 1300 + FLIGHT + SETTLE_MS; },
  // CPU だけになったら早送り（main.js）でも、前の輪が落ちるのは見せ終わってから投げる（2026-12-04 の Codex の点検）
  ffDelay() { return 200 + FLIGHT + SETTLE_MS; },

  apply(s0, m) {
    if (!m || m.t !== 'toss' || !this.canAct(s0, m.p) || m.n !== s0.k) return null;
    if (![m.sx, m.x, m.y].every(Number.isInteger)) return null;
    if (m.sx < 0.1 * U || m.sx > 0.9 * U || m.x < 0 || m.x > U || m.y < 0 || m.y > Math.round(H * U)) return null;
    const r = outcome(s0, m.p, m.x, m.y);
    const s = { ...s0, k: s0.k + 1, step: s0.step + 1, stacks: s0.stacks.map((a) => a.slice()), stackK: s0.stackK.map((a) => a.slice()), floor: s0.floor.slice(), floorK: s0.floorK.slice() };
    if (r.peg >= 0) { s.stacks[r.peg].push(m.p); s.stackK[r.peg].push(s0.k); } else { s.floor.push([m.p, m.x, m.y]); s.floorK.push(s0.k); }
    s.last = { p: m.p, k: s0.k, sx: m.sx, x: m.x, y: m.y, peg: r.peg, from: r.from };
    if (s.k >= total(s)) s.phase = 'end';
    return s;
  },

  // CPU: 自分のものでない棒のうち、点 ×（横取りなら1.5倍）× かかりやすさ が大きい棒をねらう。4回に1回は適当な棒。ずれは人より大きめ
  cpu(s, p) {
    if (!this.canAct(s, p)) return null;
    const sx = 0.38 + Math.random() * 0.24;
    const scored = PEGS.map((g, i) => {
      const t = topOf(s.stacks[i]);
      const d = Math.hypot(g.x - sx, START_Y - g.y);
      const ease = clamp(0.75 - d * 0.5, 0.15, 0.6);
      const val = t === p ? 0.2 : g.v * (t === null ? 1 : 1.5);
      return { i, w: val * ease };
    });
    const pick = Math.random() < 0.25 ? scored[Math.floor(Math.random() * scored.length)] : scored.reduce((a, b) => (b.w > a.w ? b : a));
    const g = PEGS[pick.i];
    const dx = g.x - sx, dy = START_Y - g.y;
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5; // 散らばりが 1 の山なりの乱数
    const ang = clamp(Math.atan2(dx, dy) + gauss() * CPU_ANG, -MAX_ANGLE, MAX_ANGLE);
    const dist = Math.hypot(dx, dy) * (1 + gauss() * CPU_DIST);
    const at = landing(sx, ang, dist);
    return { t: 'toss', n: s.k, sx: Math.round(sx * U), x: at.x, y: at.y };
  },

  render(root, s, o) {
    const me = meOf(o);
    const nameP = (p) => (p === me ? 'あなた' : o.names[p]);
    const res = this.result(s);
    const myTurn = me !== null && o.canMove && this.canAct(s, me);
    const left = me !== null ? roundsOf(s.rules) - thrownBy(s, me) : 0;
    const line = s.phase === 'end' ? '' : `${tossMsg(s, nameP)}${s.last ? '　' : ''}${me !== null ? `のこり ${left} 本` : ''}`;
    // 鍵に自分の席を入れない: 輪が飛んでいる最中に空いた席へ入ったとき盤を作り直すと、輪が消えて、点と次の番がほかの人より先に見える（2027-01-02。点の字が飛んでいる途中の覚えも ui が持つので、作り直して写すより残す）
    const key = s.seed;
    const fresh = !(ui?.key === key && root.contains(ui.canvas)) || (ui.me !== me && !!ui.anim?.send); // 自分の投げた輪が飛んでいる間に席が替わったら、その輪は残さない
    if (fresh) {
      root.innerHTML = '';
      root.className = 'board ac wn';
      const wrap = document.createElement('div');
      wrap.className = 'ac-field';
      const canvas = document.createElement('canvas');
      canvas.className = 'ac-canvas';
      wrap.append(canvas);
      const chips = document.createElement('div'); // 下の refreshChips で差し替える
      const info = document.createElement('p');
      info.className = 'cc-log wn-info';
      root.append(chips, info, wrap);
      ui = { key, canvas, ctx: canvas.getContext('2d'), chips, info, line, wrap, me, cur: { s, o }, scale: 300, anim: null, msg: '', msgAt: -1e9, shown: s.k, handX: 0.5, handY: START_Y, drag: null,
        fx: null, virt: null, pending: null, count: null, countWant: false, counted: false, calmAt: -1e9,
        lastMsgK: s.last?.k ?? -1 }; // 盤を作った時（待合室から戻った・読み込み直した）の最後の投げは、見ていない手なので一言を出さない（room.md。2026-12-03 の Codex の点検）
      resize();
      hook(canvas);
      loop(ui);
    } else {
      if (ui.me !== me) Object.assign(ui, { me, drag: null, boxW: -1 }); // boxW: 「観戦中です…」の行が消えて場所が空くので、次のこまで大きさを測り直す
      ui.cur = { s, o };
      ui.line = line;
    }
    // ほかの人（CPU を含む）が投げた輪: 飛ぶ様子を見せてから場に置く
    if (s.k > ui.shown) {
      ui.shown = s.k;
      const x = s.last;
      if (x && x.k === s.k - 1 && !fresh) {
        if (ui.anim?.peg >= 0) landed(ui.anim); // 前の輪がまだ下りている間に次の輪が来たら、前の輪はすぐ止める
        ui.anim = { k: x.k, p: x.p, sx: x.sx / U, x: x.x / U, y: x.y / U, at: now(), res: x.peg < 0 ? 'miss' : x.from !== null && x.from !== x.p ? 'steal' : 'ring', peg: x.peg, send: null };
        play('draw');
      }
    }
    if (s.last && (ui.lastMsgK ?? -1) < s.last.k) {
      ui.lastMsgK = s.last.k;
      ui.msg = tossMsg(s, nameP);
      if (!ui.anim) ui.msgAt = now();
    }
    // 決着の数え上げ: 新しく届いた手で決着したときだけ。判子と勝ち負けの音は数え終わるまで待たせる（main.js が盤の中の data-end-hold を見る）
    if (res && o.fresh && !ui.counted && !quiet()) {
      ui.counted = true;
      ui.countWant = true;
      const left = ui.anim ? Math.max(0, FLIGHT + settleMs() - (now() - ui.anim.at)) : 0;
      const pegs = PEGS.filter((_, i) => s.stacks[i].length).length;
      ui.wrap.dataset.endHold = String(Math.round(left + 700 + 700 + 250 +pegs * COUNT_STEP + COUNT_FLY + 200));
    }
    refreshChips(o.fresh);
    showLine();
    ui.mine = myTurn;
  },
};

// 押す・なでる・離す（ボウリングと同じ。離す前の0.1秒の指の動きで向きと速さが決まる）
function hook(canvas) {
  const reset = () => { ui.handX = 0.5; ui.handY = START_Y; };
  const ready = () => ui.mine && !ui.anim && ui.cur.s.phase === 'play';
  canvas.addEventListener('pointerdown', (e) => {
    if (ui.drag || !ready()) return;
    const b = toBoard(canvas, e);
    if (b.y < HAND_Y - 0.05) return; // 手もとの辺りだけで押せる
    ui.drag = { id: e.pointerId, pts: [{ t: now(), x: b.x, y: b.y }] };
    ui.handX = clamp(b.x, 0.1, 0.9);
    ui.handY = START_Y;
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れていたとき */ }
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (ui.drag?.id !== e.pointerId) return;
    const b = toBoard(canvas, e);
    const t = now();
    ui.drag.pts.push({ t, x: b.x, y: b.y });
    ui.drag.pts = ui.drag.pts.filter((q) => t - q.t < 150);
    ui.handX = clamp(b.x, 0.1, 0.9);
    ui.handY = clamp(b.y, HAND_Y + 0.02, START_Y + 0.08);
    e.preventDefault();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (ui.drag?.id !== e.pointerId) return;
    const t = now();
    const b = toBoard(canvas, e);
    ui.drag.pts.push({ t, x: b.x, y: b.y });
    const pts = ui.drag.pts.filter((q) => t - q.t <= 100);
    ui.drag = null;
    const sx = clamp(b.x, 0.1, 0.9); // 離した時の横の位置（先頭の決まり。前は最後に動かした時の位置だった。2026-12-04 の Codex の点検）
    reset();
    if (pts.length < 2 || !ready()) return;
    const a = pts[0], z = pts[pts.length - 1];
    const dtv = Math.max(0.016, (z.t - a.t) / 1000);
    const vx = (z.x - a.x) / dtv, vy = (z.y - a.y) / dtv;
    const sp = Math.hypot(vx, vy);
    if (vy > -0.4 || sp < 0.5) return; // ゆっくりすぎる・下へなでた
    const ang = clamp(Math.atan2(vx, -vy), -MAX_ANGLE, MAX_ANGLE) + ((Math.random() * 2 - 1) * 1.5 * Math.PI) / 180;
    const dist = distOf(sp) * (1 + (Math.random() * 2 - 1) * 0.04);
    const s = ui.cur.s;
    const isx = Math.round(sx * U);
    const at = landing(isx / U, ang, dist);
    const r = outcome(s, ui.me, at.x, at.y);
    ui.anim = { k: s.k, p: ui.me, sx: isx / U, x: at.x / U, y: at.y / U, at: now(), res: r.res, peg: r.peg, send:{ t: 'toss', n: s.k, sx: isx, x: at.x, y: at.y } };
    ui.shown = s.k + 1; // 自分の投げた輪は飛ばし直さない
    play('draw');
  });
  canvas.addEventListener('pointercancel', () => { ui.drag = null; reset(); });
}
