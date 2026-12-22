// 競馬の予想のレースの絵（keiba.js が使う）。着順は keiba.js が種から決めてあり、ここはその着順に着くように走らせて描くだけ（ここの小数は局面に入れない）。
// 長さの単位は「馬の体1つぶん」（1馬身）。位置は馬の鼻先。
//   racePlan(種, 何レース目, 着順, 長い距離か) → 走り方。clockOf(plan, ミリ秒) → 進み具合 u（0 = スタート、1 = 1着がゴール）。posOf(plan, 馬, u) → 鼻先の位置（馬身）
// 走り方の決め方: 途中の4か所で先頭からの遅れを種で決め、なめらかにつなぐ。直線の入り口（u=0.78）では、3回に2回は1着になる馬より前に別の馬がいる（最後の直線の追い込みを山場にする本人の決定）。
// 見え方は「横から・カメラが追う」（2026-12-22 本人が3つの動く見本から選んだ。選ばなかった: 横からコース全体・上から見ただ円のコース）。
// ゴールの前（u=0.955〜1.02）だけゆっくり流す。
import { mulberry32 } from './util.js';

export const CAPS = ['#f4f4f4', '#2c2c30', '#d83a34', '#2f6fd0', '#f0c419', '#2e9a52']; // 帽子と服の色（1番から順に。本物の枠の色と同じ並び）
export const CAP_INK = ['#222', '#fff', '#fff', '#fff', '#222', '#fff'];
const COATS = ['#7a4526', '#a9602c', '#4a2d1f', '#c9c4bd', '#2f2624', '#8d5a34']; // 鹿毛・栗毛・黒鹿毛・芦毛・青毛・栃栗毛
const MANES = ['#24160f', '#8a4a1e', '#1a110d', '#8f8a84', '#120e0d', '#5c371d'];

export const GATE_MS = 1500; // ゲートの中で待つ間
const KNOTS = [0, 0.2, 0.42, 0.6, 0.78, 1];
const SLOW_A = 0.955, SLOW_B = 1.02, SLOW = 0.4, U_END = 1.13;

export function racePlan(seed, round, order, long) {
  const rnd = mulberry32((seed ^ Math.imul(round + 5, 0x7f4a7c15)) >>> 0);
  const n = order.length;
  const L = long ? 95 : 72;
  const T = long ? 18500 : 14500;
  const offs = Array.from({ length: n }, () => [0, 0, 0, 0, 0, 0]);
  let gap = 0;
  order.forEach((h, i) => {
    if (i) gap += i === 1 ? 0.15 + rnd() * 0.75 : 0.25 + rnd() * 0.9;
    for (let k = 1; k <= 4; k++) offs[h][k] = -rnd() * (k === 1 ? 2.2 : 4.2);
    offs[h][5] = -gap;
  });
  const w = order[0];
  if (rnd() < 0.67) { // 追い込んで勝つ
    offs[w][4] = -1.8 - rnd() * 2;
    offs[order[1 + Math.floor(rnd() * 3)]][4] = -rnd() * 0.3;
  } else offs[w][4] = -rnd() * 0.4; // 逃げきる
  return { n, L, T, offs, order, phase: order.map(() => rnd()) };
}

const runLen = (plan) => ((SLOW_A + (SLOW_B - SLOW_A) / SLOW + (U_END - SLOW_B)) * plan.T);
export const raceMs = (long) => Math.round(GATE_MS + runLen({ T: long ? 18500 : 14500 }));
export function clockOf(plan, ms) {
  const t = Math.max(0, ms - GATE_MS) / plan.T;
  if (t <= SLOW_A) return t;
  const a = t - SLOW_A, len = (SLOW_B - SLOW_A) / SLOW;
  return Math.min(U_END, a <= len ? SLOW_A + a * SLOW : SLOW_B + a - len);
}
export const goalMs = (plan) => GATE_MS + (SLOW_A + (1 - SLOW_A) / SLOW) * plan.T; // 1着がゴールする時刻

