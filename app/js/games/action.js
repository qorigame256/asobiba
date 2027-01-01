// アクションの4つ（弾幕回避・玉入れ・間違い探し・2色爆弾サバイバル）で共通に使う小道具。
// 遊んでいる間はページを動かさない（style.css の .ac-live）。絵は canvas に描き、画面の高さに収まる大きさにする。

// 席ごとの色（10人まで）
export const SEAT_COLORS = ['#e04b3c', '#2f6fb3', '#3a9d55', '#e8a913', '#8e44ad', '#16a3a3', '#d35400', '#c2185b', '#6d7f00', '#5d6d7e'];

// canvas を、横 1 : 縦 aspect の比で、幅いっぱいかつ画面の下にはみ出さない大きさにする。
// 返り値は 1（盤の横幅）あたりの画面上の点の数。below = canvas の下に残したい高さ（説明の行など）
export function fitCanvas(canvas, ctx, aspect, { maxW = 520, below = 20 } = {}) {
  const box = canvas.parentElement;
  const top = canvas.getBoundingClientRect().top;
  const room = Math.max(240, window.innerHeight - top - below);
  const width = Math.max(200, Math.min(box?.clientWidth || 340, maxW, room / aspect));
  const height = width * aspect;
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return width;
}

// 始まる前に、遊ぶ場（el）が画面の縦の真ん中に来るようにページを送る（的の早押しで 2026-10-30、弾幕回避で 2026-11-16 本人の依頼）。
// ページの下が足りずに真ん中まで送れないときは、空の spacer をのばす。描き直しの途中で長さを測らない決まり（CLAUDE.md）のため、描き終わってから呼ぶ（setTimeout）
export function centerInView(el, spacer) {
  if (!el.isConnected) return;
  const r = el.getBoundingClientRect();
  const want = window.scrollY + r.top + r.height / 2 - window.innerHeight / 2;
  // 画面より短いページの scrollHeight は画面の高さのままなので、ページの本当の高さ（offsetHeight）で数える（余白が足りず、真ん中まで送れなかった）
  const page = document.documentElement;
  const max = (page.scrollHeight > window.innerHeight ? page.scrollHeight : page.offsetHeight) - window.innerHeight;
  if (want > Math.max(0, max)) spacer.style.height = Math.ceil(want - max) + 'px';
  window.scrollTo(0, Math.max(0, want));
}

// ポインター（指・マウス）の位置を、盤の座標（横 0〜1）にする
export function toBoard(canvas, e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: ((e.clientY - r.top) / r.width) };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
