// 雪合戦。赤と白の2チームが、上から見た雪原の半分ずつに分かれて雪玉を投げ合う。2〜10人・足りない分は CPU。
// 2026-11-09 本人の決定（Claude が出した12の新しいゲームの案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - 自分の陣地を押すとそこへ歩き、相手の陣地を押すとそこへ向けて雪玉がまっすぐ飛ぶ（指1本・マウスだけで遊べる）。
//   - 雪玉を作るのに約1秒かかる（連打できない）。陣地には壊れない雪の壁があり、裏に隠れると雪玉を防げる。
//   - 当たるとライフが1減り、0で脱落。相手チームを全員倒したら勝ち。90秒で決まらなければ、残りのライフの合計が多いチームの勝ち（同じなら引き分け）。
//   - 人数は玉入れと同じく、待合室で全員の数を偶数にそろえ、足りない分は CPU（evenTeams）。
// Claude の判断:
//   - チームは席の番号で決める（偶数の席が赤、奇数の席が白。玉入れと同じ）。自分のチームがいつも画面の下に来るよう、白の人の画面は上下左右を回して描く。
//   - 詳細設定「ライフ」1・3（最初）・5、「時間」60・90（最初）・120秒（どちらも大縄とび・玉入れと同じ形。おまかせで抽選しない（KEEP_KEYS の lives・time））。
//   - 当たったあと1.5秒は当たらない（点滅する）。味方の雪玉には当たらない。雪玉は壁に当たると消える（自分の陣地の壁にも当たる）。
//   - CPU は弱め: 1.6〜3秒に1回（自分の陣地の壁でふさがれているときは投げずに場所を変える）、生きている相手を1人選んで横に ±0.13・縦に ±0.08 ずらして投げ、近づく雪玉を35%だけ横へよける。半分は壁の裏へ歩く。
//   - 歩く速さ・雪玉の速さ・壁の置き場所は下の数のとおり。雪玉が自分の陣地の端から相手の陣地の端まで行くのに約1.4秒かかるので、見てからよけられる。
// 作り（通信。弾幕回避・2色爆弾と同じ考え方で、ホストが有利にならないようにした）:
//   - 自分の位置と投げた雪玉は見た目だけの中身として送りっぱなしにする（o.stream / onStream。0.2秒ごと（SEND_MS）。雪玉は投げた瞬間でなく、次の位置の知らせに相乗りさせる。SEND_MS の所のわけ）。
//   - 当たったかは「当てられた人の端末」が自分の画面で決め、手 { t: 'hit', k, by, b } で送る（自分の画面でよけたら当たらない）。
//     k は何回目の当たりか（局面の hits[p] と違う手は弾く。同じ当たりが2回届いても1回だけ数える）、by は投げた人、b は雪玉の印（ほかの画面でその雪玉を消す。同じ印の当たりは1人分だけ数える＝局面の used）。
//     局面の当たりの数が端末の数より少ないあいだは0.5秒ごとに送り直す（2色爆弾・金魚すくいと同じわけ。ゲストの手がすれ違って消えることがある）。
//   - 雪玉の通り道と壁は全員同じなので、壁で消えるのはどの画面でも同じ。投げた人の画面と当てられた人の画面で、人の位置は通信の分だけずれる。
//   - CPU（と部屋を出た人の席）はホストの端末が動かし、当たりもホストの画面で決める（cpu() が当たりを手にする）。CPU の位置と雪玉はホストが送る。
// 2026-11-09 の37回目の案（本人が選んだ。分かれ目は Claude の判断）:
//   - 詳細設定「壁の数」（鍵は walls）: なし・3つ（最初。前と同じ置き場所）・5つ（3つに、真ん中の壁と同じ段の左右の端寄りに1つずつ足す）。
//     遊び方の違いなのでおまかせで抽選してよい。壁なしでは CPU は壁の裏へ歩かず、いつも空いた所へ歩く。
//   - 壁はモジュールの walls に持ち、render と cpu が対局の詳細設定に合わせる（useWalls）。歩く・雪玉・描く・CPU は全部これを見る。
// 2026-12-07 の55回目の案（本人が選んだ。分かれ目は Claude の判断。action-games.md の「雪合戦」）:
//   - 詳細設定「助け合い」（鍵は rescue）: やられた味方はその場に倒れて残り、生きている味方が歩いて触ると、ライフ1で起き上がる（起き上がれるのは1人1回まで）。
//     触ったかは、起こす人の端末が自分の画面で決めて手 { t: 'rescue', q } にする（当たりと同じく、動いている人の画面で決める）。CPU が起こすのはホストの画面で決める（cpu()）。
//     倒れた人の位置は、各画面で最後に見えた所（送りっぱなしの位置の最後）。起き上がった人は倒れた所から続け、当たらない時間（SAFE_MS）が付く。
//     片方のチームが全員やられたらその場で終わるのは今までどおり（最後の1人が倒れたら起こす人はいない）。90秒で決まらないときの「残りのライフの合計」には起き上がった分も入る。
//     CPU は、起こせる味方が倒れていると、歩く先を選ぶときに6割でそこへ歩く。
//     ありのときだけ局面に rev（席ごとに起き上がった回数）を持ち、ライフの上限は 決めたライフ＋rev（capOf）。なしでは局面の形も rules も前と同じ。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready →(3秒)→ go → play →(時間＋待ち)→ end。片方のチームが全員脱落したら、その手で end。
// 手: { p: -1, t: 'go' | 'end' } / { p, t: 'hit', k, by, b } / { p, t: 'rescue', q }（助け合いのときだけ）

import { since, scoreChips, teamIntro, cutName } from './party.js';
import { fitCanvas, toBoard, clamp } from './action.js';