const baseOf = (plan, u) => { const a = 0.06; return (plan.L * (u < a ? (u * u) / (2 * a) : u - a / 2)) / (1 - a / 2); };
function offOf(plan, h, u) {
  const o = plan.offs[h];
  if (u >= 1) return o[5];
  let k = 0;
  while (k < 4 && u > KNOTS[k + 1]) k++;
  const x = Math.max(0, (u - KNOTS[k]) / (KNOTS[k + 1] - KNOTS[k]));
  return o[k] + (o[k + 1] - o[k]) * x * x * (3 - 2 * x);
}
export const posOf = (plan, h, u) => baseOf(plan, u) + offOf(plan, h, u) * Math.min(1, u / 0.05);
export const orderAt = (plan, u) => plan.order.map((_, h) => h).sort((a, b) => posOf(plan, b, u) - posOf(plan, a, u));

/* ---------- 馬 ---------- */

// 2本の骨でつないだ脚（付け根 → ひざ → ひづめ）。bend = ひざの向き（1 = 前へ）
function leg(g, ax, ay, fx, fy, l1, l2, bend, w, col) {
  let dx = fx - ax, dy = fy - ay;
  let d = Math.sqrt(dx * dx + dy * dy);
  const max = (l1 + l2) * 0.995;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const kx = ax + (dx * a) / d + (bend * dy * h) / d, ky = ay + (dy * a) / d - (bend * dx * h) / d;
  const ex = ax + dx, ey = ay + dy;
  g.fillStyle = col;
  const taper = (x1, y1, w1, x2, y2, w2) => {
    const m = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / m, ny = (x2 - x1) / m;
    g.beginPath();
    g.moveTo(x1 + nx * w1, y1 + ny * w1); g.lineTo(x2 + nx * w2, y2 + ny * w2);
    g.arc(x2, y2, w2, Math.atan2(ny, nx), Math.atan2(-ny, -nx));
    g.lineTo(x1 - nx * w1, y1 - ny * w1);
    g.fill();
  };
  taper(ax, ay, w, kx, ky, w * 0.42);
  taper(kx, ky, w * 0.42, ex, ey, w * 0.27);
  g.fillStyle = '#1c1512';
  g.beginPath(); g.ellipse(ex + 0.008, ey - 0.008, 0.026, 0.017, 0, 0, Math.PI * 2); g.fill();
}
// ひづめの通り道（ph 0〜1。始めの3割は地面をけり、残りは持ち上げて前へ戻す）
function hoof(ph, amp) {
  const p = ((ph % 1) + 1) % 1;
  if (p < 0.3) return [(0.22 - 0.44 * (p / 0.3)) * amp, 0];
  const q = (p - 0.3) / 0.7;
  return [(-0.22 + 0.44 * q * q * (3 - 2 * q)) * amp, -0.17 * Math.sin(Math.PI * q) * amp];
}
const shade = (hex, k) => { const v = [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)))); return `rgb(${v})`; };

