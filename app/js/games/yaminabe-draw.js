// 闇鍋の絵。具（食べ物10・変な物6）と、鍋の場面。局面は決めない（見た目だけ）。

const TAU = Math.PI * 2;
const INK = '#3a2418';
const P = (g, fill, w = 3, stroke = INK) => { if (fill) { g.fillStyle = fill; g.fill(); } if (w) { g.lineWidth = w; g.strokeStyle = stroke; g.stroke(); } };
const ell = (g, x, y, rx, ry, a = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); };
const box = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const path = (g, d) => { const p = new Path2D(d); return { fill: (c) => { g.fillStyle = c; g.fill(p); }, line: (w = 3, c = INK) => { g.lineWidth = w; g.strokeStyle = c; g.stroke(p); } }; };
const shape = (g, d, fill, w = 3, c = INK) => { const p = path(g, d); if (fill) p.fill(fill); if (w) p.line(w, c); };
const lin = (g, y0, y1, a, b) => { const l = g.createLinearGradient(0, y0, 0, y1); l.addColorStop(0, a); l.addColorStop(1, b); return l; };

// どれも -50〜50 の四角の中に描く
const ART = {
  niku(g) {
    shape(g, 'M-42 4C-46 -20 -22 -34 0 -30C20 -38 44 -22 42 0C46 20 24 34 2 28C-18 36 -40 24 -42 4Z', lin(g, -34, 34, '#d9604f', '#b03a34'));
    shape(g, 'M-34 -8C-20 -18 -12 -2 2 -12S26 -20 34 -8M-34 10C-22 2 -10 18 4 8S26 4 36 12M-10 24C-2 16 10 24 18 20', null, 4.5, '#ffd9cc');
    shape(g, 'M-32 -17C-22 -28 -8 -28 2 -25', null, 3, 'rgba(255,255,255,.5)');
  },
  ebi(g) {
    shape(g, 'M30 -30C2 -42 -34 -24 -36 6C-37 24 -24 34 -10 34C-2 34 0 26 -6 22C-16 16 -14 0 0 -4C12 -8 28 -8 36 -16Z', lin(g, -36, 34, '#ff9a6b', '#ee6a43'));
    shape(g, 'M12 -35C8 -24 8 -14 14 -7M-8 -33C-8 -22 -8 -12 -2 -4M-26 -21C-20 -14 -16 -8 -12 2M-36 0C-28 0 -20 4 -14 10', null, 3.5, '#fff0e4');
    shape(g, 'M-8 32C2 26 18 28 22 38C10 44 0 44 -8 32ZM-6 24C6 14 20 16 26 24C14 30 2 30 -6 24Z', '#f0553a');
    shape(g, 'M34 -26C46 -34 46 -44 40 -47M32 -28C38 -38 32 -46 26 -47', null, 2.5, '#c9452d');
    ell(g, 26, -22, 3.4, 3.4); P(g, INK, 0);
  },
  kani(g) {
    shape(g, 'M-26 10L-44 20M-24 18L-38 32M26 10L44 20M24 18L38 32', null, 6, '#c93c28');
    shape(g, 'M-28 -6C-44 -10 -48 -26 -38 -36C-38 -28 -34 -26 -30 -34C-22 -26 -20 -14 -24 -6ZM28 -6C44 -10 48 -26 38 -36C38 -28 34 -26 30 -34C22 -26 20 -14 24 -6Z', '#ee5a3a');
    ell(g, 0, 8, 31, 22); P(g, lin(g, -14, 30, '#ff7d55', '#d9432c'));
    shape(g, 'M-9 -12V-22M9 -12V-22M-9 16C-4 21 4 21 9 16', null, 3);
    ell(g, -9, -24, 4, 4); P(g, INK, 0); ell(g, 9, -24, 4, 4); P(g, INK, 0);
    ell(g, -13, 0, 8, 4, -.4); P(g, 'rgba(255,255,255,.4)', 0);
  },
  tamago(g) {
    shape(g, 'M0 -38C22 -38 34 -10 34 8C34 28 18 38 0 38S-34 28 -34 8C-34 -10 -22 -38 0 -38Z', lin(g, -38, 38, '#fffaf0', '#ecd9bd'));
    ell(g, 0, 9, 19, 19); P(g, lin(g, -10, 28, '#ffc33d', '#ef8d1c'), 2, '#c7751a');
    ell(g, -7, 2, 6, 4, -.5); P(g, 'rgba(255,255,255,.65)', 0);
  },
  tsukune(g) {
    shape(g, 'M-46 34L46 -34', null, 5, '#d8ae6e');
    for (const [x, y] of [[-24, 18], [0, 0], [24, -18]]) { ell(g, x, y, 18, 17); P(g, lin(g, y - 18, y + 18, '#c98146', '#8d4d22')); ell(g, x - 5, y - 7, 6, 3.5, -.5); P(g, 'rgba(255,235,200,.6)', 0); }
  },
  tofu(g) {
    shape(g, 'M-36 -12L-6 -28L38 -16L10 2Z', '#fffdf6');
    shape(g, 'M-36 -12L10 2V34L-36 18Z', '#f4ecd9'); shape(g, 'M10 2L38 -16V14L10 34Z', '#dfd2b8');
    shape(g, 'M-8 -19C-2 -23 6 -20 12 -14M-4 -13C2 -15 6 -14 10 -11', null, 3.5, '#5da043');
  },
  mochi(g) {
    shape(g, 'M-38 -8C-38 -24 -20 -28 0 -28S38 -24 38 -8V12C40 28 18 32 0 31S-40 28 -38 12Z', lin(g, -28, 32, '#fffefa', '#e9e0d0'));
    shape(g, 'M-26 -10C-14 -18 14 -18 26 -10C22 0 -20 2 -26 -10Z', '#e0a75a', 0); shape(g, 'M-14 -10C-6 -14 8 -13 14 -9', null, 3, '#a8692b');
  },
  negi(g) {
    for (const [x, y, a] of [[-17, 9, -.5], [17, -5, .4]]) {
      g.save(); g.translate(x, y); g.rotate(a);
      box(g, -14, -27, 28, 54, 6); P(g, lin(g, -27, 27, '#6fae45', '#f6f4df'));
      g.save(); g.clip(); shape(g, 'M-5 -27V27M5 -27V27', null, 2, 'rgba(60,110,40,.45)'); g.restore();
      ell(g, 0, -27, 14, 6); P(g, '#cfe6a4', 2.5); ell(g, 0, -27, 6, 2.5); P(g, '#7fb552', 0); g.restore();
    }
  },
  shiitake(g) {
    shape(g, 'M-11 4C-9 18 -13 28 -12 36C-6 41 6 41 12 36C13 28 9 18 11 4Z', '#f1dfc0');
    shape(g, 'M-42 6C-42 -20 -22 -34 0 -34S42 -20 42 6C30 14 -30 14 -42 6Z', lin(g, -34, 12, '#a5683a', '#6b3d1f'));
    shape(g, 'M0 -26V0M-15 -20L15 -6M15 -20L-15 -6', null, 5.5, '#f6e3c2');
  },
  ninjin(g) {
    g.beginPath();
    for (let i = 0; i <= 50; i += 1) { const a = (i / 50) * TAU - Math.PI / 2, r = 28 + 10 * Math.abs(Math.cos((a + Math.PI / 2) * 2.5)); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); P(g, lin(g, -38, 38, '#ffa245', '#ec6b1c'));
    for (let i = 0; i < 5; i += 1) { const a = (i / 5) * TAU + TAU / 10 - Math.PI / 2; g.beginPath(); g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); g.lineTo(Math.cos(a) * 24, Math.sin(a) * 24); P(g, null, 2.5, '#c9510f'); }
    ell(g, 0, 0, 6, 6); P(g, '#ffd08a', 2, '#c9510f');
  },
  nagagutsu(g) {
    shape(g, 'M-24 -42H10V8C14 14 40 14 42 28V34H-24Z', lin(g, -42, 34, '#4f8fd6', '#2a5a9e'));
    shape(g, 'M-26 32H44V42H-26Z', '#25364f'); shape(g, 'M-26 -44H12V-32H-26Z', '#7fb4ee'); shape(g, 'M-15 -24V14', null, 5, 'rgba(255,255,255,.45)');
  },
  taiya(g) {
    ell(g, 0, 0, 41, 41); P(g, '#33333a', 3, '#0e0e12');
    for (let i = 0; i < 16; i += 1) { const a = (i / 16) * TAU; g.beginPath(); g.moveTo(Math.cos(a) * 34, Math.sin(a) * 34); g.lineTo(Math.cos(a + .1) * 41, Math.sin(a + .1) * 41); P(g, null, 4, '#77777f'); }
    ell(g, 0, 0, 23, 23); P(g, '#c4c9d2', 3, '#0e0e12'); ell(g, 0, 0, 7, 7); P(g, '#62666f', 2);
    for (let i = 0; i < 5; i += 1) { const a = (i / 5) * TAU; ell(g, Math.cos(a) * 14, Math.sin(a) * 14, 2.8, 2.8); P(g, '#62666f', 0); }
  },
  akikan(g) {
    g.save(); g.rotate(.22); box(g, -23, -38, 46, 76, 8); P(g, '#d2463c');
    shape(g, 'M-23 -8L23 -20V8L-23 20Z', '#fff4e0', 0); shape(g, 'M-23 -28H23M-23 28H23', null, 2.5);
    ell(g, 0, -38, 23, 8); P(g, '#d7dce2'); ell(g, 3, -38, 9, 3); P(g, '#2c2c33', 0); box(g, -17, -28, 7, 58, 3); P(g, 'rgba(255,255,255,.35)', 0); g.restore();
  },
  kutsushita(g) {
    shape(g, 'M-16 -42H16V4C16 12 38 16 38 28C38 40 16 40 4 38C-14 36 -16 20 -16 8Z', '#f3efe6');
    shape(g, 'M-16 -28H16V-20H-16ZM-16 -12H16V-4H-16Z', '#d9534a', 0); shape(g, 'M22 18C36 18 40 30 32 37C24 34 20 26 22 18Z', '#d9534a', 2); shape(g, 'M-18 -44H18V-32H-18Z', '#fff');
    ell(g, 2, 22, 5, 4); P(g, '#f1b99a', 2);
  },
  tawashi(g) {
    for (let i = 0; i < 44; i += 1) { const a = (i / 44) * TAU; g.beginPath(); g.moveTo(Math.cos(a) * 30, Math.sin(a) * 20); g.lineTo(Math.cos(a + .06) * 42, Math.sin(a + .06) * 30); P(g, null, 3.5, i % 2 ? '#7a4a22' : '#9a6231'); }
    ell(g, 0, 0, 34, 23); P(g, '#8a5528', 0);
    for (let i = 0; i < 26; i += 1) { const x = ((i * 37) % 56) - 28, y = ((i * 23) % 32) - 16; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 5, y - 6); P(g, null, 2.5, i % 2 ? '#c08a4c' : '#5d3617'); }
    shape(g, 'M-33 0H33', null, 3.5, '#d8cbb4'); ell(g, 41, 0, 8, 8); P(g, null, 3, '#d8cbb4');
  },
  tokei(g) {
    shape(g, 'M-20 28L-30 42M20 28L30 42', null, 6);
    ell(g, -21, -31, 14, 10, -.6); P(g, '#f0b52f'); ell(g, 21, -31, 14, 10, .6); P(g, '#f0b52f');
    ell(g, 0, 4, 34, 34); P(g, '#38a08c'); ell(g, 0, 4, 25, 25); P(g, '#fffaf0', 2);
    shape(g, 'M0 4V-13M0 4L12 11M0 -18V-17M0 25V26M-22 4H-21M21 4H22', null, 4); shape(g, 'M0 -34V-42M-7 -42H7', null, 4);
  },
};
export function drawItem(g, k, x, y, size, a = 0) {
  g.save(); g.translate(x, y); g.rotate(a); g.scale(size / 100, size / 100); g.lineJoin = g.lineCap = 'round';
  ART[k]?.(g); g.restore();
}
export const ITEMS = Object.keys(ART);