export const H = 1.3;
export const MID = H / 2;
export const PR = 0.035; // 人の半径
export const BR = 0.02; // 雪玉の半径
export const WALK = 0.32; // 歩く速さ（盤の横幅 / 秒）
export const BALL_V = 0.8; // 雪玉の速さ
export const RELOAD_MS = 1000;
export const SAFE_MS = 1500;
const READY_MS = 3000;
const GRACE_MS = 1500;
// 位置を送る間隔。2026-11-19 に 100ms から広げた（本人の選択「送る数を上限より下げる」）: 中継サーバーは1つの接続から区切られた1秒に10通までしか配らず、
// 超えた分は当たりの手ごと捨てる（net.js の「送る数の見張り」）。位置は1秒に5通にして、当たりの手・部屋の ping と重なってもどの1秒も net.js の QOS0_PER_WINDOW（8通）を超えないようにする。
// 2026-11-20 に 150ms から 200ms に広げ、投げた雪玉を別に送るのをやめて位置の知らせに相乗りさせた（本人の承認「推奨どおり直す」）: 1秒に60回描き替える端末では
// 位置だけで1秒に6通、ホストは CPU の雪玉も1つずつ送って直近1秒に13通まで送り、見張りが12秒に30通捨てていた（tools/send-rate.mjs）。捨てられた雪玉はほかの画面に出ず、当たらなかった。
// 相乗りの雪玉は送る時のいまの位置で送る（投げた時の位置で送ると、待った分だけ相手の画面で遅れて届く。いまの位置なら届く時刻は前と同じで、
// 相手の画面では投げた直後の最大0.2秒ぶんが見えず、少し進んだ所から出てくる）。待つ間に壁などで消えた雪玉は送らない。
// 雪玉が乗った知らせだけは届くまで送り直す送り方（qos 1）にする（直した最初の形で、当たりの手・部屋の ping と重なった1秒に雪玉の乗った1通が捨てられたため）
const SEND_MS = 200;
const RESEND_MS = 500;
export const TEAM = ['赤', '白'];
const TEAM_COLOR = ['#e04b3c', '#f4f4f4'];
const TEAM_EDGE = ['#8f2318', '#555'];
export const teamOf = (p) => p % 2;

// 壁（赤の陣地の分。白の陣地は真ん中を中心に回した形）。詳細設定「壁の数」で なし・3つ（最初。前と同じ）・5つ
const WALLS3 = [
  { x: 0.12, y: 0.8, w: 0.2, h: 0.045 },
  { x: 0.68, y: 0.8, w: 0.2, h: 0.045 },
  { x: 0.4, y: 1.0, w: 0.2, h: 0.045 },
];
const WALLS5 = [...WALLS3, { x: 0.04, y: 1.0, w: 0.16, h: 0.045 }, { x: 0.8, y: 1.0, w: 0.16, h: 0.045 }];
const both = (ws) => [...ws, ...ws.map((r) => ({ x: 1 - r.x - r.w, y: H - r.y - r.h, w: r.w, h: r.h }))]; // 前の半分が赤・後ろの半分が白
export const wallCountOf = (rules) => ([0, 3, 5].includes(Number(rules?.walls)) ? Number(rules.walls) : 3);
export const wallsOf = (rules) => both([[], [], [], WALLS3, [], WALLS5][wallCountOf(rules)]);
export const WALLS = wallsOf({}); // 最初の3つ（自動確認の目安）
// いま遊んでいる対局の壁。全員同じ詳細設定なので、どの端末でも同じ壁になる（render と cpu が対局の詳細設定に合わせる）
let walls = WALLS;
export const useWalls = (rules) => { walls = wallsOf(rules); return walls; };

const livesOf = (s) => ([1, 3, 5].includes(Number(s.rules.lives)) ? Number(s.rules.lives) : 3);
const durOf = (s) => ([60, 90, 120].includes(Number(s.rules.time)) ? Number(s.rules.time) : 90);
const goKey = (s) => `yuki:${s.seed}:go`;
const clone = (s) => ({ ...s, hits: s.hits.slice(), got: s.got.slice(), dead: s.dead.slice(), hitB: s.hitB.slice(), used: (s.used ?? []).slice(), ...(s.rev ? { rev: s.rev.slice() } : {}) });
export const aliveOf = (s, t) => s.dead.map((d, p) => (!d && teamOf(p) === t ? p : -1)).filter((p) => p >= 0);
// 席 p が何回当たったら脱落するか（助け合いで起き上がった分だけ増える）
export const capOf = (s, p) => livesOf(s) + (s.rev?.[p] ?? 0);
// 助け合い: 起こせる人（倒れていて、まだ起き上がっていない人）か
export const canRaise = (s, q) => !!s.rev && s.dead[q] && s.rev[q] < 1;
export const RAISE_D = PR * 2.3; // 倒れた味方に触ったと見る近さ（中心どうし）
// チームごとの残りのライフの合計
export const lifeSums = (s) => [0, 1].map((t) => s.hits.reduce((a, h, p) => a + (teamOf(p) === t ? Math.max(0, capOf(s, p) - h) : 0), 0));

// 始めの立ち位置（チームの中の並び順で横に散らす）
export function spawnOf(p, n) {
  const t = teamOf(p);
  const m = Math.ceil((n - t) / 2);
  const i = Math.floor(p / 2);
  const x = (i + 1) / (m + 1);
  return t === 0 ? { x, y: H - 0.13 } : { x: 1 - x, y: 0.13 };
}

// 円と四角の重なり。重なっていれば押し出す向きと深さを返す
function circleRect(x, y, r, w) {
  const cx = clamp(x, w.x, w.x + w.w);
  const cy = clamp(y, w.y, w.y + w.h);
  const dx = x - cx; const dy = y - cy;
  const d = Math.hypot(dx, dy);
  if (d >= r) return null;
  if (d > 1e-6) return { nx: dx / d, ny: dy / d, depth: r - d };
  // 中心が四角の中: いちばん近い辺から出す
  const opts = [[-1, 0, x - w.x], [1, 0, w.x + w.w - x], [0, -1, y - w.y], [0, 1, w.y + w.h - y]].sort((a, b) => a[2] - b[2]);
  return { nx: opts[0][0], ny: opts[0][1], depth: opts[0][2] + r };
}

// 人を目的地へ dt 秒歩かせ、自分の陣地の中・壁の外に収める
export function walk(pl, team, dt) {
  if (pl.tx !== undefined) {
    const dx = pl.tx - pl.x; const dy = pl.ty - pl.y;
    const d = Math.hypot(dx, dy);
    const st = WALK * dt;
    if (d <= st) { pl.x = pl.tx; pl.y = pl.ty; pl.tx = undefined; pl.ty = undefined; }
    else { pl.x += (dx / d) * st; pl.y += (dy / d) * st; }
  }
  pl.x = clamp(pl.x, PR, 1 - PR);
  pl.y = team === 0 ? clamp(pl.y, MID + PR, H - PR) : clamp(pl.y, PR, MID - PR);
  for (const w of walls) {
    const c = circleRect(pl.x, pl.y, PR, w);
    if (c) { pl.x += c.nx * c.depth; pl.y += c.ny * c.depth; }
  }
}