// 横から見た馬。x = 鼻先、y = 地面、S = 馬の長さ（px）、ph = 脚の運び、run = 0（立っている）〜1（全力）
export function drawHorse(g, h, x, y, S, ph, run = 1) {
  const coat = COATS[h % 6], mane = MANES[h % 6], dark = shade(coat, 0.62);
  g.save();
  g.translate(x - 0.49 * S, y);
  g.scale(S, S);
  g.fillStyle = 'rgba(0,0,0,.22)';
  g.beginPath(); g.ellipse(-0.02, 0.004, 0.36, 0.035, 0, 0, Math.PI * 2); g.fill();
  const bob = -0.022 * Math.sin(ph * Math.PI * 2) * run, pitch = 0.045 * Math.sin(ph * Math.PI * 2 + 0.9) * run;
  const foot = (off, still) => { const [fx, fy] = hoof(ph + off, 1); return [fx * run + still * (1 - run), fy * run]; };
  const F = [0.13, -0.42 + bob], B = [-0.21, -0.44 + bob];
  const front = (off, col, dx, still) => { const [fx, fy] = foot(off, still); leg(g, F[0] + dx, F[1], F[0] + dx + 0.04 + fx, fy, 0.22, 0.225, 1, 0.052, col); };
  const back = (off, col, dx, still) => { const [fx, fy] = foot(off, still); leg(g, B[0] + dx, B[1], B[0] + dx + fx, fy, 0.225, 0.245, -1, 0.075, col); };
  back(0.12, dark, 0.02, 0.05);
  front(0.6, dark, 0.02, -0.04);
  g.save();
  g.translate(0, bob); g.translate(-0.05, -0.45); g.rotate(pitch); g.translate(0.05, 0.45);
  // しっぽ
  const sway = 0.03 * Math.sin(ph * Math.PI * 2 + 2) * run;
  g.fillStyle = mane;
  g.beginPath(); g.moveTo(-0.29, -0.55);
  g.bezierCurveTo(-0.36, -0.6 * run - 0.5 * (1 - run), -0.44 * run - 0.34 * (1 - run), -0.55 * run - 0.4 * (1 - run) + sway, -0.52 * run - 0.34 * (1 - run), -0.47 * run - 0.2 * (1 - run) + sway);
  g.bezierCurveTo(-0.44 * run - 0.32 * (1 - run), -0.45 * run - 0.25 * (1 - run) + sway, -0.36, -0.46, -0.3, -0.48);
  g.fill();
  // 体・首・頭
  const grad = g.createLinearGradient(0, -0.7, 0, -0.34);
  grad.addColorStop(0, shade(coat, 1.18)); grad.addColorStop(0.55, coat); grad.addColorStop(1, dark);
  g.fillStyle = grad;
  g.beginPath(); g.moveTo(-0.305, -0.52);
  g.bezierCurveTo(-0.27, -0.63, -0.16, -0.605, -0.06, -0.575);
  g.bezierCurveTo(0.02, -0.56, 0.08, -0.6, 0.13, -0.61);
  g.bezierCurveTo(0.2, -0.65, 0.26, -0.73, 0.31, -0.765);
  g.lineTo(0.333, -0.81); g.lineTo(0.352, -0.755);
  g.bezierCurveTo(0.39, -0.73, 0.43, -0.69, 0.475, -0.645);
  g.bezierCurveTo(0.497, -0.62, 0.488, -0.592, 0.462, -0.59);
  g.bezierCurveTo(0.43, -0.588, 0.4, -0.625, 0.362, -0.635);
  g.bezierCurveTo(0.33, -0.635, 0.305, -0.6, 0.285, -0.565);
  g.bezierCurveTo(0.25, -0.52, 0.24, -0.47, 0.215, -0.43);
  g.bezierCurveTo(0.18, -0.365, 0.11, -0.355, 0.04, -0.355);
  g.bezierCurveTo(-0.04, -0.355, -0.1, -0.39, -0.17, -0.405);
  g.bezierCurveTo(-0.24, -0.39, -0.315, -0.42, -0.305, -0.52);
  g.fill();
  // たてがみ
  g.fillStyle = mane;
  g.beginPath(); g.moveTo(0.335, -0.775);
  for (let i = 0; i <= 5; i++) { const q = i / 5; g.lineTo(0.31 - 0.18 * q - (i % 2 ? 0.035 : 0.005) * run, -0.785 + 0.17 * q - (i % 2 ? 0.02 : 0) * run); }
  g.lineTo(0.17, -0.6); g.closePath(); g.fill();
  g.fillStyle = '#120d0b'; // 目と鼻
  g.beginPath(); g.arc(0.385, -0.697, 0.0095, 0, 7); g.arc(0.471, -0.622, 0.006, 0, 7); g.fill();
  g.strokeStyle = 'rgba(30,18,12,.75)'; g.lineWidth = 0.008; // 手綱
  g.beginPath(); g.moveTo(0.44, -0.665); g.lineTo(0.425, -0.605); g.moveTo(0.43, -0.63); g.quadraticCurveTo(0.27, -0.62, 0.135, -0.665); g.stroke();
  // ゼッケン
  g.fillStyle = CAPS[h]; g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 0.006;
  g.beginPath(); g.moveTo(-0.105, -0.58); g.lineTo(0.035, -0.568); g.lineTo(0.03, -0.425); g.lineTo(-0.1, -0.43); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = CAP_INK[h]; g.font = '900 .135px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(h + 1), -0.05, -0.498);
  // 乗っている人（前かがみ）
  const up = -0.012 * Math.sin(ph * Math.PI * 2 + 1.5) * run;
  g.translate(0, up);
  g.strokeStyle = '#f2efe8'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 0.05;
  g.beginPath(); g.moveTo(-0.075, -0.69); g.lineTo(0.09, -0.645); g.lineTo(0.05, -0.57); g.stroke();
  g.strokeStyle = '#201814'; g.lineWidth = 0.034;
  g.beginPath(); g.moveTo(0.05, -0.57); g.lineTo(0.03, -0.505); g.lineTo(0.065, -0.5); g.stroke();
  g.fillStyle = CAPS[h]; g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 0.006;
  g.beginPath(); g.moveTo(-0.11, -0.69); g.bezierCurveTo(-0.09, -0.79, 0.04, -0.81, 0.105, -0.785); g.bezierCurveTo(0.12, -0.74, 0.06, -0.71, -0.02, -0.68); g.bezierCurveTo(-0.06, -0.66, -0.11, -0.66, -0.11, -0.69); g.fill(); g.stroke();
  g.strokeStyle = shade(CAPS[h], 0.82); g.lineWidth = 0.036;
  g.beginPath(); g.moveTo(0.075, -0.765); g.lineTo(0.085, -0.69); g.lineTo(0.155, -0.665); g.stroke();
  g.fillStyle = '#e9b996'; g.beginPath(); g.arc(0.147, -0.805, 0.036, 0, 7); g.fill();
  g.fillStyle = CAPS[h]; g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 0.006;
  g.beginPath(); g.arc(0.142, -0.82, 0.048, Math.PI * 0.98, Math.PI * 2.02); g.lineTo(0.215, -0.812); g.lineTo(0.095, -0.812); g.closePath(); g.fill(); g.stroke();
  g.restore();
  back(0, coat, -0.02, -0.06);
  front(0.47, coat, 0, 0.03);
  g.restore();
}

