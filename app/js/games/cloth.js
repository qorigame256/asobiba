// テーブルクロス引き。1人ずつ、テーブルクロスの端を一気に引き、上の物が残った点で勝負。2〜6人・足りない分は CPU（弱め）。
// 2026-12-04 本人の決定（Claude が出した「宴会・お座敷の遊び × 1人ずつ挑戦を見守る」の案から本人が選んだ。分かれ目は Claude の問いに本人が答えた）:
//   - 指（PC はマウス）でクロスの端を押して手前へなでて引く。なでた速さが引く速さ、なでた向きが引く向き（輪投げ・ボウリングと同じ操作）。
//   - 並べ方は決まった形で、全員が同じ形に挑戦する（本人の直し）。
//   - 1人3回。回ごとに決まった形が変わり、だんだん豪華になる（同じ回は全員同じ形）。3回の合計点の多い人の勝ち。
// Claude の判断:
//   - 物の種類ごとの点: お皿2・お茶わん2・コップ3・急須3・ろうそく3・花びん5・ケーキ5。3回の満点は 8・17・28（合計53）。
//   - 動きの作り（simulate）: クロスがその物の下を抜けるまでの間、すべり（mu）で物が引く向きへ引きずられ、抜けたあとは台の上をすべって止まる。
//     ゆっくり引くほど長く引きずられて動き、台から出たら落ちて割れる（0点）。クロスより速く動くことはないので、遅すぎると物がクロスごと動く。
//     引く向きがまっすぐからずれるほど、クロスがよじれて引きずる力が強くなる（twist）。
//     背の高い物（コップ・急須・ろうそく・花びん）は、引きずられた速さが tip を超えると倒れる（0点。台の上には残る）。
//     速すぎる引き（SNAP を超える）は、クロスが波打って背の高い物が倒れやすくなる（低い物には効かない）。速いほど良いだけにしないため。
//   - すべりと倒れやすさは、引いた人の端末で物ごとに少しぶらす（すべり ±25%・倒れやすさ ±10%）。ぶれたあとの「物ごとの止まった所と、残った・倒れた・落ちた」を手として送る
//     （輪投げ・ボウリングと同じく、端末どうしで結果が食い違わないように。apply は送られた結果から点を数えるだけ）。
//   - 引く順は1周ごとに1人ずつずらす（輪投げと同じ）。1周が1回目（全員が同じ形）。
//   - 見守る: 引く人がクロスをつかんだら、ほかの人の画面にも手と「○○がクロスをつかんだ…」を出す（押したときに stream で送る。1秒に1回まで。見た目だけ）。
//   - 結果の一言のあとに、引いた速さと向き（「速さ 4.8・右へ 3°」）を出す（どう引けばよいかを見ている人も覚えられるように）。
//   - CPU は速さ 3.2〜5.6 の間・向きのずれ 6° ほどで引く（弱め。実測は tools/probes/cloth-sim.mjs）。
// 手: { p, t: 'pull', n: 何回目（全員の通し。0 から）, sp: 速さ ×100（整数）, a: 向き（ミリラジアン。右が＋）, res: [[x, y, 状態], …] }
//   res は、その回の並べ方の順に、物の止まった所（台の横幅を 10000 とした整数）と状態（0 残った・1 倒れた・2 落ちた）。
//   n が局面の引いた数と同じときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。

import { scoreChips, leaders, winnersText } from './party.js';
import { fitCanvas, toBoard, clamp } from './action.js';
import { play } from '../sound.js';
import { flyText } from './util.js';

export const H = 1.3; // 場の縦の長さ（横幅 1 に対して）
export const TX0 = 0.06, TX1 = 0.94, TY0 = 0.1, TY1 = 0.86; // 台の上の面（ここから出たら落ちる）
const FLAP = 0.2; // 台の手前に垂れたクロスの長さ（ここを押して引く）
const U = 10000;
export const ROUNDS = 3;
const G = 16; // すべりの強さの元（台の横幅 / 秒²）
const SNAP = 6.2; // これより速く引くと、背の高い物が倒れやすくなる
const MAX_SP = 9; // 引く速さの上限（PC のマウスで速く払いすぎても、これより速くならない）
const MAX_ANG = (40 * Math.PI) / 180;