// 雪玉を dt 秒進める。壁に当たるか雪原の外へ出たら false
export function stepBall(b, dt) {
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.x < -BR || b.x > 1 + BR || b.y < -BR || b.y > H + BR) return false;
  return !walls.some((w) => circleRect(b.x, b.y, BR, w));
}
// 雪玉が自分の陣地の壁に当たらずに真ん中の線を越えるか（CPU が壁の裏から自分の壁へ投げないように）
export function crossesMid(ball) {
  const b = { ...ball };
  const down = b.vy > 0;
  for (let i = 0; i < 300; i++) {
    if (!stepBall(b, 0.01)) return false;
    if (down ? b.y > MID : b.y < MID) return true;
  }
  return false;
}
export const touches = (b, pl) => Math.hypot(b.x - pl.x, b.y - pl.y) < PR + BR;

// (x, y) から (tx, ty) へ向けて投げる雪玉（人のふちから出す）
export function throwBall(x, y, tx, ty) {
  const dx = tx - x; const dy = ty - y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d; const uy = dy / d;
  return { x: x + ux * (PR + BR), y: y + uy * (PR + BR), vx: ux * BALL_V, vy: uy * BALL_V };
}

/* ---------- 画面 ---------- */

let ui = null;
export const sims = new Map(); // CPU の動き（ホストの端末だけ。鍵は `${seed}:${席}`）

const simKey = (s, p) => `${s.seed}:${p}`;
// CPU が動かさなくなった席（観戦の人が入った・出た人が戻った）の CPU の動きを捨てる（ホストの step が毎回呼ぶ）。
// 残すと、その席の人から届く位置を捨てて止まって見え、またその席を CPU が代わると古い当たりの数を使い続けて当たりが手にならない（2026-11-09 Codex の点検）。
// 最後の位置は見た目の位置（ghosts）へ移し、また CPU が代わるときは cpu() が今の当たりの数と位置から作り直す。
export function releaseSims(s, o, ghosts) {
  for (let p = 0; p < s.n; p++) {
    const c = o.cpu?.[p] ? null : sims.get(simKey(s, p));
    if (!c) continue;
    ghosts?.set(p, { x: c.x, y: c.y });
    sims.delete(simKey(s, p));
  }
}
const playing = (s) => s.phase === 'play' && since(goKey(s)) / 1000 < durOf(s);

// 盤の座標 ↔ 画面の座標（白の人は上下左右を回す）
const view = (x, y) => (ui.flip ? [1 - x, H - y] : [x, y]);

function posOf(p) {
  if (p === ui.me) return ui.self;
  const c = sims.get(simKey(ui.cur.s, p));
  if (c) return c;
  return ui.ghosts.get(p) ?? null;
}