/* ---------- 景色 ---------- */

const hash = (i) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
function badge(g, h, x, y, r) { // 番号の丸
  g.fillStyle = CAPS[h]; g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = CAP_INK[h]; g.font = `800 ${Math.round(r * 1.35)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(h + 1), x, y + 0.5);
}
// だれが賭けたかの印（席の色の小さな下向きの三角。自分のは大きく）
function marksOver(g, list, x, y) {
  list.forEach((m, i) => {
    const r = m.me ? 6 : 3.8, X = x + (i - (list.length - 1) / 2) * 9;
    g.fillStyle = m.color; g.strokeStyle = '#fff'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(X - r, y - r * 1.4); g.lineTo(X + r, y - r * 1.4); g.lineTo(X, y); g.closePath(); g.fill(); g.stroke();
  });
}
function goalPost(g, x, y0, y1) {
  g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x - 2, y0, 4, y1 - y0);
  for (let y = y0 - 62, i = 0; y < y0 + 4; y += 11, i++) { g.fillStyle = i % 2 ? '#fff' : '#d8322c'; g.fillRect(x - 3, y, 6, 11); }
  g.fillStyle = '#d8322c'; g.beginPath(); g.arc(x, y0 - 70, 12, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = '900 9px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GOAL', x, y0 - 70);
}
const TURF = { grass: ['#5da84a', '#54993f'], dirt: ['#c39a66', '#b98f5b'] };

// 横から・カメラが追う
function chase(g, W, H, plan, o, u, ms) {
  const { L, n } = plan;
  const pos = Array.from({ length: n }, (_, h) => posOf(plan, h, u));
  const lead = Math.max(...pos), mean = pos.reduce((a, b) => a + b, 0) / n;
  const zoom = Math.min(1, Math.max(0, (u - 0.74) / 0.18));
  const S = W * (0.165 + 0.075 * zoom * zoom * (3 - 2 * zoom));
  let cam = lead * 0.62 + mean * 0.38;
  const stop = L - 0.1; // ゴールに近づいたらカメラはゴールで止まる
  const k = 0.7; cam = -k * Math.log(Math.exp(-(cam - stop) / k) + 1) + stop;
  const X = (d) => W * 0.66 + (d - cam) * S;
  const hor = H * 0.4;
  const sky = g.createLinearGradient(0, 0, 0, hor); sky.addColorStop(0, '#6fb6ea'); sky.addColorStop(1, '#d9effa');
  g.fillStyle = sky; g.fillRect(0, 0, W, hor + 2);
  g.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 6; i++) { const cx = ((((i * 137 - cam * 1.5) % (W + 160)) + W + 160) % (W + 160)) - 80, cy = H * (0.07 + 0.13 * hash(i)); for (const [dx, r] of [[-16, 8], [0, 12], [16, 9]]) { g.beginPath(); g.ellipse(cx + dx, cy, r * 1.5, r * 0.8, 0, 0, 7); g.fill(); } }
  g.fillStyle = '#9cc3b2'; g.beginPath(); g.moveTo(0, hor);
  for (let x = 0; x <= W; x += 8) { const q = x + cam * 6; g.lineTo(x, hor - 22 - 12 * Math.sin(q / 74) - 7 * Math.sin(q / 31)); }
  g.lineTo(W, hor); g.fill();
  const far = 0.55, FX = (d) => W * 0.66 + (d - cam) * S * far; // 遠くの物はゆっくり動く
  for (let i = Math.floor((cam - W / (S * far)) / 1.7) - 1; FX(i * 1.7) < W + 30; i++) { // 並木
    const x = FX(i * 1.7), r = 12 + 7 * hash(i);
    if (x < -30) continue;
    g.fillStyle = '#6d4f34'; g.fillRect(x - 1.5, hor - 9, 3, 10);
    g.fillStyle = hash(i + 9) > 0.5 ? '#3f8a49' : '#4a9a52'; g.beginPath(); g.ellipse(x, hor - 9 - r * 0.7, r * 0.85, r, 0, 0, 7); g.fill();
  }
  const s0 = L - 17, s1 = L + 14; // 観客席（最後の直線）
  if (FX(s0) < W && FX(s1) > 0) {
    const a = FX(s0), b = FX(s1), top = hor - 74;
    g.fillStyle = '#e8e4da'; g.fillRect(a, top + 14, b - a, 62);
    g.fillStyle = '#b8433a'; g.beginPath(); g.moveTo(a - 10, top + 16); g.lineTo(a + 8, top); g.lineTo(b - 8, top); g.lineTo(b + 10, top + 16); g.fill();
    const cols = ['#e0564a', '#f3f1ea', '#3f78c4', '#f0c040', '#4aa05a', '#d978a8', '#6b5a50'];
    const step = 8, cnt = Math.floor((b - a) / step);
    for (let i = 0; i < cnt; i++) {
      const x = a + i * step + 4;
      if (x < -6 || x > W + 6) continue;
      for (let r = 0; r < 5; r++) { const j = i * 5 + r, hop = zoom * Math.abs(Math.sin(ms / 130 + hash(j) * 6)) * 3.5, y = top + 26 + r * 10 - hop; g.fillStyle = cols[Math.floor(hash(j) * 7)]; g.fillRect(x - 2.6, y, 5.2, 7); g.fillStyle = '#f0c9a4'; g.beginPath(); g.arc(x, y - 1.6, 2.4, 0, 7); g.fill(); }
    }
  }
  // 走る所
  const [c1, c2] = TURF[o.surf];
  g.fillStyle = '#79b85f'; g.fillRect(0, hor, W, H - hor);
  const y0 = H * 0.47, y1 = H * 0.97;
  g.fillStyle = c1; g.fillRect(0, y0, W, y1 - y0);
  g.fillStyle = c2;
  for (let i = Math.floor((cam - W / S) / 4); X(i * 4) < W; i++) if (i % 2 === 0) g.fillRect(X(i * 4), y0, 4 * S, y1 - y0);
  for (let i = Math.floor((cam - W / S) * 5); X(i / 5) < W; i++) { const y = y0 + 6 + hash(i) * (y1 - y0 - 10); g.fillStyle = hash(i + 3) > 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.1)'; g.fillRect(X(i / 5), y, 9, 1.6); }
  const rail = (y, hgt, d, wd) => { // 柵
    g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = wd + 1; g.beginPath(); g.moveTo(0, y - hgt + 2); g.lineTo(W, y - hgt + 2); g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = wd; g.beginPath(); g.moveTo(0, y - hgt); g.lineTo(W, y - hgt);
    for (let i = Math.floor((cam - W / S) / d) - 1; X(i * d) < W + 5; i++) { g.moveTo(X(i * d), y - hgt); g.lineTo(X(i * d), y); }
    g.stroke();
  };
  rail(y0, 13, 0.9, 2);
  const laneY = (h) => y0 + (y1 - y0) * (0.2 + (0.74 * h) / (n - 1));
  if (X(L) > -40 && X(L) < W + 40) goalPost(g, X(L), y0, y1);
  const run = Math.min(1, u / 0.03);
  if (X(0) > -60) for (let h = 0; h < n; h++) { // ゲート
    const y = laneY(h), sc = 0.84 + (0.26 * h) / (n - 1), x = X(0) - S * sc * 1.02;
    g.strokeStyle = '#3c6b52'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - S * sc * 0.98); g.lineTo(X(0) + 5, y - S * sc * 0.98); g.lineTo(X(0) + 5, y - S * sc * 0.72); g.stroke();
  }
  for (let h = 0; h < n; h++) {
    const y = laneY(h), sc = 0.84 + (0.26 * h) / (n - 1), x = X(pos[h]);
    if (x < -10 || x > W + S * 1.3) { if (x <= -10) badge(g, h, 11, y - S * 0.3, 8); continue; } // 画面の外の馬は番号だけ端に出す
    if (run > 0.4) for (let i = 0; i < 7; i++) { // けり上げた土
      const q = (ms / 420 + i / 7 + hash(h * 9 + i)) % 1, dx = -S * sc * (0.75 + q * 0.55), dy = -S * 0.12 * hash(i + h * 3) * 4 * q * (1 - q) * 2;
      g.fillStyle = o.surf === 'dirt' ? `rgba(150,112,66,${0.55 * (1 - q)})` : `rgba(70,96,40,${0.5 * (1 - q)})`;
      g.beginPath(); g.arc(x + dx, y - 2 + dy, (o.surf === 'dirt' ? 4.2 : 2) * (0.5 + q), 0, 7); g.fill();
    }
    drawHorse(g, h, x, y, S * sc, (pos[h] / 2.3) + plan.phase[h], run);
    if (o.marks?.[h]?.length) marksOver(g, o.marks[h], x - S * sc * 0.36, y - S * sc * 0.93);
  }
  rail(H * 0.995, 13, 1.1, 3);
}

// 上の帯: いまの並び（先頭から）と、コースのどこまで来たか
function hud(g, W, plan, u) {
  const r = 8.5, w = plan.n * (r * 2 + 4) + 46;
  g.fillStyle = 'rgba(20,28,40,.62)'; g.beginPath(); g.roundRect(6, 6, w, 24, 12); g.fill();
  g.fillStyle = '#fff'; g.font = '800 11px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('先頭', 14, 18.5);
  orderAt(plan, Math.min(1, u)).forEach((h, i) => badge(g, h, 50 + i * (r * 2 + 4), 18, r));
  const a = w + 18, b = W - 14;
  g.fillStyle = 'rgba(20,28,40,.45)'; g.beginPath(); g.roundRect(a, 15, b - a, 6, 3); g.fill();
  g.fillStyle = '#f0c419'; g.beginPath(); g.roundRect(a, 15, Math.max(6, (b - a) * Math.min(1, u)), 6, 3); g.fill();
  g.fillStyle = '#d8322c'; g.fillRect(b - 2, 10, 4, 16);
}

// o = { surf: 'grass' | 'dirt', marks: 馬ごとの [{ color, me }] }
export function drawRace(g, W, H, plan, ms, o) {
  const u = clockOf(plan, ms);
  g.save();
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  chase(g, W, H, plan, o, u, ms);
  hud(g, W, plan, u);
  g.restore();
}