// 物の種類: 絵・点・すべり（大きいほど引きずられる）・背の高い物は倒れる速さ・大きさ
export const KINDS = {
  plate: { e: '🍽️', name: 'お皿', v: 2, mu: 0.3, r: 0.075 },
  bowl: { e: '🍚', name: 'お茶わん', v: 2, mu: 0.36, r: 0.06 },
  cup: { e: '🥛', name: 'コップ', v: 3, mu: 0.34, tip: 0.55, r: 0.05 },
  pot: { e: '🫖', name: '急須', v: 3, mu: 0.4, tip: 0.65, r: 0.065 },
  candle: { e: '🕯️', name: 'ろうそく', v: 3, mu: 0.3, tip: 0.45, r: 0.045 },
  vase: { e: '🏺', name: '花びん', v: 5, mu: 0.42, tip: 0.5, r: 0.065 },
  cake: { e: '🎂', name: 'ケーキ', v: 5, mu: 0.5, r: 0.09 },
};
// 回ごとの並べ方（全員同じ）。だんだん豪華に
export const LAYOUTS = [
  [['plate', 0.3, 0.35], ['plate', 0.7, 0.35], ['plate', 0.5, 0.62], ['bowl', 0.5, 0.3]],
  [['plate', 0.25, 0.3], ['plate', 0.75, 0.3], ['bowl', 0.38, 0.55], ['bowl', 0.62, 0.55], ['cup', 0.2, 0.6], ['cup', 0.8, 0.6], ['pot', 0.5, 0.25]],
  [['cake', 0.5, 0.42], ['vase', 0.5, 0.18], ['candle', 0.3, 0.3], ['candle', 0.7, 0.3], ['plate', 0.22, 0.58], ['plate', 0.78, 0.58], ['cup', 0.36, 0.7], ['cup', 0.64, 0.7], ['bowl', 0.5, 0.72]],
].map((l) => l.map(([kind, x, y]) => ({ kind, x, y })));
export const maxOf = (r) => LAYOUTS[r].reduce((a, it) => a + KINDS[it.kind].v, 0);

// 引いた結果を作る（引いた人の端末と CPU だけが使う。rnd は 0〜1 の乱数を返す関数。ぶれを入れないときは () => 0.5）
// sp: 速さ（台の横幅 / 秒）、ang: 向き（ラジアン。0 がまっすぐ手前、右が＋）
export function simulate(round, sp, ang, rnd = Math.random) {
  const v0 = clamp(sp, 0.3, MAX_SP);
  const along = Math.max(0.15, v0 * Math.cos(ang)); // クロスが手前へ抜ける速さ
  const twist = 1 + 6 * Math.abs(Math.sin(ang));
  const snap = Math.max(0, v0 - SNAP);
  return LAYOUTS[round].map((it) => {
    const k = KINDS[it.kind];
    const af = k.mu * G * (1 + (rnd() * 2 - 1) * 0.25);
    const pull = af * twist;
    const c = it.y - TY0 + k.r; // クロスの奥の端がこの物の下を抜けるまでに進む長さ
    const t = c / along;
    let v = pull * t, d;
    if (v >= v0) { v = v0; d = (TY1 - it.y) / Math.max(0.3, Math.cos(ang)) + 0.08; } // クロスより速くは動かない: クロスに乗ったまま手前のふちまで持っていかれて落ちる
    else d = 0.5 * pull * t * t + (v * v) / (2 * af);
    const x = it.x + d * Math.sin(ang), y = it.y + d * Math.cos(ang);
    let st = 0;
    if (x < TX0 || x > TX1 || y > TY1) st = 2;
    else if (k.tip && (v > k.tip * (1 + (rnd() * 2 - 1) * 0.1) || rnd() < snap * 0.35)) st = 1;
    return [Math.round(x * U), Math.round(y * U), st];
  });
}
export const pointsOfRes = (round, res) => res.reduce((a, r, i) => a + (r[2] === 0 ? KINDS[LAYOUTS[round][i].kind].v : 0), 0);

const total = (s) => ROUNDS * s.n;
export const roundOf = (s) => Math.min(ROUNDS - 1, Math.floor(s.k / s.n));
export const turnOf = (s) => (Math.floor(s.k / s.n) + (s.k % s.n)) % s.n;
const meOf = (o) => (o.me >= 0 && !o.watching ? o.me : null);
const now = () => performance.now();
const quiet = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// 見せる時間（ms）。引いてからの動きは「見せる時刻」（スローの間はゆっくり進む。warp）で数える
const pullMs = (sp) => clamp(1000 / Math.max(0.5, sp), 130, 700); // クロスが抜けるまで
const GRAB_GAP_MS = 1000; // 「クロスをつかんだ」の知らせを送り直さない間（押して離すのを続けても、送る数の上限に届かないように）
const SLIDE_MS = 450; // 物が止まるまで（クロスが抜けたあと）
const FALL_MS = 380; // 台から落ちて割れるまで
const COUNT_STEP = 170; // 数え上げ: 1つずつ「+点」を浮かべる間
const COUNT_WAIT = 360; // 浮かんでから札へ飛び立つまで
const COUNT_FLY = 600; // 札へ飛ぶ長さ
const SHOW_MS = 900; // 数え終わってから次の人の並べ直しまで
const calmOf = (sp) => pullMs(sp) + SLIDE_MS + FALL_MS; // 物がすべて止まった時刻
const countAtOf = (sp) => calmOf(sp) + 100;
const countEndOf = (sp, n) => countAtOf(sp) + n * COUNT_STEP + COUNT_WAIT + COUNT_FLY;
const animMs = (sp, n) => countEndOf(sp, n) + SHOW_MS;