function draw() {
  const { s, o } = ui.cur;
  const ctx = ui.ctx;
  const k = ui.scale;
  const now = performance.now();
  // 名前は足もとに出す（自分は雪玉の用意の輪の外側。2026-11-17 見た目の点検）。下のふちに立つと盤の外へ切れるので、そのときは頭の上（ライフの点の上）に出す（2027-01-01）
  const underOf = (p) => (p === ui.me ? 0.042 : 0.032);
  const nameUp = (y, p) => (y + PR + underOf(p)) * k + 3 > H * k;
  // あと1回でおしまいのとき、盤のふちが赤く光る（2026-11-24 本人の選択「もっと控えめに」。style.css の .ac-canvas.pinch）。ライフが2つ以上の設定のときだけ
  ui.canvas.classList.toggle('pinch', playing(s) && ui.me !== null && !ui.out && !s.dead[ui.me] && livesOf(s) > 1 && capOf(s, ui.me) - ui.hits.length === 1);
  // 雪原
  ctx.fillStyle = '#eef6fb';
  ctx.fillRect(0, 0, k, k * H);
  // 自分の側を少し色づける
  ctx.fillStyle = 'rgba(120, 170, 220, .10)';
  ctx.fillRect(0, MID * k, k, MID * k);
  ctx.strokeStyle = '#9fb8cc';
  ctx.setLineDash([k * 0.02, k * 0.015]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, MID * k);
  ctx.lineTo(k, MID * k);
  ctx.stroke();
  ctx.setLineDash([]);
  // 壁
  for (const w of walls) {
    const [ax, ay] = view(w.x, w.y);
    const [bx, by] = view(w.x + w.w, w.y + w.h);
    const x0 = Math.min(ax, bx) * k; const y0 = Math.min(ay, by) * k;
    const ww = Math.abs(bx - ax) * k; const hh = Math.abs(by - ay) * k;
    ctx.fillStyle = 'rgba(80, 110, 140, .18)';
    // 影も壁と同じ丸い形にする（2026-11-17 見た目の点検。角ばった影が丸い壁の下からはみ出していた）
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x0 + 2, y0 + 4, ww, hh, hh / 2);
    else ctx.rect(x0 + 2, y0 + 4, ww, hh);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#a9c2d6';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x0, y0, ww, hh, hh / 2);
    else ctx.rect(x0, y0, ww, hh);
    ctx.fill();
    ctx.stroke();
  }
  // 歩いていく先の印
  if (ui.self && ui.self.tx !== undefined) {
    const [x, y] = view(ui.self.tx, ui.self.ty);
    ctx.strokeStyle = 'rgba(47, 111, 179, .6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x * k, y * k, PR * 0.6 * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 人
  for (let p = 0; p < s.n; p++) {
    // 助け合い: 倒れた人をその場に灰色で残す。自分のチームで起こせる人には ✚ の輪（触ると起き上がる）
    if (s.dead[p] && s.rev) {
      const pl = posOf(p);
      if (pl) {
        const g = pl.dx !== undefined ? [pl.dx, pl.dy] : [pl.x, pl.y];
        const [x, y] = view(g[0], g[1]);
        const help = canRaise(s, p) && ui.me !== null && teamOf(p) === ui.team && s.phase === 'play';
        ctx.beginPath();
        ctx.ellipse(x * k, y * k, PR * 1.15 * k, PR * 0.7 * k, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(150, 160, 170, .55)';
        ctx.fill();
        if (help) {
          const pulse = ui.calm ? 0 : (Math.sin(now / 250) + 1) / 2;
          ctx.strokeStyle = '#3a9d55';
          ctx.lineWidth = 2;
          ctx.setLineDash([k * 0.012, k * 0.01]);
          ctx.beginPath();
          ctx.arc(x * k, y * k, (RAISE_D + pulse * 0.01) * k, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#3a9d55';
          ctx.font = `bold ${Math.max(12, k * 0.04)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('✚', x * k, (y + 0.012) * k);
        }
      }
      continue;
    }
    if (s.dead[p] || (p === ui.me && ui.out)) continue;
    const pl = posOf(p);
    if (!pl) continue;
    const g = pl.dx !== undefined ? [pl.dx, pl.dy] : [pl.x, pl.y];
    const [x, y] = view(g[0], g[1]);
    const t = teamOf(p);
    const safe = (p === ui.me ? ui.safeUntil : (ui.blink.get(p) ?? 0)) > now;
    if (safe && !ui.calm && Math.floor(now / 120) % 2) ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(x * k, y * k, PR * k, 0, Math.PI * 2);
    ctx.fillStyle = TEAM_COLOR[t];
    ctx.fill();
    ctx.lineWidth = p === ui.me ? 3 : 1.5;
    ctx.strokeStyle = p === ui.me ? '#2f6fb3' : TEAM_EDGE[t];
    ctx.stroke();
    ctx.globalAlpha = 1;
    // 残りのライフ（頭の上の小さな点）
    const left = Math.max(0, capOf(s, p) - s.hits[p]);
    for (let i = 0; i < left; i++) {
      ctx.beginPath();
      ctx.arc((x + (i - (left - 1) / 2) * 0.018) * k, (y - PR - 0.014) * k, 0.006 * k, 0, Math.PI * 2);
      ctx.fillStyle = '#e04b3c';
      ctx.fill();
    }
    // 名前（自分は「あなた」）
    ctx.font = `${Math.max(10, k * 0.03)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#334';
    const nm = p === ui.me ? 'あなた' : cutName(o.names?.[p], 6);
    const nw = ctx.measureText(nm).width / 2 + 2; // 横は盤のふちで切れないよう中へ寄せる（2027-01-01）
    ctx.fillText(nm, clamp(x * k, nw, k - nw), (nameUp(y, p) ? y - PR - 0.03 : y + PR + underOf(p)) * k);
    // 雪玉の用意（自分だけ。輪が一周したら投げられる）
    if (p === ui.me && playing(s)) {
      const r = clamp((now - ui.lastThrow) / RELOAD_MS, 0, 1);
      ctx.strokeStyle = r >= 1 ? '#3a9d55' : '#9fb8cc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x * k, y * k, (PR + 0.008) * k, -Math.PI / 2, -Math.PI / 2 + r * Math.PI * 2);
      ctx.stroke();
    }
  }
  // 雪玉
  for (const b of ui.balls) {
    const [x, y] = view(b.x, b.y);
    ctx.beginPath();
    ctx.arc(x * k, y * k, BR * k, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = teamOf(b.from) === 0 ? '#e04b3c' : '#6b7c8c';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // 当たったときの雪しぶき
  ui.puffs = ui.puffs.filter((q) => now - q.at < 500);
  for (const q of ui.puffs) {
    const [x, y] = view(q.x, q.y);
    const a = (now - q.at) / 500;
    ctx.globalAlpha = 1 - a;
    ctx.fillStyle = q.raise ? '#3a9d55' : q.hit ? '#ffd43b' : '#ffffff'; // raise: 助け合いで起き上がった
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc((x + Math.cos(ang) * a * 0.05) * k, (y + Math.sin(ang) * a * 0.05) * k, 0.008 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // だれの雪玉か（2026-11-24 本人の選択。UI・UX の11回目。action-games.md）: 自分が当てられたとき・自分が当てたときに、投げた人と当てられた人を
  // 点線で結び、「◯◯の雪玉！」「◯◯に当てた！」を 1.3秒出す。出すのは当てられた人と投げた人の画面だけ。
  if (ui.fx && now - ui.fx.at < 1300) {
    const at = (p) => { const pl = posOf(p); if (!pl) return null; return view(pl.dx !== undefined ? pl.dx : pl.x, pl.dy !== undefined ? pl.dy : pl.y); };
    const a = at(ui.fx.from); const b = at(ui.fx.to);
    if (a && b) {
      const hitMe = ui.fx.to === ui.me;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1300 - (now - ui.fx.at)) / 300);
      ctx.strokeStyle = '#e8590c';
      ctx.lineWidth = 2;
      ctx.setLineDash([k * 0.02, k * 0.014]);
      ctx.beginPath();
      ctx.moveTo(a[0] * k, a[1] * k);
      ctx.lineTo(b[0] * k, b[1] * k);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(a[0] * k, a[1] * k, (PR + 0.012) * k, 0, Math.PI * 2);
      ctx.stroke();
      const nm = cutName(o.names?.[hitMe ? ui.fx.from : ui.fx.to], 6);
      const label = hitMe ? nm + 'の雪玉！' : nm + 'に当てた！';
      ctx.font = `bold ${Math.max(12, k * 0.04)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
      ctx.textAlign = 'center';
      const w = ctx.measureText(label).width + k * 0.03;
      // 横は盤の中へ寄せる（2026-11-24 の2回目の Codex の点検）。上のほうの人では名前の下に出す（頭の上だと、左の隅のチームのライフの字と重なって名前が読めない・上のふちで本人が隠れる。2027-01-01）
      const lx = clamp(b[0] * k, w / 2 + 2, k - w / 2 - 2); const ly = (b[1] < 0.2 ? b[1] + PR + 0.085 : b[1] - PR - (nameUp(b[1], hitMe ? ui.me : ui.fx.to) ? 0.08 : 0.05)) * k;
      ctx.fillStyle = '#e8590c';
      ctx.fillRect(lx - w / 2, ly - k * 0.034, w, k * 0.048);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, lx, ly);
      ctx.restore();
    }
  }
  // 上の文字: 残りのライフの合計と時間
  const sums = lifeSums(s);
  const mine = ui.flip ? 1 : 0;
  // チームのライフは左の隅（真ん中の下は自分の始めの立ち位置と重なるため）
  ctx.font = `bold ${Math.max(13, k * 0.045)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334';
  ctx.fillText(`${TEAM[1 - mine]} ❤${sums[1 - mine]}`, k * 0.025, k * 0.055);
  ctx.fillText(`${TEAM[mine]} ❤${sums[mine]}`, k * 0.025, (H - 0.018) * k);
  ctx.textAlign = 'center';
  ctx.font = `${Math.max(12, k * 0.038)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  let text = '';
  if (s.phase === 'ready') {
    const left = Math.ceil((READY_MS - since(`yuki:${s.seed}:ready`)) / 1000);
    ctx.font = `bold ${k * 0.16}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.fillStyle = '#2f6fb3';
    ctx.fillText(left > 0 ? String(left) : 'スタート！', k / 2, (MID + 0.06) * k);
  } else if (s.phase === 'end') text = 'おしまい！';
  else {
    const t = since(goKey(s)) / 1000;
    text = t < durOf(s) ? `残り ${Math.ceil(durOf(s) - t)}秒` : 'そこまで！';
  }
  if (text) { ctx.fillStyle = '#556'; ctx.fillText(text, k / 2, (MID - 0.015) * k); }
  if (ui.me !== null && ui.out && s.phase !== 'end') {
    ctx.font = `bold ${Math.max(13, k * 0.045)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.fillStyle = '#c0392b';
    ctx.fillText(s.rev && canRaise(s, ui.me) ? 'やられた！ 味方が触れば起き上がれる' : 'やられた！ 仲間を応援しよう', k / 2, (MID + 0.12) * k);
  }
}

// CPU を1人分 dt 秒動かす（ホストの端末だけ）
function stepCpu(c, p, s, dt, now) {
  const t = teamOf(p);
  if (now >= c.nextMove) {
    c.nextMove = now + 1200 + Math.random() * 1400;
    const per = walls.length / 2; // 1チームの壁の数
    // 助け合い: 起こせる味方が倒れていたら、6割でそこへ歩く
    const down = s.rev ? [...Array(s.n).keys()].filter((q) => q !== p && teamOf(q) === t && canRaise(s, q) && posOf(q)) : [];
    if (down.length && Math.random() < 0.6) {
      const f = posOf(down[Math.floor(Math.random() * down.length)]);
      c.tx = f.x;
      c.ty = f.y;
    } else if (per > 0 && Math.random() < 0.5) {
      // 自分の陣地の壁の裏（真ん中から遠い側）へ
      const w = walls[t * per + Math.floor(Math.random() * per)];
      c.tx = w.x + Math.random() * w.w;
      c.ty = t === 0 ? w.y + w.h + PR + 0.01 : w.y - PR - 0.01;
    } else {
      c.tx = 0.1 + Math.random() * 0.8;
      c.ty = t === 0 ? MID + 0.1 + Math.random() * (MID - 0.18) : 0.08 + Math.random() * (MID - 0.18);
    }
  }
  // 近づいてくる雪玉を、ときどき横へよける
  for (const b of ui.balls) {
    if (teamOf(b.from) === t || c.seen.has(b.id)) continue;
    const rx = c.x - b.x; const ry = c.y - b.y;
    const along = (rx * b.vx + ry * b.vy) / BALL_V; // 雪玉の進む向きに、あとどれだけ先にいるか
    if (along < 0 || along > 0.25) continue;
    const side = (rx * b.vy - ry * b.vx) / BALL_V; // 通り道からの横のずれ
    if (Math.abs(side) > PR + BR + 0.02) continue;
    c.seen.add(b.id);
    if (Math.random() < 0.35) {
      const sgn = side >= 0 ? 1 : -1;
      c.tx = c.x + (b.vy / BALL_V) * 0.15 * sgn;
      c.ty = c.y - (b.vx / BALL_V) * 0.15 * sgn;
      c.nextMove = now + 800;
    }
  }
  if (c.seen.size > 200) c.seen.clear();
  // 同じチームの CPU と重ならないように少し離す（同じ壁の裏へ集まって重なって見えたため）
  for (const [q, o2] of sims) {
    if (o2 === c || !q.startsWith(`${s.seed}:`) || o2.hits >= capOf(s, Number(q.split(':')[1])) || teamOf(Number(q.split(':')[1])) !== t) continue;
    const dx = c.x - o2.x; const dy = c.y - o2.y;
    const d = Math.hypot(dx, dy);
    if (d < PR * 2 && d > 1e-6) { c.x += (dx / d) * (PR * 2 - d) * 0.5; c.y += (dy / d) * (PR * 2 - d) * 0.5; }
  }
  walk(c, t, dt);
  // 投げる: 生きている相手を1人選び、少しずらして狙う
  if (now >= c.nextThrow) {
    c.nextThrow = now + 1600 + Math.random() * 1400;
    const foes = aliveOf(s, 1 - t).map((q) => posOf(q)).filter(Boolean);
    if (foes.length) {
      const f = foes[Math.floor(Math.random() * foes.length)];
      const ball = throwBall(c.x, c.y, f.x + (Math.random() - 0.5) * 0.26, f.y + (Math.random() - 0.5) * 0.16);
      if (crossesMid(ball)) addBall({ ...ball, id: `${p}:${c.tag}${c.thrown++}`, from: p }, true);
      else { c.nextMove = now; c.nextThrow = now + 500; } // 自分の陣地の壁でふさがれている: 投げずに場所を変える
    }
  }
}

function addBall(b, send) {
  if (ui.ids.has(b.id)) return;
  ui.ids.add(b.id);
  if (ui.ids.size > 600) ui.ids = new Set([...ui.ids].slice(-300));
  ui.balls.push(b);
  if (send) ui.outBalls.push(b); // 次の位置の知らせに相乗りさせる（SEND_MS の所のわけ）
}

function step() {
  const { s, o } = ui.cur;
  const now = performance.now();
  const dt = Math.min(0.05, (now - ui.last) / 1000);
  if (now - ui.last > 1000) ui.balls = []; // 裏にいた間に届いた雪玉が、戻った瞬間にまとめて飛んで当たらないように
  ui.last = now;
  const live = playing(s);
  releaseSims(s, o, ui.ghosts);
  const n = Math.max(1, Math.ceil(dt / 0.01));
  const cpus = live ? [...Array(s.n).keys()].filter((p) => !s.dead[p] && sims.has(simKey(s, p)) && o.cpu?.[p]) : [];
  for (let i = 0; i < n; i++) {
    const h = dt / n;
    if (ui.self && !ui.out && live) walk(ui.self, ui.team, h);
    for (const p of cpus) {
      const c = sims.get(simKey(s, p));
      if (c.hits < capOf(s, p)) stepCpu(c, p, s, h, now);
    }
    ui.balls = ui.balls.filter((b) => {
      if (!stepBall(b, h)) { ui.puffs.push({ x: b.x, y: b.y, at: now }); return false; }
      // 自分に当たったか（自分の画面で決める）
      if (ui.self && !ui.out && live && teamOf(b.from) !== ui.team && now >= ui.safeUntil && touches(b, ui.self)) {
        ui.hits.push({ by: b.from, b: b.id });
        ui.fx = { from: b.from, to: ui.me, at: now }; // だれの雪玉に当たったか（2026-11-24。draw の「だれの雪玉か」）
        ui.safeUntil = now + SAFE_MS;
        ui.puffs.push({ x: b.x, y: b.y, at: now, hit: true });
        if (ui.hits.length >= capOf(s, ui.me)) ui.out = true;
        sendHit(true);
        return false;
      }
      // CPU に当たったか（ホストの画面で決める）
      for (const p of cpus) {
        const c = sims.get(simKey(s, p));
        if (c.hits >= capOf(s, p) || teamOf(b.from) === teamOf(p) || now < c.safeUntil || !touches(b, c)) continue;
        c.hits += 1;
        c.hitList.push({ by: b.from, b: b.id });
        c.safeUntil = now + SAFE_MS;
        ui.blink.set(p, c.safeUntil);
        ui.puffs.push({ x: b.x, y: b.y, at: now, hit: true });
        return false;
      }
      return true;
    });
  }
  // ほかの人の位置はなめらかに追いかける
  for (const g of ui.ghosts.values()) {
    if (g.dx === undefined) { g.dx = g.x; g.dy = g.y; }
    g.dx += (g.x - g.dx) * 0.25;
    g.dy += (g.y - g.dy) * 0.25;
  }
  // 位置を送る（自分と、ホストなら CPU の分も）。前の知らせのあとに投げた雪玉も、まだ盤にあればいまの位置で一緒に送る
  // 助け合い: 自分が倒れた味方に触ったら、起こす手を送る（局面に入るまで0.5秒ごとに送り直す。同じ手が2回届いても、起き上がったあとは弾かれる）
  if (live && s.rev && ui.self && !ui.out && o.canMove) {
    for (let q = 0; q < s.n; q++) {
      if (q === ui.me || teamOf(q) !== ui.team || !canRaise(s, q)) continue;
      const f = posOf(q);
      if (!f || Math.hypot(f.x - ui.self.x, f.y - ui.self.y) > RAISE_D || now - (ui.raiseAt.get(q) ?? -1e9) < RESEND_MS) continue;
      ui.raiseAt.set(q, now);
      o.onMove({ t: 'rescue', q });
    }
  }
  if (live && now - ui.lastSend >= SEND_MS) {
    ui.lastSend = now;
    const a = [];
    if (ui.self && !ui.out) a.push([ui.me, +ui.self.x.toFixed(3), +ui.self.y.toFixed(3)]);
    for (const p of cpus) { const c = sims.get(simKey(s, p)); a.push([p, +c.x.toFixed(3), +c.y.toFixed(3)]); }
    const t = ui.outBalls.filter((b) => ui.balls.includes(b)).map((b) => [b.from, b.id, +b.x.toFixed(3), +b.y.toFixed(3), +b.vx.toFixed(3), +b.vy.toFixed(3)]);
    ui.outBalls = [];
    if (t.length) o.stream({ a, t }, true); // 雪玉が乗った知らせは届くまで送り直す（見張りに捨てられると、その雪玉はほかの画面に出ず当たらない）。数は位置の 200ms おきの中に収まる
    else if (a.length) o.stream({ a });
  }
  if (now - ui.lastHitSend > RESEND_MS) sendHit(false);
}

// まだ局面に入っていない自分の当たりを送る（1回に1つずつ。届かなかったら0.5秒ごとに送り直す）
function sendHit(force) {
  const { s, o } = ui.cur;
  if (ui.me === null || s.phase !== 'play' || !o.canMove) return;
  const k = s.hits[ui.me];
  // 先にほかの人に当たったと決まった雪玉（局面の used）の当たりは、送っても弾かれるので捨てる（残すと、そのあとの当たりが全部送れなくなる）
  let dropped = false;
  while (ui.hits[k] && s.used?.includes(ui.hits[k].b)) { ui.hits.splice(k, 1); dropped = true; }
  if (dropped && !s.dead[ui.me]) ui.out = ui.hits.length >= capOf(s, ui.me);
  const h = ui.hits[k];
  if (!h) return;
  if (!force && performance.now() - ui.lastHitSend < RESEND_MS) return;
  ui.lastHitSend = performance.now();
  o.onMove({ t: 'hit', k, by: h.by, b: h.b });
}

function loop(token) {
  if (ui !== token || !ui.canvas.isConnected) return;
  if (ui.wrap.clientWidth !== ui.boxW) resize();
  step();
  draw();
  requestAnimationFrame(() => loop(token));
}

function resize() {
  if (!ui?.canvas.isConnected) return;
  ui.scale = fitCanvas(ui.canvas, ui.ctx, H, { below: 24 });
  ui.boxW = ui.wrap.clientWidth;
}
if (typeof window !== 'undefined') window.addEventListener('resize', resize);

const okSeat = (q, n) => Number.isInteger(q) && q >= 0 && q < n;

export default {
  id: 'yuki',
  name: '雪合戦',
  icon: '☃️',
  desc: '赤と白に分かれて雪玉を投げ合う。壁に隠れてよけ、相手チームを全員倒そう',
  ready: true,
  multi: true,
  realtime: true,
  evenTeams: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'lives', label: 'ライフ', desc: '何回当たったら脱落するか', def: '3', choices: [['1', '1'], ['3', '3'], ['5', '5']] },
    { key: 'time', label: '時間', desc: '1回の勝負の長さ。決まらなければ残りのライフの合計で決める', def: '90', choices: [['60', '60秒'], ['90', '90秒'], ['120', '120秒']] },
    { key: 'walls', label: '壁の数', desc: '自分の陣地にある雪の壁の数。なしは打ち合い、5つは隠れ合いになる', def: '3', choices: [['0', 'なし'], ['3', '3つ'], ['5', '5つ']] },
    { key: 'rescue', label: '助け合い', desc: 'やられた味方はその場に倒れて残り、生きている味方が触ると、ライフ1で起き上がる（1人1回まで）', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const { rescue, ...rest } = rules; // 助け合いは rules に入れず、ありのときだけ局面に rev を持つ（なしでは前と同じ局面）
    const r = { lives: '3', time: '90', walls: '3', ...rest };
    const s = { n, seed, rules: r, phase: 'ready', hits: Array(n).fill(0), got: Array(n).fill(0), dead: Array(n).fill(false), hitB: Array(n).fill(null), used: [], step: 0 };
    return rescue === true ? { ...s, rev: Array(n).fill(0) } : s;
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'play' && !s.dead[p]; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'go' ? 'question' : null;
    if (m.t === 'rescue') return m.p === me || m.q === me ? 'correct' : null; // 助け合い: 起こした人と起きた人だけ
    if (m.p === me) return 'punch';
    if (m.by === me) return 'hit';
    return null; // ほかの人どうしの当たりは鳴らさない（にぎやかすぎるため）
  },
  result(s) {
    if (s.phase !== 'end') return null;
    const sums = lifeSums(s);
    if (sums[0] === sums[1]) return { draw: true, winner: null, team: null, teams: sums, scores: s.got.slice() };
    const t = sums[0] > sums[1] ? 0 : 1;
    const winners = s.hits.map((_, p) => (teamOf(p) === t ? p : -1)).filter((p) => p >= 0);
    return { winners, team: t, teams: sums, scores: s.got.slice() };
  },
  resultText(res, me) {
    const sc = `（残りのライフ 赤 ${res.teams[0]} − ${res.teams[1]} 白）`;
    if (res.team === null) return `引き分け！${sc}`;
    const mine = me >= 0 && teamOf(me) === res.team;
    return `${TEAM[res.team]}チームの勝ち！${mine ? '🎉' : ''}${sc}`;
  },
  phaseText(s) { return s.phase === 'ready' ? 'まもなく始まります…' : '雪玉を投げ合おう！'; },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'go' } };
    if (s.phase === 'play') return { key: 'play', ms: durOf(s) * 1000 + GRACE_MS, move: { t: 'end' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if ((m.t === 'go' && s0.phase === 'ready') || (m.t === 'end' && s0.phase === 'play')) {
        const s = clone(s0);
        s.step += 1;
        s.phase = m.t === 'go' ? 'play' : 'end';
        return s;
      }
      return null;
    }
    if (m.t === 'rescue') {
      // 助け合い: 生きている人が、倒れたまだ起き上がっていない味方を起こす（ライフ1で起き上がる）
      if (s0.phase !== 'play' || !okSeat(m.p, s0.n) || s0.dead[m.p] || !okSeat(m.q, s0.n) || m.q === m.p || teamOf(m.q) !== teamOf(m.p) || !canRaise(s0, m.q)) return null;
      const s = clone(s0);
      s.step += 1;
      s.dead[m.q] = false;
      s.rev[m.q] += 1;
      return s;
    }
    if (s0.phase !== 'play' || m.t !== 'hit' || !okSeat(m.p, s0.n) || s0.dead[m.p]) return null;
    if (m.k !== s0.hits[m.p] || !okSeat(m.by, s0.n) || teamOf(m.by) === teamOf(m.p)) return null;
    if (typeof m.b !== 'string' || m.b.length > 24) return null;
    if (s0.used?.includes(m.b)) return null; // 雪玉1個で減るライフは1人分だけ（別々の端末で同じ雪玉が2人に当たっても、先に届いた方だけ数える。2026-11-19 の Codex の点検）
    const s = clone(s0);
    s.step += 1;
    s.hits[m.p] += 1;
    s.got[m.by] += 1;
    s.hitB[m.p] = m.b;
    s.used.push(m.b);
    if (s.hits[m.p] >= capOf(s, m.p)) s.dead[m.p] = true;
    if (!aliveOf(s, 0).length || !aliveOf(s, 1).length) s.phase = 'end';
    return s;
  },

  // CPU（と部屋を出た人の席）: 動きはホストの画面（step）が進め、ここでは当たりを手にするだけ
  cpuDelay(s) { return s.phase === 'play' ? 120 : 500; },
  cpu(s, p) {
    if (s.phase !== 'play' || s.dead[p]) return null;
    useWalls(s.rules);
    const key = simKey(s, p);
    let c = sims.get(key);
    if (!c) {
      const sp = ui?.ghosts.get(p) ?? spawnOf(p, s.n); // 部屋を出た人の席は、最後に見えた所から続ける
      const now = performance.now();
      // 当たったあとの当たらない時間も、人だったときの続きから（ホストの画面の点滅の終わり。当たった直後に代わると続けて当たっていた。2026-11-09 Codex の点検）
      const safe = ui?.blink.get(p) ?? 0;
      c = { x: sp.x, y: sp.y, nextMove: now + 300, nextThrow: now + 900 + Math.random() * 800, hits: s.hits[p], hitList: Array(s.hits[p]).fill(null), safeUntil: safe, thrown: 0, tag: Math.random().toString(36).slice(2, 6), seen: new Set() };
      sims.set(key, c);
      if (sims.size > 40) sims.delete(sims.keys().next().value);
    }
    const k = s.hits[p];
    while (c.hitList[k] && s.used?.includes(c.hitList[k].b)) { c.hitList.splice(k, 1); c.hits -= 1; } // 上の sendHit と同じ（先にほかの人に当たった雪玉の分は捨てる）
    const h = c.hitList[k];
    if (h) return { t: 'hit', k, by: h.by, b: h.b };
    // 助け合い: 倒れた味方に触っていたら起こす（触ったかはホストの画面で決める）
    if (s.rev && ui && c.hits < capOf(s, p)) {
      for (let q = 0; q < s.n; q++) {
        if (q === p || teamOf(q) !== teamOf(p) || !canRaise(s, q)) continue;
        const f = posOf(q);
        if (f && Math.hypot(f.x - c.x, f.y - c.y) <= RAISE_D) return { t: 'rescue', q };
      }
    }
    return null;
  },

  onStream(d, from) {
    if (!ui) return;
    const { s, o } = ui.cur;
    const ok = (q) => okSeat(q, s.n) && q !== ui.me && (q === from || o.cpu?.[q]);
    if (Array.isArray(d?.a)) {
      for (const e of d.a) {
        if (!Array.isArray(e) || !ok(e[0]) || sims.has(simKey(s, e[0]))) continue;
        const [x, y] = [Number(e[1]), Number(e[2])];
        if (![x, y].every(Number.isFinite)) continue;
        const g = ui.ghosts.get(e[0]) ?? {};
        g.x = clamp(x, 0, 1);
        g.y = clamp(y, 0, H);
        ui.ghosts.set(e[0], g);
      }
    }
    if (Array.isArray(d?.t)) {
      for (const e of d.t) {
        if (!Array.isArray(e) || !ok(e[0]) || typeof e[1] !== 'string' || e[1].length > 24 || ui.balls.length > 120) continue;
        if (s.used?.includes(e[1])) continue; // もうだれかに当たった雪玉が遅れて届いても出さない（出すと自分にも当たって見え、手は弾かれる。2026-12-03 の Codex の点検）
        const [x, y, vx, vy] = e.slice(2, 6).map(Number);
        if (![x, y, vx, vy].every(Number.isFinite)) continue;
        const sp = Math.hypot(vx, vy) || 1;
        addBall({ id: e[1], from: e[0], x: clamp(x, 0, 1), y: clamp(y, 0, H), vx: (vx / sp) * BALL_V, vy: (vy / sp) * BALL_V }, false);
      }
    }
  },

  render(root, s, o) {
    if (s.phase === 'ready') teamIntro(root, 'yuki:' + s.seed, o, s.n, (p) => teamOf(p), 2); // 始まる前に名前の札がチームへ分かれる（2026-11-24。party.js の teamIntro）
    useWalls(s.rules);
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const chips = scoreChips(o, s.got, {
      gain: false,
      extra: (p) => `<span style="color:${teamOf(p) ? 'var(--muted)' : 'var(--red-ink, #c0392b)'}">${TEAM[teamOf(p)]}</span> ${s.dead[p] ? (canRaise(s, p) ? '💫' : '💀') : '❤'.repeat(Math.max(0, capOf(s, p) - s.hits[p]))}`,
    });
    const key = `${s.seed}:${me}`;
    if (ui?.key === key && root.contains(ui.canvas)) {
      // 新しく届いた当たり: ほかの画面で当たった雪玉を消して、しぶきを出す
      const now = performance.now();
      // 自分が当てた分: 当たった雪玉の id（s.hitB）の頭が投げた人の席なので、それが自分なら自分が当てた相手（局面の形は変えない）。
      // 前は自分の当てた数が増えた分を新しく当たった人に順に割り当てていて、味方の当たりと一緒に届くと別の人の名前が出た（2026-11-24 の2回目の Codex の点検）
      s.hits.forEach((h, p) => {
        if (h <= ui.cur.s.hits[p] || p === me) return;
        if (me !== null && String(s.hitB[p]).split(':')[0] === String(me)) ui.fx = { from: me, to: p, at: now };
        const b = ui.balls.find((x) => x.id === s.hitB[p]);
        ui.balls = ui.balls.filter((x) => x.id !== s.hitB[p]);
        const pl = posOf(p);
        if (b || pl) ui.puffs.push({ x: (b ?? pl).x, y: (b ?? pl).y, at: now, hit: true });
        if (!sims.has(simKey(s, p))) ui.blink.set(p, now + SAFE_MS);
      });
      // 同じ人への当たりが2つ以上まとめて届くと、s.hitB には最後の雪玉しか残らない。もう当たった雪玉（s.used）はすべて消す
      // （残すと、自分に触れて当たりは弾かれるのに無敵の時間だけ付いた。2026-12-04 の Codex の点検）
      if (s.used?.length) ui.balls = ui.balls.filter((x) => !s.used.includes(x.id));
      // 助け合い: 起き上がった人（局面の rev が増えた）。自分なら続きから動けるようにし、起き上がった人には当たらない時間を付ける
      s.rev?.forEach((r, p) => {
        if (r <= (ui.cur.s.rev?.[p] ?? 0)) return;
        const until = now + SAFE_MS;
        if (p === me) { ui.out = false; ui.safeUntil = until; } else ui.blink.set(p, until);
        const c = sims.get(simKey(s, p));
        if (c) c.safeUntil = until;
        const pl = posOf(p);
        if (pl) ui.puffs.push({ x: pl.x, y: pl.y, at: now, raise: true });
      });
      chips.scrollLeft = ui.chips.scrollLeft;
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      const more = me !== null && s.hits[me] > ui.cur.s.hits[me];
      ui.cur = { s, o };
      if (me !== null && s.dead[me]) ui.out = true;
      // 自分の当たりが1つ局面に入ったら、まだ送っていない次の当たりをすぐ送る（0.5秒の送り直しを待つと、締め切り直前に続けて当たった分が締め切りに間に合わず消えた。2026-11-19 の Codex の点検）
      if (more) sendHit(true);
      if (s.phase !== 'ready') since(goKey(s));
      return;
    }
    root.innerHTML = '';
    root.className = 'board ac';
    const wrap = document.createElement('div');
    wrap.className = 'ac-field';
    const canvas = document.createElement('canvas');
    canvas.className = 'ac-canvas';
    const note = document.createElement('p');
    note.className = 'ac-note';
    note.textContent = me === null ? '観戦中' : '自分の陣地（下の半分）を押すとそこへ歩き、相手の陣地を押すとそこへ雪玉を投げます。輪が緑になったら投げられます。';
    wrap.append(canvas);
    root.append(chips, wrap, note);
    if (s.phase !== 'end') window.scrollTo(0, 0);
    since(`yuki:${s.seed}:ready`);
    if (s.phase !== 'ready') since(goKey(s));
    const team = me === null ? 0 : teamOf(me);
    // 同じ対局・同じ席で画面を作り直したとき（待合室を見て戻った など）は、前の画面の位置・当たらない時間・まだ送っていない当たり・雪玉を引き継ぐ
    //（前は始めの位置へ飛び、当たった直後でもまた当たった。2026-11-19 の Codex の点検。ページを読み込み直したときは覚えが無いので始めの位置から）
    const prev = ui?.key === key ? ui : null;
    ui = {
      key, canvas, ctx: canvas.getContext('2d'), chips, wrap, me, cur: { s, o }, scale: 300, team, flip: team === 1,
      self: me === null ? null : { ...spawnOf(me, s.n) }, out: me !== null && s.dead[me],
      hits: me === null ? [] : Array(s.hits[me]).fill(null), safeUntil: 0, lastThrow: 0, thrown: 0, tag: Math.random().toString(36).slice(2, 6), // 雪玉の印の頭（読み込み直しても前の印と重ならないように）
      balls: [], outBalls: [], ids: new Set(), puffs: [], ghosts: new Map(), blink: new Map(),
      last: performance.now(), lastSend: 0, lastHitSend: 0, raiseAt: new Map(), // raiseAt: 助け合いで起こす手を最後に送った時刻（倒れた人ごと）
      calm: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    };
    if (prev) {
      for (const k of ['self', 'safeUntil', 'lastThrow', 'thrown', 'tag', 'balls', 'outBalls', 'ids', 'ghosts', 'blink', 'raiseAt', 'last']) ui[k] = prev[k]; // last: 1秒より長く離れていたら、いない間に届いた雪玉を step が捨てる
      if (prev.hits.length >= ui.hits.length) ui.hits = prev.hits;
      ui.out = ui.out || ui.hits.length >= capOf(s, me);
    }
    for (let p = 0; p < s.n; p++) if (p !== me && !ui.ghosts.has(p)) ui.ghosts.set(p, { ...spawnOf(p, s.n) });
    resize();
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const { s: cur, o: co } = ui.cur;
      if (ui.me === null || ui.out || !playing(cur) || !co.canMove) return;
      const b = toBoard(canvas, e);
      const [x, y] = ui.flip ? [1 - b.x, H - b.y] : [b.x, b.y];
      const mySide = ui.team === 0 ? y >= MID : y <= MID;
      if (mySide) { ui.self.tx = clamp(x, PR, 1 - PR); ui.self.ty = y; return; }
      const now = performance.now();
      if (now - ui.lastThrow < RELOAD_MS) return;
      ui.lastThrow = now;
      const ball = throwBall(ui.self.x, ui.self.y, x, y);
      addBall({ ...ball, id: `${ui.me}:${ui.tag}${ui.thrown++}`, from: ui.me }, true);
    });
    loop(ui);
  },
};