/* ---------- 鍋の場面（こたつを囲む。ななめ上から） ---------- */
// ms = 引き上げ始めてからの時間。REVEAL_MS までは黒い影で上がり、そこで全員分の正体がいっせいに分かる。PULL_MS で次へ進む。
export const SCENE_W = 360, SCENE_H = 372, REVEAL_MS = 1500, PULL_MS = 4000;
const UP_MS = 1000;
const POT = [180, 190]; // 鍋の口のまん中
const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => 1 - (1 - t) ** 3;
const FONT = '"Yu Gothic UI","Hiragino Sans",sans-serif';

// 影の絵は1つずつ作って覚えておく（毎コマ作ると重い）
const shades = new Map();
function shadeOf(k) {
  if (!shades.has(k)) {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    drawItem(g, k, 80, 80, 150);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = '#1a0f12';
    g.fillRect(0, 0, 160, 160);
    shades.set(k, c);
  }
  return shades.get(k);
}
function glow(g, x, y, r, rgb, a) {
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, `rgba(${rgb},${a})`);
  q.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = q;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function sticks(g, x0, y0, x1, y1, color) {
  const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a);
  g.lineCap = 'round';
  for (const [w, c] of [[5, '#2a1a10'], [3.2, color]]) for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(x0 + nx * 4 * s, y0 + ny * 4 * s); g.lineTo(x1 + nx * 11 * s, y1 + ny * 11 * s); g.lineWidth = w; g.strokeStyle = c; g.stroke();
  }
}
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;
export const chars = (text) => (seg ? [...seg.segment(String(text))].map((x) => x.segment) : [...String(text)]);
function label(g, text, x, y, color, { size = 11.5, max = 66, off = false, ring = false } = {}) {
  g.font = `700 ${size}px ${FONT}`;
  const cs = chars(text), all = cs.length; // 絵文字を半分に切らないよう、1文字ずつの並びで縮める（2026-12-22 の点検）
  while (cs.length > 1 && g.measureText(cs.join('')).width > max) cs.pop();
  const t = cs.length < all ? cs.slice(0, Math.max(1, cs.length - 1)).join('') + '…' : cs.join('');
  const w = g.measureText(t).width + 12, h = size + 7;
  const cx = Math.min(SCENE_W - w / 2 - 4, Math.max(w / 2 + 4, x));
  g.globalAlpha = off ? 0.45 : 1;
  g.beginPath(); g.roundRect(cx - w / 2, y - h / 2, w, h, h / 2); g.fillStyle = color; g.fill();
  if (ring) { g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, cx, y + 0.5);
  g.globalAlpha = 1;
  return [cx, w];
}
function outlined(g, t, x, y, size, color) {
  g.font = `800 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.lineWidth = 5; g.strokeStyle = '#2a1a10'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y);
}
function room(g, t) {
  g.fillStyle = '#241a26'; g.fillRect(0, 0, SCENE_W, SCENE_H);
  g.fillStyle = '#33253a'; for (let i = 0; i < 4; i += 1) g.fillRect(20 + i * 84, 0, 76, 68);
  g.fillStyle = '#1b1420'; g.fillRect(0, 68, SCENE_W, 5);
  glow(g, 180, 190, 260, '255,178,92', 0.5 + 0.03 * Math.sin(t / 170) + 0.02 * Math.sin(t / 61));
  ell(g, 180, 222, 173, 122); g.fillStyle = '#8c3f3a'; g.fill();
  ell(g, 180, 212, 152, 101); g.fillStyle = '#b8783f'; g.fill();
  ell(g, 180, 207, 150, 98); g.fillStyle = '#d0924f'; g.fill();
  g.strokeStyle = 'rgba(110,60,25,.28)'; g.lineWidth = 2;
  for (let i = -3; i < 4; i += 1) { g.beginPath(); g.ellipse(180, 207 + i * 24, Math.sqrt(1 - (i * 24 / 98) ** 2) * 148, 5, 0, 0, Math.PI); g.stroke(); }
}
function pot(g, t, lid) {
  ell(g, 180, 230, 92, 40); g.fillStyle = 'rgba(60,25,10,.4)'; g.fill();
  g.beginPath(); g.moveTo(94, 192); g.bezierCurveTo(96, 256, 264, 256, 266, 192); g.closePath(); P(g, lin(g, 190, 250, '#7d5140', '#54322a'), 3, '#33201a');
  for (const s of [-1, 1]) { ell(g, 180 + s * 94, 198, 13, 8); P(g, '#7d5140', 3, '#33201a'); }
  ell(g, POT[0], POT[1], 88, 38); P(g, '#8f6350', 3, '#33201a');
  ell(g, POT[0], POT[1] + 1, 77, 31); g.fillStyle = '#1c1013'; g.fill();
  for (let i = 0; i < 7; i += 1) {
    const p = (t / 900 + i / 7) % 1;
    ell(g, 130 + ((i * 43) % 100), 182 + ((i * 17) % 20), 2 + p * 6, 1 + p * 3); g.strokeStyle = `rgba(255,190,120,${0.5 * (1 - p)})`; g.lineWidth = 2; g.stroke();
  }
  if (!lid) return;
  g.save(); g.translate(180, 160 + Math.sin(t / 90) * 0.7); g.rotate(-0.08); // 半分ずらしたふた
  g.beginPath(); g.moveTo(-20, 0); g.bezierCurveTo(-14, -40, 78, -44, 88, 0); g.bezierCurveTo(80, 18, -12, 18, -20, 0); P(g, lin(g, -36, 14, '#9b6c56', '#6b4334'), 3, '#33201a');
  ell(g, 34, -34, 13, 7); P(g, '#7d5140', 3, '#33201a'); g.restore();
}
function steam(g, t) {
  for (let i = 0; i < 9; i += 1) {
    const p = (t / 4200 + i / 9) % 1, r = 16 + p * 32;
    glow(g, 180 + Math.sin(i * 2.4 + p * 4) * 52, 186 - p * 150, r, '255,240,220', 0.17 * Math.sin(p * Math.PI));
  }
}
// 席 i の札の場所と、引き上げた具の場所。見ている人が手前のまん中
function placeOf(i, n, view) {
  const a = Math.PI / 2 + (((i - view + n) % n) / n) * TAU;
  const c = Math.cos(a), s = Math.sin(a);
  return { x: 180 + c * 154, y: 214 + s * (s > 0 ? 144 : 156) + Math.abs(c) * 14, ix: 180 + c * 104, iy: 206 + s * 96 };
}
// 引き上げた具の行き先。あーん（x.to）では食べさせる相手の前へ。相手が自分で引いた具と重ならないよう、鍋のまん中へ寄せて横にずらす
function mouthOf(x, n, view, size) {
  if (x.to === undefined) return placeOf(x.p, n, view);
  const a = placeOf(x.to, n, view);
  return { ...a, ix: a.ix + (a.ix > 200 ? -1 : 1) * size * 0.75, iy: a.iy + (POT[1] - a.iy) * 0.35 };
}
export function drawPot(g, { t, ms, seats, view, lid, drawn, drops }) {
  const n = seats.length;
  const size = n <= 4 ? 66 : n <= 6 ? 58 : n <= 8 ? 50 : 45;
  room(g, t);
  pot(g, t, lid);
  for (const d of drops) { // だれかが具を入れた: 何かは分からない黒い包みが鍋へ飛ぶ
    const at = placeOf(d.p, n, view), q = clamp(d.ms / 600);
    const x = at.x + (POT[0] - at.x) * q, y = at.y + (POT[1] - at.y) * q - Math.sin(q * Math.PI) * 60;
    g.globalAlpha = q > 0.92 ? (1 - q) / 0.08 : 1;
    ell(g, x, y, 14, 13); P(g, '#1a0f12', 2.5, '#e7c79a'); outlined(g, '？', x, y, 14, '#e7c79a'); g.globalAlpha = 1;
  }
  const up = ease(clamp(ms / UP_MS)), open = clamp((ms - REVEAL_MS) / 180);
  const back = [...drawn].sort((a, b) => placeOf(a.p, n, view).iy - placeOf(b.p, n, view).iy); // 奥の人から描く
  for (const x of back) {
    const at = placeOf(x.p, n, view), to = mouthOf(x, n, view, size);
    const shake = x.weird && open ? Math.sin(ms / 28) * 4 * Math.max(0, 1 - (ms - REVEAL_MS) / 600) : 0;
    const px = POT[0] + (to.ix - POT[0]) * up + shake, py = POT[1] + (to.iy - POT[1]) * up - Math.sin(up * Math.PI) * 34;
    const z = size * (0.5 + 0.5 * up) * (1 + 0.22 * Math.sin(open * Math.PI));
    sticks(g, at.x, at.y, px, py, seats[x.p].color);
    if (open) glow(g, px, py, size * 0.95, x.weird ? '255,90,70' : '255,232,170', 0.75 * open);
    if (open < 1) { g.globalAlpha = clamp(ms / 200); g.drawImage(shadeOf(x.k), px - (z * 80) / 150, py - (z * 80) / 150, (z * 160) / 150, (z * 160) / 150); g.globalAlpha = 1; }
    if (open) { g.globalAlpha = open; drawItem(g, x.k, px, py, z); g.globalAlpha = 1; }
  }
  steam(g, t);
  seats.forEach((s, i) => {
    const at = placeOf(i, n, view);
    const [cx, w] = label(g, s.name, at.x, at.y, s.color, { max: 66, off: s.off, ring: s.me });
    if (!s.ok) return;
    const ok = Math.min(SCENE_W - 10, cx + w / 2 - 1); // 右の端の席の丸が、絵の外で切れないように（2027-01-02）
    ell(g, ok, at.y - 9, 8, 8); P(g, '#2f8a4a', 1.5, '#fff'); g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(ok - 4, at.y - 9); g.lineTo(ok - 1, at.y - 6); g.lineTo(ok + 4, at.y - 12); g.stroke();
  });
  seats.forEach((s, i) => { // この回の点（名前の札の下。手前の自分だけは札の上）
    if (!s.sub) return;
    const at = placeOf(i, n, view), size = n <= 6 ? 16 : 14;
    outlined(g, s.sub, Math.min(SCENE_W - 26, Math.max(26, at.x)), at.y + (i === view ? -20 : 19), s.bad ? size - 3 : size, s.bad ? '#ff9d8f' : '#ffe08a');
  });
  if (!open) return;
  // 入れた人の名前と点は、いちばん上に（点は、となりの名前の札に隠れないよう最後に描く）
  for (const x of back) { const at = mouthOf(x, n, view, size); if (x.from) label(g, `入れた: ${x.from.name}`, at.ix, at.iy + size * 0.5, x.from.color, { size: 10, max: 84 }); }
  for (const x of back) {
    const at = mouthOf(x, n, view, size), side = at.ix > 200 ? -1 : 1;
    if (x.to !== undefined) { outlined(g, x.text, at.ix, at.iy + size * (x.from ? 0.82 : 0.4), 14, x.weird ? '#ff9d8f' : '#ffe08a'); continue; } // あーん: 相手が自分で引いた具の字と重ならないよう、具の下の方に短く出す
    outlined(g, x.text, at.ix + side * size * 0.5, at.iy - size * 0.46, x.weird ? 14 : 18, x.weird ? '#ff9d8f' : '#ffe08a');
  }
}