// 抜ける瞬間のスロー（2026-12-04 の UI・UX の22回目。party-games.md）: クロスが物の下を抜ける間（引く時間の 20〜95%）だけ、実の時間を SLOW_REAL ほどに引きのばす。
// 速く引いたほど強くゆっくりになる（2〜6倍）。見せる時刻 τ と実の時刻 t の行き来が warp・realOf。動きを減らす設定ではスローにしない
const SLOW_REAL = 900;
function slowOf(sp) {
  if (quiet()) return { a: 0, b: 0, f: 1 };
  const pm = pullMs(sp), a = pm * 0.2, b = pm * 0.95;
  return { a, b, f: clamp(SLOW_REAL / (b - a), 2, 6) };
}
const slowExtra = (w) => (w.b - w.a) * (w.f - 1);
function warp(w, t) {
  if (t < w.a) return t;
  if (t < w.a + (w.b - w.a) * w.f) return w.a + (t - w.a) / w.f;
  return t - slowExtra(w);
}
function realOf(w, tau) {
  if (tau < w.a) return tau;
  if (tau < w.b) return w.a + (tau - w.a) * w.f;
  return tau + slowExtra(w);
}
// 回が変わったときに、手が次の並べ方を1つずつ置く（同じく22回目）
const SETUP_OUT = 420; // 前の回の物が持ち上がって消えるまで
const PLACE_STEP = 210; // 1つ置くごとの間
const PLACE_HAND = 200; // 手が置く所まで来る長さ
const setupMs = (round) => SETUP_OUT + LAYOUTS[round].length * PLACE_STEP + PLACE_HAND + 250;
// 数える順（奥から）
const countOrder = (round) => LAYOUTS[round].map((it, i) => i).sort((p, q) => LAYOUTS[round][p].y - LAYOUTS[round][q].y || LAYOUTS[round][p].x - LAYOUTS[round][q].x);
// 結果の物の見える場所（落ちた物は割れた所）
function spotOf(r) {
  const fx = r[0] / U, fy = r[1] / U;
  return r[2] === 2 ? { x: clamp(fx, TX0 - 0.02, TX1 + 0.02), y: Math.min(fy, TY1 + 0.08) } : { x: fx, y: fy };
}

function angText(a) {
  const deg = Math.round((a * 180) / Math.PI);
  return deg === 0 ? 'まっすぐ' : `${deg > 0 ? '右' : '左'}へ ${Math.abs(deg)}°`;
}
function pullMsg(s, nameP) {
  const x = s.last;
  if (!x) return '';
  const pts = pointsOfRes(x.round, x.res), max = maxOf(x.round);
  const fell = x.res.filter((r) => r[2] === 2).length, fallen = x.res.filter((r) => r[2] === 1).length;
  const how = pts === max ? 'パーフェクト！' : pts === 0 ? '大惨事…' : [fell ? `${fell}つ割れた` : '', fallen ? `${fallen}つ倒れた` : ''].filter(Boolean).join('・');
  return `${nameP(x.p)}: ${pts}点 / ${max}点　${how}`;
}

/* ---------- 画面 ---------- */

let ui = null;

function gingham(ctx, x, y, w, h, k) {
  ctx.fillStyle = '#fbf8f2';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(200,40,50,.28)';
  const step = 0.06 * k;
  for (let i = 0; x + i * step < x + w; i += 2) ctx.fillRect(x + i * step, y, step, h);
  for (let j = 0; y + j * step < y + h; j += 2) ctx.fillRect(x, y + j * step, w, step);
}

function drawItem(ctx, k, it, x, y, { rot = 0, scale = 1, alpha = 1 } = {}) {
  const kind = KINDS[it.kind];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x * k, y * k);
  // 影
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath(); ctx.ellipse(0.008 * k, kind.r * 0.55 * k, kind.r * 0.9 * k * scale, kind.r * 0.35 * k * scale, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(rot);
  ctx.fillStyle = '#000';
  ctx.font = `${Math.round(kind.r * 2.1 * k * scale)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(kind.e, 0, 0);
  ctx.restore();
}

function draw() {
  const { s, o } = ui.cur;
  const ctx = ui.ctx, k = ui.scale;
  const font = (px, bold = true) => `${bold ? 'bold ' : ''}${px}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  const a = ui.anim;
  const real = a ? now() - a.at : 0;
  const t = a ? warp(a.slow, real) : 0; // 見せる時刻（スローの間はゆっくり進む）
  // スローの間は、上下に黒い帯を出し、台のまん中へ少し寄る（入りは 150ms、出は 250ms でなめらかに）
  let sl = 0;
  if (a && a.slow.f > 1) {
    const s0 = a.slow.a, s1 = a.slow.a + (a.slow.b - a.slow.a) * a.slow.f;
    sl = real < s0 ? 0 : real < s0 + 150 ? (real - s0) / 150 : real < s1 ? 1 : clamp(1 - (real - s1) / 250, 0, 1);
    sl = sl * sl * (3 - 2 * sl);
  }
  ctx.save();
  if (sl > 0) {
    const z = 1 + 0.07 * sl, cx = 0.5 * k, cy = ((TY0 + TY1) / 2) * k;
    ctx.translate(cx, cy); ctx.scale(z, z); ctx.translate(-cx, -cy);
  }
  // 床（たたみ）
  ctx.fillStyle = '#cdbf86';
  ctx.fillRect(0, 0, k, k * H);
  ctx.strokeStyle = 'rgba(90,80,30,.18)'; ctx.lineWidth = 1;
  for (let y = 0.02; y < H; y += 0.025) { ctx.beginPath(); ctx.moveTo(0, y * k); ctx.lineTo(k, y * k); ctx.stroke(); }
  // 台
  ctx.fillStyle = '#5a3418';
  ctx.fillRect((TX0 - 0.03) * k, (TY0 - 0.03) * k, (TX1 - TX0 + 0.06) * k, (TY1 - TY0 + 0.06) * k);
  ctx.fillStyle = '#7b4a26';
  ctx.fillRect((TX0 - 0.02) * k, (TY0 - 0.02) * k, (TX1 - TX0 + 0.04) * k, (TY1 - TY0 + 0.04) * k);
  // クロス（引いている間は、引いた向きへ抜けていく）
  let off = 0, ang = 0;
  if (a) {
    const u = clamp(t / pullMs(a.sp), 0, 1);
    off = u * u * 1.5; ang = a.ang;
  }
  if (!a || off < 1.45) {
    ctx.save();
    ctx.translate(Math.sin(ang) * off * k, Math.cos(ang) * off * k);
    const cx = 0.5 * k, cy = TY1 * k;
    ctx.translate(cx, cy); ctx.rotate(-ang * off * 0.3); ctx.translate(-cx, -cy);
    gingham(ctx, (TX0 - 0.015) * k, (TY0 - 0.015) * k, (TX1 - TX0 + 0.03) * k, (TY1 - TY0 + 0.015 + FLAP) * k, k);
    ctx.strokeStyle = 'rgba(150,30,40,.5)'; ctx.lineWidth = 2;
    ctx.strokeRect((TX0 - 0.015) * k, (TY0 - 0.015) * k, (TX1 - TX0 + 0.03) * k, (TY1 - TY0 + 0.015 + FLAP) * k);
    // 台の手前のふちから垂れている所（影）
    ctx.fillStyle = 'rgba(0,0,0,.1)';
    ctx.fillRect((TX0 - 0.015) * k, (TY1 + 0.02) * k, (TX1 - TX0 + 0.03) * k, 0.03 * k);
    ctx.restore();
  }
  // 物
  const round = a ? a.round : roundOf(s);
  if (!a && ui.setup) drawSetup(ctx, k);
  else LAYOUTS[round].forEach((it, i) => {
    if (!a || a.res.length !== LAYOUTS[round].length) { drawItem(ctx, k, it, it.x, it.y); return; }
    const [rx, ry, st] = a.res[i];
    const fx = rx / U, fy = ry / U;
    const pm = pullMs(a.sp);
    const u = clamp(t / (pm + SLIDE_MS), 0, 1);
    const e = 1 - (1 - u) ** 3;
    let x = it.x + (fx - it.x) * e, y = it.y + (fy - it.y) * e;
    if (st === 2) {
      // 台のふちまで動いてから落ちる
      const f = clamp((t - pm - SLIDE_MS * 0.6) / FALL_MS, 0, 1);
      if (f >= 1) { if (t - pm - SLIDE_MS * 0.6 - FALL_MS < 500) shards(ctx, k, fx, fy, (t - pm - SLIDE_MS * 0.6 - FALL_MS) / 500, i === a.res.findIndex((q) => q[2] === 2)); return; }
      x = it.x + (fx - it.x) * Math.min(e, 1); y = it.y + (fy - it.y) * Math.min(e, 1) + f * f * 0.12;
      drawItem(ctx, k, it, x, y, { rot: f * 2.4 * (fx < 0.5 ? -1 : 1), scale: 1 - f * 0.35, alpha: 1 - f * 0.3 });
      return;
    }
    // 背の高い物は、クロスが抜ける間ぐらぐら揺れる（倒れる物も、倒れ始めるまでは同じに揺れる）
    const wob = KINDS[it.kind].tip ? Math.sin(t / 45) * Math.max(0, 1 - (t - pm) / 600) * 0.12 : 0;
    const fall = st === 1 ? clamp((t - pm - SLIDE_MS * 0.4) / 260, 0, 1) : 0;
    drawItem(ctx, k, it, x, y, { rot: wob * (1 - fall) + fall * 1.45 * (fx >= it.x ? 1 : -1) });
  });
  if (a) drawCount(ctx, k, a, t);
  ctx.restore();
  if (sl > 0) {
    ctx.fillStyle = 'rgba(15,12,10,.88)';
    const bh = 0.07 * k * sl;
    ctx.fillRect(0, 0, k, bh); ctx.fillRect(0, k * H - bh, k, bh);
  }
  // 手（つかんでいる・ほかの人がつかんだ）
  const hand = ui.drag ? { x: ui.handX, y: ui.handY } : !a && ui.grab && now() - ui.grab.at < 4000 ? { x: 0.5, y: TY1 + FLAP * 0.6 } : null;
  if (hand) {
    ctx.font = `${Math.round(0.09 * k)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#000';
    ctx.fillText('✋', hand.x * k, hand.y * k);
  }
  // 文字
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const say = (text, y, px) => {
    ctx.font = font(px);
    ctx.lineWidth = k * 0.012; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.fillStyle = '#fff';
    ctx.strokeText(text, k / 2, y * k, k * 0.94); ctx.fillText(text, k / 2, y * k, k * 0.94);
  };
  if (a && t > countEndOf(a.sp, a.res.length) - 300) { // 一言（合計の点）は数え終わってから。先に出すと数え上げの前に合計が分かってしまう
    say(a.msg, 0.07, Math.round(k * 0.045)); // 台の上の物に重ならないように、台の奥のふちの上に出す
    ctx.font = font(Math.max(11, Math.round(k * 0.034)), false);
    ctx.fillStyle = '#3a2a10';
    ctx.fillText(a.how, k / 2, (H - 0.03) * k, k * 0.9);
  } else if (!a && ui.grab && now() - ui.grab.at < 4000) {
    say(`${ui.grab.name}がクロスをつかんだ…`, 0.06, Math.round(k * 0.04));
  } else if (!a) {
    ctx.font = font(Math.max(11, Math.round(k * 0.034)));
    ctx.fillStyle = '#3a2a10';
    const mine = ui.mine && s.phase === 'play';
    ctx.fillText(mine && !ui.drag ? 'クロスのはしを押して、手前へ一気に引く' : s.phase === 'play' ? `${roundOf(s) + 1}回目（全員この形）　満点 ${maxOf(roundOf(s))}点` : '', k / 2, (H - 0.03) * k, k * 0.9);
  }
}

function shards(ctx, k, x, y, u, label) { // label: 「ガシャン」の字を出すのは、割れた物のうち最初の1つだけ（重なって読めなくなるため）
  const cx = clamp(x, TX0 - 0.02, TX1 + 0.02), cy = Math.min(y, TY1 + 0.08);
  ctx.save();
  ctx.globalAlpha = 1 - u;
  ctx.fillStyle = '#f4f0e6'; ctx.strokeStyle = 'rgba(80,60,40,.6)'; ctx.lineWidth = 1;
  for (let q = 0; q < 7; q++) {
    const an = q * 0.9 + 0.4, r = (0.02 + u * 0.07) * (1 + (q % 3) * 0.3);
    const px = (cx + Math.cos(an) * r) * k, py = (cy + Math.sin(an) * r * 0.6) * k;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 0.012 * k, py + 0.004 * k); ctx.lineTo(px + 0.004 * k, py + 0.012 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.font = `bold ${Math.round(0.05 * k)}px sans-serif`;
  ctx.fillStyle = '#c0392b'; ctx.textAlign = 'center';
  if (label) ctx.fillText('ガシャン', cx * k, (cy - 0.04 - u * 0.03) * k);
  ctx.restore();
}

function loop(token) {
  if (ui !== token || !ui.canvas.isConnected) return;
  if (ui.wrap.clientWidth !== ui.boxW) resize();
  const a = ui.anim;
  if (a) {
    const t = warp(a.slow, now() - a.at), pm = pullMs(a.sp);
    if (!a.broke && t > pm + SLIDE_MS * 0.6 + FALL_MS) {
      a.broke = true;
      if (a.res.some((r) => r[2] === 2)) play('smack');
    }
    if (!a.settled && t > pm + SLIDE_MS) {
      a.settled = true;
      if (a.res.some((r) => r[2] === 1)) play('wall');
    }
    countFly(a, t);
    if (!a.scored && t > countEndOf(a.sp, a.res.length)) {
      a.scored = true;
      if (a.pts === a.max) play('correct');
      refreshChips(false);
    }
    if (t > animMs(a.sp, a.res.length)) { ui.anim = null; ui.lastRes = { round: a.round, res: a.res }; refreshChips(false); }
  }
  // 回が変わった: 手が次の並べ方を置く（盤を作り直したときは、いまの回から。動きを減らす設定では置かずにすぐ出す）
  if (!ui.anim) {
    const r = roundOf(ui.cur.s);
    if (ui.layRound !== r) {
      if (!quiet()) ui.setup = { at: now(), round: r, from: ui.lastRes?.round === ui.layRound ? ui.lastRes : null };
      ui.layRound = r;
    }
    if (ui.setup && now() - ui.setup.at > setupMs(ui.setup.round)) ui.setup = null;
  }
  draw();
  requestAnimationFrame(() => loop(token));
}

function resize() {
  if (!ui?.canvas.isConnected) return;
  ui.scale = fitCanvas(ui.canvas, ui.ctx, H, { below: 20, maxW: 420 });
  ui.boxW = ui.wrap.clientWidth;
}
if (typeof window !== 'undefined') window.addEventListener('resize', resize);

// 点数の札: 見せている引きの点は、数え上げで札に着いた分（got）だけ足す
function refreshChips(fresh) {
  const { s, o } = ui.cur;
  const pts = s.scores.slice();
  const a = ui.anim;
  if (a && pts[a.p] !== undefined) {
    if (s.k > a.k) pts[a.p] -= a.pts; // 局面にもう入っている引きは、いったん引く（自分の引きは、局面が戻るまで入っていない）
    pts[a.p] += a.scored ? a.pts : a.got;
  }
  const won = s.phase === 'end' && !a && s.scores.some((v) => v) ? leaders(s.scores) : [];
  const chips = scoreChips({ ...o, fresh }, pts, { turn: s.phase === 'play' && !a ? turnOf(s) : null, won });
  if (ui.chips?.isConnected) { chips.scrollLeft = ui.chips.scrollLeft; ui.chips.replaceWith(chips); }
  ui.chips = chips;
}

function startAnim(x, nameP) {
  ui.anim = {
    p: x.p, k: x.k, round: x.round, sp: x.sp / 100, ang: x.a / 1000, res: x.res, at: now(),
    pts: pointsOfRes(x.round, x.res), max: maxOf(x.round),
    msg: '', how: `速さ ${(x.sp / 100).toFixed(1)}・${angText(x.a / 1000)}`,
    slow: slowOf(x.sp / 100), order: countOrder(x.round), flown: 0, got: 0,
  };
  ui.anim.msg = pullMsg({ last: x }, nameP);
  ui.grab = null;
  ui.setup = null;
  ui.layRound = x.round;
  play('draw');
}

// 数え上げ（2026-12-04 の UI・UX の22回目。party-games.md）: 物が止まったら、奥の物から1つずつ上に「+点」（倒れた・割れた物は灰色の「0」）を浮かべ、
// COUNT_WAIT たったら「+点」が引いた人の点数の札へ飛ぶ（flyText）。札は着いた分だけ増える（refreshChips の got）。「0」は数え終わるまで残して消す
function drawCount(ctx, k, a, t) {
  const c0 = countAtOf(a.sp), end = countEndOf(a.sp, a.res.length);
  if (t < c0 || t > end + SHOW_MS * 0.5) return;
  a.order.forEach((i, j) => {
    const at = c0 + j * COUNT_STEP;
    if (t < at) return;
    const v = a.res[i][2] === 0 ? KINDS[LAYOUTS[a.round][i].kind].v : 0;
    if (v && t >= at + COUNT_WAIT) return; // もう札へ飛んだ
    const sp = spotOf(a.res[i]);
    const u = clamp((t - at) / 200, 0, 1);
    const pop = 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2; // 少し行き過ぎて戻る
    const fade = v ? 1 : clamp(1 - (t - end) / (SHOW_MS * 0.5), 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(sp.x * k, (sp.y - KINDS[LAYOUTS[a.round][i].kind].r - 0.035) * k);
    ctx.scale(pop, pop);
    ctx.font = `bold ${Math.round(0.062 * k)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = k * 0.014; ctx.strokeStyle = '#fffdf8';
    ctx.strokeText(v ? `+${v}` : '0', 0, 0);
    ctx.fillStyle = v ? '#d9643a' : '#8a8278';
    ctx.fillText(v ? `+${v}` : '0', 0, 0);
    ctx.restore();
  });
}
function countFly(a, t) {
  const c0 = countAtOf(a.sp);
  while (a.flown < a.order.length && t >= c0 + a.flown * COUNT_STEP + COUNT_WAIT) {
    const i = a.order[a.flown++];
    if (a.res[i][2] !== 0) continue;
    const v = KINDS[LAYOUTS[a.round][i].kind].v;
    const sp = spotOf(a.res[i]);
    const r = ui.canvas.getBoundingClientRect();
    const tok = ui;
    flyText(`+${v}`, { x: r.left + sp.x * ui.scale, y: r.top + (sp.y - KINDS[LAYOUTS[a.round][i].kind].r - 0.035) * ui.scale }, ui.chips?.children[a.p] ?? null, {
      ms: COUNT_FLY,
      onLand: () => { if (ui !== tok || ui.anim !== a) return; a.got += v; refreshChips(true); },
    });
  }
}

// 回が変わった（2026-12-04 の UI・UX の22回目）: 前の回の物（最後に引いた人の結果のまま）が持ち上がって消え、手が次の並べ方を1つずつ置く。
// 前の回の並べ方に無かった種類の物は、置いたときに1回だけきらっと光る（✨）
function drawSetup(ctx, k) {
  const su = ui.setup, t = now() - su.at;
  if (su.from && t < SETUP_OUT) {
    LAYOUTS[su.from.round].forEach((it, i) => {
      const r = su.from.res[i];
      if (!r || r[2] === 2) return;
      const f = clamp((t - i * 30) / (SETUP_OUT - 120), 0, 1);
      const sp = spotOf(r);
      drawItem(ctx, k, it, sp.x, sp.y - 0.06 * (1 - (1 - f) ** 3), { rot: r[2] === 1 ? 1.45 * (sp.x >= it.x ? 1 : -1) : 0, alpha: 1 - f });
    });
  }
  const before = new Set(su.round > 0 ? LAYOUTS[su.round - 1].map((it) => it.kind) : []);
  const emo = (e, x, y, px, alpha = 1, sc = 1) => {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x * k, y * k); ctx.scale(sc, sc);
    ctx.font = `${Math.round(px * k)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000'; ctx.fillText(e, 0, 0); ctx.restore();
  };
  LAYOUTS[su.round].forEach((it, i) => {
    const st = SETUP_OUT + i * PLACE_STEP;
    if (t < st) return;
    const land = st + PLACE_HAND;
    if (t < land) { emo('✋', it.x, H + 0.05 + (it.y + 0.06 - H - 0.05) * (1 - (1 - (t - st) / PLACE_HAND) ** 3), 0.09); return; }
    const u = clamp((t - land) / 180, 0, 1);
    drawItem(ctx, k, it, it.x, it.y, { scale: 0.4 + 0.6 * (1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2) });
    if (t < land + 220) emo('✋', it.x, it.y + 0.06 + (H + 0.05 - it.y - 0.06) * ((t - land) / 220) ** 2, 0.09);
    if (!before.has(it.kind) && t > land + 80 && t < land + 680) {
      const g = (t - land - 80) / 600;
      emo('✨', it.x + KINDS[it.kind].r, it.y - KINDS[it.kind].r, 0.06, 1 - g * g, 0.5 + 0.8 * (1 - (1 - g) ** 3));
    }
  });
}

export default {
  id: 'cloth',
  name: 'テーブルクロス引き',
  icon: '🍽️',
  desc: 'クロスを一気に引いて、上の物を残す。全員同じ並べ方で3回、残った点の合計で勝負',
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 6,

  init(n, seed) {
    return { n, seed, k: 0, phase: 'play', scores: Array(n).fill(0), last: null };
  },

  turn(s) { return s.phase === 'play' ? turnOf(s) : null; },
  canAct(s, p) { return s.phase === 'play' && turnOf(s) === p; },
  turnHead(s) { return s.phase === 'play' ? `${roundOf(s) + 1}回目 / ${ROUNDS}` : ''; },
  result(s) {
    if (s.phase !== 'end') return null;
    if (s.scores.every((v) => v === 0)) return { winners: [], scores: s.scores.slice(), draw: true };
    return { winners: leaders(s.scores), scores: s.scores.slice() };
  },
  resultText(res, me, pn) { return res.draw ? '全員0点で引き分け' : winnersText(res.winners, me, pn); },
  sound() { return null; }, // 引く音・割れる音は動きを見せる中で鳴らす
  turnLag() { return ui?.anim ? Math.round(this.cpuDelay(ui.cur.s) - 900) : 0; }, // 「あなたのターン」の音と帯は、前の人の結果と並べ直しを見せ終わってから（それまで引けない）
  // CPU は前の人の結果を見せ終わってから引く（スロー・数え上げと、回が変わったときに手が並べる分も待つ）
  cpuDelay(s) {
    const x = s?.last;
    if (!x) return 900;
    const sp = x.sp / 100;
    const round = roundOf(s);
    return 900 + realOf(slowOf(sp), animMs(sp, x.res.length)) + (round !== x.round && s.phase === 'play' && !quiet() ? setupMs(round) : 0);
  },
  // CPU だけになったら早送り（main.js）でも、前の人の引く動き・数え上げ・並べ直しは見せ終わってから引く（考える間の 0.9秒だけを 0.2秒に縮める。2026-12-04 の Codex の点検）
  ffDelay(s) { return this.cpuDelay(s) - 700; },
  // 引く人がクロスをつかんだ（見た目だけ。ほかの人の画面に手と一言を出す）
  onStream(d, from) {
    if (!ui || !d || d.g !== 1 || from < 0 || from === ui.me || ui.anim) return;
    const nm = ui.cur.o.names?.[from];
    ui.grab = { at: now(), name: typeof nm === 'string' ? nm : '' };
  },

  apply(s0, m) {
    if (!m || m.t !== 'pull' || !this.canAct(s0, m.p) || m.n !== s0.k) return null;
    if (!Number.isInteger(m.sp) || !Number.isInteger(m.a) || m.sp < 0 || m.sp > MAX_SP * 100 || Math.abs(m.a) > 1600) return null;
    const round = roundOf(s0);
    const want = LAYOUTS[round].length;
    if (!Array.isArray(m.res) || m.res.length !== want) return null;
    if (!m.res.every((r) => Array.isArray(r) && r.length === 3 && r.every(Number.isInteger) && r[2] >= 0 && r[2] <= 2)) return null;
    const res = m.res.map((r) => r.slice());
    const s = { ...s0, k: s0.k + 1, scores: s0.scores.slice() };
    s.scores[m.p] += pointsOfRes(round, res);
    s.last = { p: m.p, k: s0.k, round, sp: m.sp, a: m.a, res };
    if (s.k >= total(s)) s.phase = 'end';
    return s;
  },

  // CPU: 速さ 3.2〜5.6・向きのずれ 6° ほど（弱め）
  cpu(s, p) {
    if (!this.canAct(s, p)) return null;
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;
    const sp = clamp(3.2 + Math.random() * 2.4, 0.5, MAX_SP);
    const ang = clamp(gauss() * ((6 * Math.PI) / 180), -MAX_ANG, MAX_ANG);
    const res = simulate(roundOf(s), sp, ang);
    return { t: 'pull', n: s.k, sp: Math.round(sp * 100), a: Math.round(ang * 1000), res };
  },

  render(root, s, o) {
    const me = meOf(o);
    const nameP = (p) => (p === me ? 'あなた' : o.names[p]);
    const res = this.result(s);
    const key = s.seed; // 自分の席は入れない: 動きの最中に空いた席へ入ったとき盤を作り直すと、動きが消えて、点と次の番がほかの人より先に見える（2027-01-02。輪投げと同じ）
    const fresh = !(ui?.key === key && root.contains(ui.canvas));
    if (fresh) {
      root.innerHTML = '';
      root.className = 'board ac tc';
      const wrap = document.createElement('div');
      wrap.className = 'ac-field';
      const canvas = document.createElement('canvas');
      canvas.className = 'ac-canvas';
      wrap.append(canvas);
      const chips = document.createElement('div');
      root.append(chips, wrap);
      ui = { key, canvas, ctx: canvas.getContext('2d'), chips, wrap, me, cur: { s, o }, scale: 300, anim: null, shown: s.k, handX: 0.5, handY: TY1 + FLAP * 0.6, drag: null, grab: null, send: o.stream, layRound: roundOf(s), lastRes: null, setup: null };
      resize();
      hook(canvas);
      loop(ui);
    } else {
      if (ui.me !== me) Object.assign(ui, { me, drag: null, grab: null, boxW: -1 }); // boxW: 「観戦中です…」の行が消えて場所が空くので、次のこまで大きさを測り直す
      ui.cur = { s, o };
      ui.send = o.stream;
    }
    // ほかの人（CPU を含む）が引いた: 動きを見せる（盤を作った時の最後の引きは、見ていない手なので見せない）
    if (s.k > ui.shown) {
      ui.shown = s.k;
      const x = s.last;
      if (x && x.k === s.k - 1 && !fresh) startAnim(x, nameP);
    }
    // 動きを減らす設定では main.js が判子を待たせないので、決着の引きは止まった所から出す（自分の引きも。ビリヤードと同じ。2026-12-29）
    if (res && quiet() && ui.anim) { ui.lastRes = { round: ui.anim.round, res: ui.anim.res }; ui.anim = null; }
    if (res && o.fresh && !quiet() && ui.anim) {
      const a = ui.anim;
      ui.wrap.dataset.endHold = String(Math.round(Math.max(0, realOf(a.slow, countEndOf(a.sp, a.res.length)) - (now() - a.at)) + 900));
    }
    ui.mine = me !== null && o.canMove && this.canAct(s, me);
    refreshChips(o.fresh && !ui.anim);
  },
};

// 押す・手前へなでる・離す（離す前の0.1秒の指の動きで向きと速さが決まる）
function hook(canvas) {
  const ready = () => ui.mine && !ui.anim && !ui.setup && ui.cur.s.phase === 'play';
  canvas.addEventListener('pointerdown', (e) => {
    if (ui.drag || !ready()) return;
    const b = toBoard(canvas, e);
    if (b.y < TY1 - 0.06) return; // 台の手前に垂れたクロスの辺りだけで押せる
    ui.drag = { id: e.pointerId, pts: [{ t: now(), x: b.x, y: b.y }] };
    ui.handX = clamp(b.x, TX0, TX1); ui.handY = b.y;
    if (!(now() - (ui.grabSent ?? -Infinity) < GRAB_GAP_MS)) { ui.grabSent = now(); ui.send?.({ g: 1 }); } // 押して離すのを続けても送りすぎない（2026-12-04 の Codex の点検）
    try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れていたとき */ }
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (ui.drag?.id !== e.pointerId) return;
    const b = toBoard(canvas, e);
    const t = now();
    ui.drag.pts.push({ t, x: b.x, y: b.y });
    ui.drag.pts = ui.drag.pts.filter((q) => t - q.t < 150);
    ui.handX = clamp(b.x, 0, 1); ui.handY = clamp(b.y, TY1 - 0.06, H);
    e.preventDefault();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (ui.drag?.id !== e.pointerId) return;
    const t = now();
    const b = toBoard(canvas, e);
    ui.drag.pts.push({ t, x: b.x, y: b.y });
    const pts = ui.drag.pts.filter((q) => t - q.t <= 100);
    ui.drag = null;
    if (pts.length < 2 || !ready()) return;
    const a = pts[0], z = pts[pts.length - 1];
    const dtv = Math.max(0.016, (z.t - a.t) / 1000);
    const vx = (z.x - a.x) / dtv, vy = (z.y - a.y) / dtv;
    const sp = Math.min(MAX_SP, Math.hypot(vx, vy));
    if (vy < 0.4 || sp < 0.5) return; // ゆっくりすぎる・奥へなでた
    const ang = clamp(Math.atan2(vx, vy), -MAX_ANG, MAX_ANG);
    const s = ui.cur.s;
    const res = simulate(roundOf(s), sp, ang);
    const m = { t: 'pull', n: s.k, sp: Math.round(sp * 100), a: Math.round(ang * 1000), res };
    const me = ui.me;
    startAnim({ p: me, k: s.k, round: roundOf(s), sp: m.sp, a: m.a, res }, (p) => (p === me ? 'あなた' : ui.cur.o.names[p]));
    ui.shown = s.k + 1; // 自分の引きは見せ直さない
    ui.cur.o.onMove(m);
  });
  canvas.addEventListener('pointercancel', () => { ui.drag = null; });
}
