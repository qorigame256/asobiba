// 弾幕回避。全員が同じ弾幕の中を同時によける（2026-10-05 本人承認）。当たったら脱落し、長く残った人ほど上の順位。
// 弾の出方は対局の種（seed）から全員同じに作る（makeBullets）。時刻は各自の端末で「始まりの合図が届いてから」を測る
// （通信の遅れは「始まるのが少し遅れる」だけなので、だれも不利にならない）。
// 自分の当たり判定は自分の端末だけがして、当たったら「何秒もったか」を手として送る。順位はこの秒数で決める。
// 時間（詳細設定）まで残った人は全員1位。最後の1人になって、ほかの全員より長くもったら、その時点で終わる（手 last）。
// ほかの人の自機の位置は見た目だけなので、手の一覧に入れず 0.2秒ごと（SEND_MS）に送りっぱなしにする（o.stream / onStream）。
//
// 途中から開いた画面（見に来た人・読み込み直した人）は、始まりの合図を見ていないので、届いた位置の知らせに添えた送り手の時計（t）に合わせる（syncLate。2026-12-24）。
//   合わせないと、弾と「残り◯秒」が遊んでいる人より、開くのが遅れた分だけ遅れる。
//
// 進行（ホストが時間を計って p = -1 の手を足す）: ready →(3秒)→ go → play →(時間＋待ち)→ end
// 詳細設定「残機」（2026-10-06 本人の決定。最初は 1機＝今までどおり当たったら脱落）: 2機・3機なら、その数だけ当たったら脱落。
//   Claude の判断: 当たったあと2秒は当たらない（自機が点滅する）。その場で続ける。順位は脱落した時刻（最後の1機を失った時刻）で決める。
// 手: { p: -1, t: 'go' | 'end' } / { p, t: 'hit', ms: もった時間, k: 何回目の当たりか（0から） } / { p, t: 'last', ms } / { p, t: 'slow', ms }（スロー ありだけ）
//   k が局面の hits[p] と違う手は反則（同じ当たりが2回届いても1回だけ数える）。
// CPU（と部屋を出た人の席）はホストの端末がよける動きを計算する（cpu の中の sim）。腕前はわざと鈍くしてある。
// 詳細設定「スロー」（2026-10-07 の19回目。最初は なし＝前と全く同じ。局面に slow も持たない）: ありなら1人1回（対局ごと）、
//   ⏱ スロー（パソコンはスペースキーでも）を押すと、3秒のあいだ自分の画面の弾が 0.4倍の速さになる（危ないときの切り札）。
//   Claude の判断: 遅くなるのは使った人の画面の弾だけ。弾はもともと各自の端末の時計で動いていて、当たり判定も自分の端末だけでしているので、
//   その人の「弾の時計」だけを遅らせる（slowClock。3秒のあと弾の時計は実の時計より 1.8秒遅れたまま進む。新しい弾が出るのもその分遅れる）。
//   全員を遅くする形は、各自の時計がそろっていないので「いつから遅くするか」が端末ごとにずれ、押した人に有利な形にもなるので選ばなかった。
//   残り時間・もった時間（手の ms）・脱落の順位は実の時計のまま。使ったことは手 { p, t: 'slow', ms: 押した時刻 } で送る
//   （局面の slow[p] に覚えて2回目を弾く。ほかの人の画面に「○○ がスロー！」を出す）。CPU は弾がすぐそばに来たときに、ときどき使う。
// 詳細設定「暗やみ」（2026-10-08 の25回目の案。最初は なし＝前と全く同じ。細かい所は Claude の判断）: ありなら、自分の自機のまわり
//   （LIGHT_IN まではよく見え、LIGHT_OUT でほぼ真っ暗）しか見えない。弾・ほかの人の自機も暗やみの中では見えない。見た目だけで、手と順位は変わらない。
//   脱落した人・観戦の人は暗くしない（全部見られる）。CPU は暗やみでは近くの弾に気づくのが遅い（気づく距離 CPU_SENSE → CPU_SENSE_DARK）。
// 詳細設定「やられたら砲台」（2026-12-03 の53回目の案。本人が選んだ。鍵は turret、最初は なし＝前と全く同じ。局面に shots も持たない）:
//   脱落した人は砲台になり、盤を押すと、押した所の真上（盤の上のふち）から下へ弾を3つ扇に撃てる。残っている人のじゃまをする。
//   Claude の判断（2026-12-03）:
//   - 撃てるのは COOL_SEC（3秒）に1回。撃った弾は撃った人の席の色で、白い輪を付けてほかの弾と見分ける。当たったときの扱いはほかの弾と同じ。
//   - 撃ったことは手 { p, t: 'shot', x: 押した所の横の位置（0〜1）, ms: 撃った時刻, k: その人の何回目の弾か（0から） } で送る（勝ち負けに関わるので stream にしない）。
//     局面の shots に [{ p, x, k, ms }] と覚える。k が合わない手・3秒たたない手・脱落する前の時刻の手・残っている人の手は弾く。
//   - 弾が画面に出るのは、各自の端末がその手を受け取った時刻（撃った人の端末では押した時刻）。弾はもともと各自の端末の時計で動いていて、
//     当たり判定も自分の端末だけでしているので、通信の遅れは「弾が少し遅れて出る」だけになる。スローを使った人の画面では、ほかの弾と同じく遅くなる。
//     読み込み直したときに局面にもうある弾は、撃った人の時刻（ms）に出たものとして扱う（もう盤の外へ出ていることが多い）。
//   - CPU（と部屋を出た人の席）の砲台は、ホストの端末で 4〜7秒に1回、残っている人のだれか（見えている位置。見えなければ盤のどこか）の真上あたりへ撃つ。
//   - 2人では、1人が脱落した時点で決着するので砲台の出番は無い（3人以上で効く）。
//   - 砲台の弾に当たった手には、撃った人の席を by として添える（{ p, t: 'hit', ms, k, by }）。脱落した当たりなら局面の downBy[p] に覚える（演出の ★ と「命中！」に使う。
//     順位には関わらない）。by が合わない（撃っていない人・残っている人）ときは by だけ無視して当たりは受け付ける。演出は「砲台の演出」の節。

import { mulberry32, keyForGame, phraseHtml } from './util.js';
import { since, sinceAtLeast, seen, scoreChips, esc, leftFlash } from './party.js';
import { SEAT_COLORS, fitCanvas, toBoard, clamp, centerInView } from './action.js';

const READY_MS = 3000;
const GRACE_MS = 2500;
export const H = 1.25; // 盤は横 1 : 縦 1.25
export const HIT_R = 0.009; // 自機の当たり判定の半径（見た目より小さい）
const SHIP_R = 0.02;
// 位置を送る間隔。2026-11-19 に 100ms から広げた（本人の選択「送る数を上限より下げる」）: 中継サーバーは1つの接続から区切られた1秒に10通までしか配らず、
// 超えた分は当たりの手ごと捨てる（net.js の「送る数の見張り」）。1秒に5通にして、当たりの手・部屋の ping と重なってもどの1秒も net.js の QOS0_PER_WINDOW（8通）を超えないようにする。
// 2026-11-20 に 150ms から 200ms に広げた（本人の承認「推奨どおり直す」）: 1秒に60回描き替える端末では 1秒に約6.7通になり、ほかの知らせと重なった1秒に9通まで送っていた（tools/send-rate.mjs）
const SEND_MS = 200;
const START = { x: 0.5, y: H - 0.12 };
const SAFE_SEC = 2; // 残機があって当たったあと、当たらない秒数
export const SLOW_SEC = 3; // スローの長さ（実の秒）
export const SLOW_RATE = 0.4; // スローの間の弾の速さ（倍）
const SLOW_NOTE_MS = 2500; // 「○○ がスロー！」を出す長さ
export const LIGHT_IN = 0.17; // 暗やみ: ここまでは明るい（盤の横幅を1として）
export const LIGHT_OUT = 0.3; // 暗やみ: ここから外はほぼ真っ暗
const DARK = 'rgba(4,6,14,'; // 暗やみの色（あとに透明さを足す）
export const COOL_SEC = 3; // 砲台: 次に撃てるまでの秒数
const SHOT_V = 0.36; // 砲台の弾の速さ（盤の横幅 / 秒）
const SHOT_SPREAD = 0.22; // 砲台の弾の扇の開き（ラジアン。まん中と左右）
const SHOT_R = 0.016; // 砲台の弾の半径

// スローを at 秒（実の時計。null なら使っていない）に使ったときの、実の時刻 sec での「弾の時計」（戻らない）
export function slowClock(sec, at) {
  if (at === null || at === undefined || !(sec > at)) return sec;
  return sec - (1 - SLOW_RATE) * Math.min(sec - at, SLOW_SEC);
}
const slowOn = (s) => Array.isArray(s.slow); // スロー ありの局面だけ slow を持つ
const darkOn = (s) => s.rules.dark === 'on';
const turretOn = (s) => Array.isArray(s.shots); // やられたら砲台 ありの局面だけ shots を持つ
const shotsBy = (s, p) => s.shots.filter((x) => x.p === p);

/* ---------- 砲台の弾（各自の端末で、手を受け取った時刻に出す） ---------- */

// 1回撃った弾3つ。at = 出た実の秒（その端末の時計）。弾の時計に直すのは extraActive
export function shotBullets(x, at, p) {
  const life = (H + 0.1) / (SHOT_V * Math.cos(SHOT_SPREAD));
  return [-1, 0, 1].map((i) => {
    const a = Math.PI / 2 + i * SHOT_SPREAD;
    return { at, x, y: -0.03, vx: Math.cos(a) * SHOT_V, vy: Math.sin(a) * SHOT_V, r: SHOT_R, c: SEAT_COLORS[p % SEAT_COLORS.length], life, shot: true, p };
  });
}
const shotReg = new Map(); // 種 → { seen: 出した弾の 'p:k' の集まり, list: 出した弾 }
// 局面の shots のうち、まだ出していない弾を nowSec（実の秒）に出す。初めて見た局面にもうある弾は、撃った人の時刻に出たものとする
function syncShots(s, nowSec) {
  if (!turretOn(s)) return null;
  let R = shotReg.get(s.seed);
  const fresh = !R;
  if (fresh) {
    R = { seen: new Set(), list: [] };
    shotReg.set(s.seed, R);
    if (shotReg.size > 4) shotReg.delete(shotReg.keys().next().value);
  }
  for (const sh of s.shots) {
    const key = `${sh.p}:${sh.k}`;
    if (R.seen.has(key)) continue;
    R.seen.add(key);
    R.list.push(...shotBullets(sh.x, fresh ? sh.ms / 1000 : nowSec, sh.p));
  }
  R.list = R.list.filter((b) => b.at + b.life > nowSec - 2); // 盤の外へ出た弾は捨てる（スローの遅れの分だけ残す）
  return R;
}
// 自分の端末で撃った弾を、手が戻るのを待たずに出す
function addOwnShot(s, p, k, x, at) {
  const R = syncShots(s, at);
  const key = `${p}:${k}`;
  if (!R || R.seen.has(key)) return;
  R.seen.add(key);
  R.list.push(...shotBullets(x, at, p));
}
// 弾の時計 bt で盤の上に出ている砲台の弾（slowAt はその画面・CPU がスローを使った実の秒）
function extraActive(seed, bt, slowAt) {
  const R = shotReg.get(seed);
  if (!R) return [];
  const out = [];
  for (const b of R.list) {
    const t = slowClock(b.at, slowAt);
    if (t <= bt && t + b.life > bt) out.push({ ...b, t, end: t + b.life });
  }
  return out;
}

/* ---------- 弾の作り方（全員同じ） ---------- */

// 詳細設定「難しさ」（2026-10-06 本人の決定。最初は ふつう＝前からの弾幕）。数字は Claude の判断:
// n = 1回に出る弾の数、v = 弾の速さ、gap = 次の弾が出るまでの間（どれも ふつう に掛ける倍率）
export const LEVELS = {
  easy: { n: 0.65, v: 0.8, gap: 1.25 },
  normal: { n: 1, v: 1, gap: 1 },
  hard: { n: 1.3, v: 1.15, gap: 0.85 },
};

// 弾 = { t: 出る秒, x, y, vx, vy, r, c: 色, end: 盤の外へ出る秒 }。t の早い順に並ぶ
export function makeBullets(seed, durSec, level = 'normal') {
  const L = LEVELS[level] ?? LEVELS.normal;
  const rng = mulberry32(seed ^ 0x5bd1e995);
  const list = [];
  const add = (t, x, y, vx0, vy0, r, c) => {
    const vx = vx0 * L.v; const vy = vy0 * L.v;
    // 盤の外（少し余白）へ出る時刻
    const out = (p, v, lo, hi) => (v > 0 ? (hi - p) / v : v < 0 ? (lo - p) / v : Infinity);
    const life = Math.min(out(x, vx, -0.05, 1.05), out(y, vy, -0.08, H + 0.05));
    list.push({ t, x, y, vx, vy, r, c, end: t + Math.max(0.1, life) });
  };
  const pol = (a, sp) => [Math.cos(a) * sp, Math.sin(a) * sp];
  let t = 1.2;
  while (t < durSec) {
    const k = t / durSec; // 0（始め）〜1（終わり）。後ほど弾が多く速い
    const w = rng();
    if (w < 0.24) { // 輪: 1点から全方向へ
      const cx = 0.15 + rng() * 0.7; const cy = 0.06 + rng() * 0.22;
      const n = Math.round((10 + 12 * k) * L.n); const sp = 0.16 + 0.12 * k; const a0 = rng() * Math.PI * 2;
      for (let i = 0; i < n; i++) add(t, cx, cy, ...pol(a0 + (i / n) * Math.PI * 2, sp), 0.016, '#ff6b6b');
    } else if (w < 0.46) { // 雨: 上から
      const n = Math.round((5 + 9 * k) * L.n);
      for (let i = 0; i < n; i++) add(t + i * 0.08, rng(), -0.03, (rng() - 0.5) * 0.08, 0.22 + 0.14 * k + rng() * 0.05, 0.013, '#5dade2');
    } else if (w < 0.64) { // うず巻き
      const cx = 0.3 + rng() * 0.4; const cy = 0.12; const dir = rng() < 0.5 ? 1 : -1;
      const n = Math.round((14 + 16 * k) * L.n); const sp = 0.19 + 0.1 * k; const a0 = rng() * Math.PI * 2;
      const arms = k > 0.5 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < arms; j++) add(t + i * 0.06, cx, cy, ...pol(a0 + dir * i * 0.45 + j * Math.PI, sp), 0.012, '#f7dc6f');
      }
    } else if (w < 0.84) { // 扇: 下の方のどこかをねらう
      const ox = 0.1 + rng() * 0.8; const oy = 0.02;
      const tx = 0.1 + rng() * 0.8; const ty = H * 0.6 + rng() * H * 0.35;
      const base = Math.atan2(ty - oy, tx - ox);
      const n = Math.max(3, Math.round((5 + Math.round(4 * k)) * L.n)); const sp = 0.27 + 0.12 * k;
      const bursts = k > 0.4 ? 2 : 1;
      for (let b = 0; b < bursts; b++) {
        for (let i = 0; i < n; i++) add(t + b * 0.3, ox, oy, ...pol(base + (i / (n - 1) - 0.5) * 0.6, sp), 0.014, '#bb8fce');
      }
    } else { // 横から: 横一列に並んだ弾。どこかにすき間がある
      const left = rng() < 0.5;
      const n = Math.max(4, Math.round((6 + Math.round(4 * k)) * L.n)); const gap = Math.floor(rng() * n);
      const vx = (left ? 1 : -1) * (0.2 + 0.1 * k);
      for (let i = 0; i < n; i++) {
        if (i === gap) continue;
        add(t + i * 0.04, left ? -0.03 : 1.03, 0.3 + (i / n) * (H - 0.4), vx, 0, 0.015, '#58d68d');
      }
    }
    t += (1.5 - 0.95 * k) * (0.8 + rng() * 0.4) * L.gap;
  }
  list.sort((a, b) => a.t - b.t);
  return list;
}

// 盤の上に出ている弾を順に追う道具。at(秒) で時刻を進め、出ている弾の一覧を返す（時刻は戻せない）
export function tracker(bullets) {
  let next = 0;
  let active = [];
  return (sec) => {
    while (next < bullets.length && bullets[next].t <= sec) active.push(bullets[next++]);
    active = active.filter((b) => b.end > sec);
    return active;
  };
}
export const posOf = (b, sec) => [b.x + b.vx * (sec - b.t), b.y + b.vy * (sec - b.t)];
// 当たった弾を返す（当たっていなければ null）。砲台の弾なら shot と撃った人の席 p を持つ
export function hitAt(active, sec, x, y) {
  for (const b of active) {
    const [bx, by] = posOf(b, sec);
    if (Math.hypot(bx - x, by - y) < b.r + HIT_R) return b;
  }
  return null;
}
// 当たりの手に添える「どの砲台の弾か」（砲台の弾でなければ何も添えない）
const byOf = (b) => (b?.shot && Number.isInteger(b.p) ? { by: b.p } : {});
// 弾が sec 秒の少し先に、(x, y) のすぐそばにあるか（CPU がスローを使う目安）
export function dangerAt(active, sec, x, y) {
  for (const b of active) {
    const [bx, by] = posOf(b, sec + 0.15);
    if (Math.hypot(bx - x, by - y) < b.r + HIT_R + 0.025) return true;
  }
  return false;
}

/* ---------- CPU のよけ方 ---------- */

export const CPU_SPEED = 0.42; // 盤の横幅 / 秒
export const CPU_SENSE = 0.16; // CPU が弾に気づく距離
export const CPU_SENSE_DARK = 0.13; // 暗やみのとき
// 0.1〜0.22 秒ごとに向きを決め直す。近くの弾の少し先の位置から離れ、下の真ん中へ戻ろうとする。ときどき考えずに動く
export function cpuStep(c, active, sec, dt, rnd, sense = CPU_SENSE) {
  c.timer -= dt;
  if (c.timer <= 0) {
    c.timer = 0.1 + rnd() * 0.12;
    let fx = (0.5 - c.x) * 0.6;
    let fy = (H - 0.15 - c.y) * 0.6;
    for (const b of active) {
      const [bx, by] = posOf(b, sec + 0.22);
      const dx = c.x - bx; const dy = c.y - by;
      const d = Math.hypot(dx, dy);
      if (d > sense || d < 1e-6) continue;
      const f = ((sense - d) / sense) ** 2 * 6;
      fx += (dx / d) * f; fy += (dy / d) * f;
    }
    if (rnd() < 0.06) { const a = rnd() * Math.PI * 2; fx = Math.cos(a); fy = Math.sin(a); } // うっかり
    const len = Math.hypot(fx, fy);
    c.vx = len > 0.05 ? (fx / len) * CPU_SPEED : fx * CPU_SPEED * 10;
    c.vy = len > 0.05 ? (fy / len) * CPU_SPEED : fy * CPU_SPEED * 10;
  }
  c.x = clamp(c.x + c.vx * dt, 0.02, 0.98);
  c.y = clamp(c.y + c.vy * dt, 0.02, H - 0.02);
}

const durOf = (s) => Number(s.rules.time);
const goKey = (s) => `danmaku:${s.seed}:go`;
const clone = (s) => ({ ...s, dead: s.dead.slice(), hits: s.hits.slice(), ...(s.slow ? { slow: s.slow.slice() } : {}), ...(s.shots ? { shots: s.shots.slice() } : {}), ...(s.downBy ? { downBy: s.downBy.slice() } : {}) });
const livesOf = (s) => ([1, 2, 3].includes(Number(s.rules.lives)) ? Number(s.rules.lives) : 1);
const aliveSeats = (s) => s.dead.map((v, p) => (v === null ? p : -1)).filter((p) => p >= 0);
const maxDead = (s) => Math.max(0, ...s.dead.filter((v) => v !== null));

// 順位用の秒数（最後まで残った人は時間いっぱい＋1）
const scoreOf = (s, p) => (s.dead[p] ?? durOf(s) * 1000 + 1);

const sims = new Map(); // CPU のよける動き（ホストの端末だけ）。`${seed}:${p}` → { x, y, vx, vy, timer, sec, at, dead }
const TAKE_SEC = 1.5; // CPU に見られていない間がこれより空いた席は、代わりに打ち始めた所と見る（裏に回ったタブの1秒おきより長くする）
// CPU が動かしている席のよける動き。本人が戻った席に残っている覚えは使わない
const uiOf = (s) => (ui?.cur.s.seed === s.seed ? ui : null); // 前の対局の画面の覚えは見ない
const simOf = (s, p) => { const o = uiOf(s)?.cur.o; return !o || o.cpu?.[p] || o.sub?.[p] ? sims.get(`${s.seed}:${p}`) : undefined; };
const craftOf = (s, p) => simOf(s, p) ?? (uiOf(s)?.me === p ? { x: ui.x, y: ui.y } : uiOf(s)?.ghosts.get(p)); // その席の機体の位置（CPU の動きか、この端末の本人か、届いた位置）
const STOP_MS = 3000; // 描き替えがこれより長く止まった対局は、自己ベストに数えない（止まっている間は当たりを決めないため。2色爆弾の STOP_SEC と同じ見方）
const AWAY_MS = 5000; // これより長く止まっていたら、その間は CPU が代わりに動いている（main.js の LOOK_CPU_MS）
let stalled = null; // 描き替えが止まったことのある対局 { seed, at }。at = 初めに止まった時刻（対局の時計の ms）
let drawn = null; // この画面が、遊んでいる間を一度でも描いた対局の種
const wasOpen = (s) => since(goKey(s)) < performance.now(); // 始まったとき、この画面はもう開いていたか（始まったあとに開いた = 読み込み直した人は、前の画面で遊んでいたので、今までどおり数える）
// 席 p の本人が、遊んでいる間を一度も見ないまま決着した（「よーい」か待合室で画面ごと止まり、終わってから戻った）。もった時間は全部 CPU の分なので、自己ベストに数えない
const unseen = (s, p) => typeof document !== 'undefined' && drawn !== s.seed && (!uiOf(s) || ui.me === p) && wasOpen(s);
// 初めに止まった時刻（止まっていなければ Infinity）。戻った最初の描き替えより先に決着が届くことがあるので、いま止まっているかも見る。
// 脱落したあとのよそ見で自己ベストが消えないよう、使う側（record.of）は脱落した時刻と比べる（残った人は終わりの時刻。「そこまで！」のあとのよそ見で消えないように）
const stopAt = (s) => Math.max(0, since(goKey(s)) - (performance.now() - ui.frameAt));
const stallOf = (s) => (stalled?.seed === s.seed ? stalled.at : !!uiOf(s) && performance.now() - ui.frameAt > STOP_MS ? stopAt(s) : Infinity);
const turrets = new Map(); // CPU の砲台の次に撃つ秒（ホストの端末だけ）。`${seed}:${p}` → 秒

// CPU（と部屋を出た人の席）の砲台: 4〜7秒に1回、残っている人のだれかの真上あたりへ撃つ
function cpuShot(s, p, now) {
  const key = `${s.seed}:${p}`;
  const mine = shotsBy(s, p);
  const ready = Math.max(s.dead[p] / 1000 + 1, mine.length ? mine[mine.length - 1].ms / 1000 + COOL_SEC : 0);
  if (!turrets.has(key)) {
    turrets.set(key, ready + Math.random() * 3);
    if (turrets.size > 40) turrets.delete(turrets.keys().next().value);
  }
  if (now < Math.max(ready, turrets.get(key)) || now >= durOf(s)) return null;
  turrets.set(key, now + 4 + Math.random() * 3);
  // ねらう人の位置: CPU はよける動き（sims）、人はこの端末に届いた位置（ui.ghosts）、この端末の本人は ui.x。分からなければ盤のどこか
  const pos = aliveSeats(s).map((q) => craftOf(s, q)).filter((g) => g && Number.isFinite(g.x));
  const tx = pos.length ? pos[Math.floor(Math.random() * pos.length)].x + (Math.random() - 0.5) * 0.16 : 0.1 + Math.random() * 0.8;
  return { t: 'shot', x: +clamp(tx, 0, 1).toFixed(3), ms: Math.round(now * 1000), k: mine.length };
}
const bulletCache = new Map();
function bulletsOf(s) {
  const key = `${s.seed}:${s.rules.time}:${s.rules.level}`;
  if (!bulletCache.has(key)) {
    bulletCache.set(key, makeBullets(s.seed, durOf(s), s.rules.level));
    if (bulletCache.size > 4) bulletCache.delete(bulletCache.keys().next().value);
  }
  return bulletCache.get(key);
}

/* ---------- 画面 ---------- */

let ui = null;

// 自分がスローを使った実の秒（使っていなければ null）。押した端末では手が戻るのを待たずに使う
function mySlow() {
  if (!ui) return null;
  if (ui.slowAt !== null) return ui.slowAt;
  const v = ui.cur.s.slow?.[ui.me ?? ui.cur.o.me]; // 観戦では、見ている人の弾の時計に合わせる
  return typeof v === 'number' ? v / 1000 : null;
}
function canSlow() {
  if (!ui || ui.me === null) return false;
  const { s, o } = ui.cur;
  return slowOn(s) && s.phase === 'play' && o.canMove && s.dead[ui.me] === null && !ui.hit && mySlow() === null
    && since(goKey(s)) / 1000 < durOf(s);
}
function useSlow() {
  if (!canSlow()) return;
  const sec = since(goKey(ui.cur.s)) / 1000;
  ui.slowAt = sec;
  ui.cur.o.onMove({ t: 'slow', ms: Math.round(sec * 1000) });
}
// ⏱ スローのボタン（スロー ありのときだけある）を、いまの様子に合わせる
function slowButton() {
  const b = ui.slowBtn;
  if (!b) return;
  const { s } = ui.cur;
  const at = mySlow();
  const real = s.phase === 'play' ? since(goKey(s)) / 1000 : 0;
  const going = at !== null && s.phase === 'play' && real < at + SLOW_SEC;
  const text = going ? `⏱ スロー中 あと${(at + SLOW_SEC - real).toFixed(1)}秒` : at !== null ? '⏱ スロー 使用済み' : '⏱ スロー（1回だけ）';
  if (b.textContent !== text) b.textContent = text;
  const off = !canSlow();
  if (b.disabled !== off) b.disabled = off;
  b.classList.toggle('dm-slowing', going);
}

// 砲台（やられたら砲台 ありのときだけ）: 次に撃てるまでの残りの秒（撃てるなら 0）。砲台でなければ null
function shotWait() {
  if (!ui || ui.me === null) return null;
  const { s, o } = ui.cur;
  if (!turretOn(s) || s.phase !== 'play' || !o.canMove || s.dead[ui.me] === null) return null;
  const sec = since(goKey(s)) / 1000;
  if (sec >= durOf(s)) return null;
  const mine = shotsBy(s, ui.me);
  const last = Math.max(s.dead[ui.me] / 1000 - COOL_SEC, ui.shotAt ?? -Infinity, mine.length ? mine[mine.length - 1].ms / 1000 : -Infinity);
  return Math.max(0, last + COOL_SEC - sec);
}
// 押した所へ自分の大砲を滑らせ、着いたら撃つ（fireAim）。滑る間（SLIDE_*）はもう撃ったものとして次の押しを受けない
function aim(x) {
  if (shotWait() !== 0 || ui.aim) return;
  const sec = since(goKey(ui.cur.s)) / 1000;
  const to = clamp(x, 0, 1);
  const from = ui.gunDraw.get(ui.me) ?? gunX(ui.cur.s, ui.me);
  ui.aim = { from, to, at: sec, until: sec + SLIDE_MIN + SLIDE_PER * Math.abs(to - from) };
}
function fireAim() {
  const a = ui.aim;
  if (!a) return;
  const { s, o } = ui.cur;
  const sec = since(goKey(s)) / 1000;
  if (sec < a.until) return;
  ui.aim = null;
  if (shotWait() !== 0) return; // 滑る間に終わった（撃っていないので、大砲は最後に撃った所へ戻る。2026-12-04 の Codex の点検）
  ui.gunAt.set(ui.me, a.to); // 大砲は撃った所にとどまる
  const k = shotsBy(s, ui.me).length; // 前に撃った手が3秒たっても局面に入っていなければ、同じ k で送り直しになる（先の手が遅れて届いたら、こちらが弾かれる）
  ui.shotAt = sec;
  const px = +a.to.toFixed(3);
  addOwnShot(s, ui.me, k, px, sec);
  o.onMove({ t: 'shot', x: px, ms: Math.round(sec * 1000), k });
}

/* ---------- 砲台の演出（2026-12-03 の UI・UX の20回目。見た目だけで、手と局面は変わらない） ---------- */
// 上のふちに脱落した人の大砲を席の色で並べる。大砲は最後に撃った所にいて、新しく撃つとそこへ滑る（自分の大砲は滑り終わってから撃つ）。
// 自分の大砲の下の目盛り（3つ）が、次に撃てるまでの3秒でたまる。砲台の弾で残っている人が落ちたら（局面の downBy）、
// 落ちた所から撃った大砲へ線が一瞬走り、大砲に ★（落とした数）が付き、まん中に半透明の「○○の砲台が命中！」を出す。
const SLIDE_MIN = 0.08; // 自分の大砲が滑る秒（短くても）
const SLIDE_PER = 0.22; // 盤の横幅いっぱい滑るときに足す秒
const GUN_R = 0.03; // 大砲の台の半径（盤の横幅を1として）
const BEAM_MS = 450; // 命中の線が出ている長さ
const HIT_NOTE_MS = 1800; // 「○○の砲台が命中！」を出す長さ
// 大砲の場所: 最後に撃った所。撃つ前は席ごとに横に散らす
function gunX(s, p) {
  if (ui.gunAt.has(p)) return ui.gunAt.get(p);
  const mine = shotsBy(s, p);
  if (mine.length) return mine[mine.length - 1].x;
  return (p + 0.5) / s.n;
}
// 局面の downBy に新しく入った分を、演出の列に足す（初めて見た局面にもうあった分は演出しない）
function noteDowns(s, first) {
  if (!s.downBy) return;
  s.downBy.forEach((by, p) => {
    if (by === null || ui.downSeen[p]) return;
    ui.downSeen[p] = true;
    if (first) return;
    let pos = null; // 落ちた所: 自分はその場所、CPU はホストのよける動き、人は届いた位置
    if (p === ui.me) pos = ui.boomPos;
    else {
      const g = craftOf(s, p); // 画面に描いている自機と同じ
      if (g && Number.isFinite(g.x)) pos = [g.dx ?? g.x, g.dy ?? g.y];
    }
    ui.downFx.push({ p, by, pos, at: performance.now() });
  });
}
function drawGuns(s, o, sec) {
  const ctx = ui.ctx;
  const k = ui.scale;
  const now = performance.now();
  const stars = Array(s.n).fill(0);
  s.downBy?.forEach((by) => { if (by !== null) stars[by] += 1; });
  // 描く順: ほかの大砲 → 落としたばかりの大砲 → 自分の大砲（同じ所に重なったとき、見たい大砲が上に来るように）
  const fresh = new Set(ui.downFx.map((f) => f.by));
  const order = [...Array(s.n).keys()].sort((a, b) => (a === ui.me) - (b === ui.me) || fresh.has(a) - fresh.has(b));
  for (const p of order) {
    if (s.dead[p] === null) continue;
    // 大砲の場所: 自分が滑っている間はその途中、ほかは届いた所へなめらかに寄る
    let x;
    if (p === ui.me && ui.aim) {
      const t = clamp((sec - ui.aim.at) / (ui.aim.until - ui.aim.at), 0, 1);
      x = ui.aim.from + (ui.aim.to - ui.aim.from) * (1 - (1 - t) ** 2);
    } else {
      const to = gunX(s, p);
      const d = ui.gunDraw.get(p);
      x = d === undefined ? to : d + (to - d) * 0.3;
    }
    ui.gunDraw.set(p, x);
    const col = SEAT_COLORS[p % SEAT_COLORS.length];
    // 砲身（下向き）と台（上のふちにかかる半円）
    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1.5, k * 0.004);
    const bw = 0.013;
    ctx.beginPath();
    ctx.rect((x - bw) * k, 0, bw * 2 * k, 0.05 * k);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x * k, 0, GUN_R * k, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // ★（砲台の弾で落とした数）。落としたばかりのときは大きく出てから戻る
    if (stars[p]) {
      const fx = ui.downFx.findLast((f) => f.by === p);
      const age = fx ? now - fx.at : Infinity;
      const pop = age < 400 ? 1 + 0.8 * Math.sin((age / 400) * Math.PI) : 1;
      ctx.font = `bold ${Math.max(12, k * 0.04) * pop}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
      const star = stars[p] > 1 ? `★${stars[p]}` : '★';
      // 右端の大砲では盤からはみ出すので、大砲の左に付ける（2026-12-04 の Codex の点検）
      const left = (x + GUN_R + 0.006) * k + ctx.measureText(star).width > k;
      ctx.textAlign = left ? 'right' : 'left';
      ctx.fillStyle = '#ffd54a';
      ctx.fillText(star, (left ? x - GUN_R - 0.006 : x + GUN_R + 0.006) * k, 0.032 * k);
    }
  }
  // 自分の大砲の下の目盛り: 次に撃てるまでの3秒で3つたまる（撃てるときは明るく）
  const wait = shotWait();
  if (wait !== null) {
    const x = ui.gunDraw.get(ui.me) ?? gunX(s, ui.me);
    const busy = ui.aim ? 0 : wait;
    const fill = 1 - busy / COOL_SEC;
    const w = 0.08; const h = 0.016; const y = 0.06;
    const left = clamp(x - w / 2, 0.01, 0.99 - w);
    ctx.fillStyle = 'rgba(10,14,30,0.7)';
    ctx.fillRect(left * k, y * k, w * k, h * k);
    ctx.fillStyle = busy === 0 ? '#fff3a0' : SEAT_COLORS[ui.me % SEAT_COLORS.length];
    ctx.fillRect(left * k, y * k, w * fill * k, h * k);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1;
    ctx.strokeRect(left * k, y * k, w * k, h * k);
    for (let i = 1; i < COOL_SEC; i++) { // 1秒ごとの目盛り
      ctx.beginPath();
      ctx.moveTo((left + (w * i) / COOL_SEC) * k, y * k);
      ctx.lineTo((left + (w * i) / COOL_SEC) * k, (y + h) * k);
      ctx.stroke();
    }
  }
}
// 命中の線と「○○の砲台が命中！」（暗やみの上に出す）
function drawDownFx(o) {
  const ctx = ui.ctx;
  const k = ui.scale;
  const now = performance.now();
  ui.downFx = ui.downFx.filter((f) => now - f.at < HIT_NOTE_MS);
  let row = 0;
  for (const f of ui.downFx) {
    const age = now - f.at;
    const gx = ui.gunDraw.get(f.by);
    if (age < BEAM_MS && f.pos && gx !== undefined) {
      ctx.globalAlpha = 1 - age / BEAM_MS;
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = Math.max(2, k * 0.008);
      ctx.beginPath();
      ctx.moveTo(f.pos[0] * k, f.pos[1] * k);
      ctx.lineTo(gx * k, 0.05 * k);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(f.pos[0] * k, f.pos[1] * k, (0.02 + age / 9000) * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.55 * Math.min(1, (HIT_NOTE_MS - age) / 500); // 半透明。終わりの0.5秒で消える
    ctx.font = `bold ${Math.max(15, k * 0.06)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd54a';
    ctx.fillText(`${o.names[f.by] ?? ''}の砲台が命中！`, k / 2, k * H * (0.25 + 0.06 * row++), k * 0.94); // 名前が長いときは縮めて収める
    ctx.globalAlpha = 1;
  }
}

function draw() {
  const { s, o } = ui.cur;
  const ctx = ui.ctx;
  const k = ui.scale;
  const sec = s.phase === 'ready' ? 0 : Math.min(since(goKey(s)) / 1000, durOf(s));
  // あと1回でおしまいのとき、盤のふちが赤く光る（2026-11-24 本人の選択「もっと控えめに」。style.css の .ac-canvas.pinch）。残機が2機以上の設定のときだけ
  ui.canvas.classList.toggle('pinch', s.phase === 'play' && sec < durOf(s) && livesOf(s) > 1 && ui.me !== null && s.dead[ui.me] === null && !ui.hit && livesOf(s) - ui.hits === 1);
  const slowAt = mySlow();
  const bt = slowClock(sec, slowAt); // 弾の時計（自分がスローを使ったあとは遅れる）
  const slowing = s.phase === 'play' && slowAt !== null && sec >= slowAt && sec < slowAt + SLOW_SEC;
  ctx.fillStyle = slowing ? '#261d4d' : '#121a2e'; // スローの間は紫がかった色にする
  ctx.fillRect(0, 0, k, k * H);
  if (slowing) {
    ctx.strokeStyle = 'rgba(180,160,255,0.85)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, k - 4, k * H - 4);
  }
  // 弾
  if (bt < ui.bt) ui.view = tracker(bulletsOf(s)); // 観戦で見る人を替えると、弾の時計が戻ることがある（スローを使った人）
  ui.bt = bt;
  const active = turretOn(s) ? ui.view(bt).concat(extraActive(s.seed, bt, slowAt)) : ui.view(bt);
  for (const b of active) {
    const [x, y] = posOf(b, bt);
    ctx.beginPath();
    ctx.arc(x * k, y * k, b.r * k, 0, Math.PI * 2);
    ctx.fillStyle = b.c;
    ctx.fill();
    if (b.shot) { // 砲台の弾は白い輪で見分ける
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(1.5, k * 0.004);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x * k, y * k, b.r * k * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }
  // ほかの人（半透明）
  const now = performance.now();
  const ship = (x, y, p, alpha, label) => {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(x * k, (y - SHIP_R * 1.3) * k);
    ctx.lineTo((x - SHIP_R) * k, (y + SHIP_R) * k);
    ctx.lineTo((x + SHIP_R) * k, (y + SHIP_R) * k);
    ctx.closePath();
    ctx.fillStyle = SEAT_COLORS[p % SEAT_COLORS.length];
    ctx.fill();
    if (label) {
      ctx.globalAlpha = Math.max(alpha, 0.85); // 名前は機体ほど薄くしない（2026-11-17 見た目の点検。紺の地で読めなかった）
      ctx.font = `bold ${Math.max(11, k * 0.032)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      const w = ctx.measureText(label).width / 2 + 2; // 横は盤のふちで切れないよう中へ寄せる（2027-01-01）
      const ly = (y + SHIP_R * 2.6) * k;
      ctx.fillText(label, clamp(x * k, w, k - w), ly + 3 > H * k ? (y - SHIP_R * 1.3 - 0.012) * k : ly); // 下のふちでは機体の上に出す
    }
    ctx.globalAlpha = 1;
  };
  for (let p = 0; p < s.n; p++) {
    if (p === ui.me || s.dead[p] !== null) continue;
    const g = craftOf(s, p);
    if (!g || (g.at && now - g.at > 1500)) continue;
    g.dx = g.dx === undefined ? g.x : g.dx + (g.x - g.dx) * 0.3; // 届いた位置へなめらかに
    g.dy = g.dy === undefined ? g.y : g.dy + (g.y - g.dy) * 0.3;
    ship(g.dx, g.dy, p, 0.4, o.names[p]);
  }
  if (turretOn(s) && s.phase !== 'ready') drawGuns(s, o, sec); // 上のふちの大砲（暗やみの下）
  // 暗やみ: 自機のまわりだけ明るく残し、ほかを暗くする（自分が残っている間だけ。始まる前もかける）
  if (darkOn(s) && ui.me !== null && s.dead[ui.me] === null && !ui.hit && s.phase !== 'end') {
    const g = ctx.createRadialGradient(ui.x * k, ui.y * k, LIGHT_IN * k, ui.x * k, ui.y * k, LIGHT_OUT * k);
    g.addColorStop(0, DARK + '0)');
    g.addColorStop(1, DARK + '0.97)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, k, k * H);
    if (slowing) { // スローのふちは暗やみの上にも出す
      ctx.strokeStyle = 'rgba(180,160,255,0.85)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, k - 4, k * H - 4);
    }
  }
  // 自分
  if (ui.me !== null) {
    if (s.dead[ui.me] === null && !ui.hit) {
      const safe = sec < ui.safeUntil; // 当たったあとの、当たらない間は点滅
      ship(ui.x, ui.y, ui.me, safe && Math.floor(now / 120) % 2 ? 0.25 : 1, '');
      ctx.beginPath();
      ctx.arc(ui.x * k, ui.y * k, HIT_R * k, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
    } else if (ui.boomAt && now - ui.boomAt < 600) {
      ctx.beginPath();
      ctx.arc(ui.x * k, ui.y * k, (0.02 + (now - ui.boomAt) / 6000) * k, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,200,80,0.8)';
      ctx.fill();
    }
  }
  if (turretOn(s)) drawDownFx(o);
  // 上の文字（砲台 ありでは、上のふちの大砲と重ならないよう下げる）
  const ty = turretOn(s) ? 0.135 : 0.06;
  ctx.font = `bold ${Math.max(13, k * 0.045)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  let text = '';
  if (s.phase === 'ready') {
    const left = Math.ceil((READY_MS - since(`danmaku:${s.seed}:ready`)) / 1000);
    ctx.font = `bold ${k * 0.18}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.fillText(left > 0 ? String(left) : 'スタート！', k / 2, k * H * 0.5);
  } else if (s.phase === 'end') text = 'おしまい！';
  else if (sec >= durOf(s)) text = 'そこまで！';
  else {
    const alive = aliveSeats(s).length;
    text = `残り ${Math.ceil(durOf(s) - sec)}秒・生き残り ${alive}/${s.n}`;
    if (livesOf(s) > 1 && ui.me !== null && s.dead[ui.me] === null && !ui.hit) text += `・残機 ${livesOf(s) - ui.hits}`;
    const wait = shotWait();
    if (wait !== null) text += wait > 0 ? `（砲台 あと${wait.toFixed(1)}秒）` : '（砲台: 押すと撃つ）';
    else if (ui.me !== null && (s.dead[ui.me] !== null || ui.hit)) text += '（観戦中）';
  }
  if (text) {
    // 弾が字の下を通っても読めるよう、半透明の下地を敷く（2026-11-17 見た目の点検）
    const w = ctx.measureText(text).width + 16, h = Math.max(13, k * 0.045) * 1.5;
    ctx.fillStyle = 'rgba(10, 14, 30, .55)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(k / 2 - w / 2, k * ty - h * 0.72, w, h, h / 2);
    else ctx.rect(k / 2 - w / 2, k * ty - h * 0.72, w, h); // roundRect の無い古いブラウザ（iOS 15 以前など）
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(text, k / 2, k * ty);
  }

  // スロー: 自分が使っている間の残り・ほかの人が使った知らせ
  ctx.font = `bold ${Math.max(12, k * 0.04)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  ctx.fillStyle = '#d7ccff';
  if (slowing) ctx.fillText(`⏱ スロー あと${(slowAt + SLOW_SEC - sec).toFixed(1)}秒`, k / 2, k * (ty + 0.055));
  if (ui.slowNote && now - ui.slowNote.at < SLOW_NOTE_MS && s.phase === 'play') {
    ctx.fillText(`⏱ ${o.names[ui.slowNote.p] ?? ''} がスロー！`, k / 2, k * (ty + (slowing ? 0.11 : 0.055)));
  }
}

function step() {
  const { s, o } = ui.cur;
  if (s.phase !== 'play' || ui.me === null || !o.canMove) return;
  const sec = since(goKey(s)) / 1000;
  if (sec > durOf(s)) return;
  const stop = performance.now() - (ui.last ?? performance.now());
  const late = ui.last === null && sec * 1000 > LATE_GAP; // 始まったときに見ていなかった（別のタブ・別のアプリ）
  const dt = Math.min(0.05, stop / 1000);
  ui.last = performance.now();
  if (stop >= AWAY_MS || late) ui.safeUntil = Math.max(ui.safeUntil, sec + SAFE_SEC); // CPU から返してもらった直後は、自機が弾の上にいることがある（代打の最後の当たりとも重ならない）
  // キーボード（矢印キー）
  const kx = (ui.keys.has('ArrowRight') ? 1 : 0) - (ui.keys.has('ArrowLeft') ? 1 : 0);
  const ky = (ui.keys.has('ArrowDown') ? 1 : 0) - (ui.keys.has('ArrowUp') ? 1 : 0);
  if (kx || ky) { ui.x = clamp(ui.x + kx * 0.6 * dt, 0.02, 0.98); ui.y = clamp(ui.y + ky * 0.6 * dt, 0.02, H - 0.02); }
  if (s.dead[ui.me] !== null || ui.hit) return;
  ui.hits = Math.max(ui.hits, s.hits[ui.me]); // 合図が途切れた間に CPU が当たった分（数がずれると、次の当たりが手にならない）
  const bt = slowClock(sec, mySlow()); // 弾の時計。当たった時刻（ms）は実の時計のまま
  const active = turretOn(s) ? ui.mine(bt).concat(extraActive(s.seed, bt, mySlow())) : ui.mine(bt);
  const hb = sec >= ui.safeUntil ? hitAt(active, bt, ui.x, ui.y) : null;
  if (hb) {
    ui.boomAt = performance.now();
    ui.boomPos = [ui.x, ui.y];
    o.onMove({ t: 'hit', ms: Math.round(sec * 1000), k: ui.hits, ...byOf(hb) });
    ui.hits += 1;
    if (ui.hits >= livesOf(s)) { ui.hit = true; return; }
    ui.safeUntil = sec + SAFE_SEC; // 残機があれば続ける
  }
  // 最後の1人になって、ほかの全員より長くもったら終わり
  const others = s.dead.filter((v, p) => p !== ui.me);
  if (s.n >= 2 && others.every((v) => v !== null) && sec * 1000 > maxDead(s) && !ui.sentLast) {
    ui.sentLast = true;
    o.onMove({ t: 'last', ms: Math.round(sec * 1000) });
  }
  ui.selfPos = [ui.me, +ui.x.toFixed(3), +ui.y.toFixed(3)]; // よけている間だけ送る（sendPositions）
}

// 自分の位置と、ホストの端末では CPU の位置も送る（ほかの人の画面に出すため）。
// 自分の分と CPU の分は1通にまとめる（2026-11-19。前は別々に 0.1秒ごとで、ホストは1秒に20通送っていた。SEND_MS の所のわけ）
function sendPositions() {
  const { s, o } = ui.cur;
  const self = ui.selfPos;
  ui.selfPos = null;
  const now = performance.now();
  if (s.phase !== 'play' || now - ui.lastSend < SEND_MS) return;
  const a = self ? [self] : [];
  for (let p = 0; p < s.n; p++) {
    const c = simOf(s, p); // 本人が戻った席の古い動きは送らない（機体が2か所を行き来した。2026-12-23 の点検）
    if (c && !c.dead && s.dead[p] === null) a.push([p, +c.x.toFixed(3), +c.y.toFixed(3)]);
  }
  if (!a.length) return;
  ui.lastSend = now;
  o.stream({ a, t: Math.round(since(goKey(s))) });
}

// 途中から開いた画面だけ、時計を送り手の時計まで進める。通信のゆれで細かく飛ばないよう、LATE_GAP より遅れているときだけ
const LATE_GAP = 400;
let lateSeed = null; // 途中から開いた対局の種
function syncLate(t) {
  const { s } = ui.cur;
  if (!ui.late || s.phase !== 'play' || !Number.isFinite(t) || t > durOf(s) * 1000 || t - since(goKey(s)) < LATE_GAP) return;
  sinceAtLeast(goKey(s), t);
  ui.safeUntil = t / 1000 + SAFE_SEC; // 読み込み直した人は、弾がいきなり進んだ所に出るので、少しの間は当たらない
}

function loop(token) {
  if (ui !== token || !ui.canvas.isConnected) return;
  if (ui.wrap.clientWidth !== ui.boxW) resize(); // 画面の幅が変わった（向きを変えたときなど、知らせを取りこぼしても合わせ直す）
  if (ui.cur.s.phase === 'play' && performance.now() - ui.frameAt > STOP_MS && stalled?.seed !== ui.cur.s.seed) stalled = { seed: ui.cur.s.seed, at: stopAt(ui.cur.s) };
  ui.frameAt = performance.now();
  step();
  fireAim();
  sendPositions();
  draw();
  slowButton();
  requestAnimationFrame(() => loop(token));
}

function resize() {
  if (!ui?.canvas.isConnected) return;
  ui.scale = fitCanvas(ui.canvas, ui.ctx, H, { below: 24 });
  ui.boxW = ui.wrap.clientWidth;
}
if (typeof window !== 'undefined') window.addEventListener('resize', resize);

export default {
  id: 'danmaku',
  name: '弾幕回避',
  icon: '💫',
  desc: 'みんな同じ弾幕の中を、指でよけ続ける。長く残った人の勝ち',
  ready: true,
  multi: true,
  realtime: true,
  lookCpu: true,
  minPlayers: 2,
  // 自己ベスト（ランキング）: 生き残った時間（ms）。最後の1人がほかの全員より長くもって終わったときは、その「last」の手の時刻
  // （局面の scoreOf は時間いっぱいとして数えるので使わない）。局面の形を変えないよう、手の一覧から読む
  record: {
    label: '生き残った時間',
    of: (s, p, moves = []) => (unseen(s, p) || (ui?.me === p && stallOf(s) < Math.min(s.dead[p] ?? Infinity, durOf(s) * 1000)) ? null : s.dead[p] ?? moves.findLast((m) => m?.t === 'last' && m.p === p)?.ms ?? durOf(s) * 1000),
    fmt: (v) => `${(Math.floor(v / 100) / 10).toFixed(1)}秒`,
    keys: ['time', 'lives', 'level', 'dark', 'slow', 'turret'], gc: ['level', 'time'], late: ['turret'], // turret は 2026-12-03 に足した（なしのときは前の鍵のまま。records.js の recordKey）
  },
  maxPlayers: 10,
  settings: [
    { key: 'time', label: '時間', desc: 'この時間まで残った人は全員1位。後ほど弾が多く速くなる', def: '90', choices: [['60', '60秒'], ['90', '90秒'], ['120', '120秒']] },
    { key: 'lives', label: '残機', desc: '何回当たったら脱落するか。2機・3機なら、当たっても2秒は当たらずに続けられる', def: 1, choices: [[1, '1機（当たったら脱落）'], [2, '2機'], [3, '3機']] },
    { key: 'level', label: '難しさ', desc: '弾の数と速さ。やさしいは少なく遅く、むずかしいは多く速い', def: 'normal', choices: [['easy', 'やさしい'], ['normal', 'ふつう'], ['hard', 'むずかしい']] },
    { key: 'dark', label: '暗やみ', desc: '自分の自機のまわりしか見えない。弾が近くに来てから見えるので、すばやくよける', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'slow', label: 'スロー', desc: 'ありなら1人1回、⏱ スローを押すと3秒のあいだ自分の画面の弾がゆっくりになる（危ないときの切り札）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'turret', label: 'やられたら砲台', desc: 'ありなら、脱落した人は砲台になり、盤を押すと上から弾を3つ撃てる（3秒に1回）。残っている人のじゃまをする（3人以上で効く）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { time: '90', level: 'normal', lives: 1, slow: 'off', dark: 'off', turret: 'off', ...rules };
    const s = { n, seed, rules: r, phase: 'ready', dead: Array(n).fill(null), hits: Array(n).fill(0), step: 0 };
    if (r.slow === 'on') s.slow = Array(n).fill(null); // スローを使った時刻（ms）。なしのときは持たない
    if (r.turret === 'on') {
      s.shots = []; // 砲台が撃った弾 [{ p, x, k, ms }]。なしのときは持たない
      s.downBy = Array(n).fill(null); // だれの砲台の弾で脱落したか（席。砲台の弾でなければ null）
    }
    return s;
  },

  turn() { return null; },
  // 砲台 ありでは、脱落した人も撃つために動ける
  canAct(s, p) { return s.phase === 'play' && (s.dead[p] === null || turretOn(s)); },
  outOf(s, p) { return s.dead[p] !== null; }, // 脱落した席（砲台）。よそ見で CPU が撃っても、部屋の最高記録からは外さない（main.js の lookTook）
  sound(a, b, m, me) {
    if (m.p === -1) return 'question';
    if (m.t === 'hit') return m.p === me ? 'wrong' : 'pop';
    if (m.t === 'slow') return 'call';
    if (m.t === 'shot') return m.p === me ? null : 'drop'; // ほかの人の砲台が撃った
    return null;
  },
  result(s) {
    if (s.phase !== 'end') return null;
    const sc = Array.from({ length: s.n }, (_, p) => scoreOf(s, p));
    const top = Math.max(...sc);
    const winners = sc.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
    return { winners, scores: sc, survived: aliveSeats(s) };
  },
  resultText(res, me, pn) {
    const ws = res.winners;
    if (ws.length === 1) return ws[0] === me ? 'あなたの勝ち！🎉' : `${pn(ws[0])}の勝ち！`;
    return `${ws.map(pn).join('・')}が最後まで残った！${ws.includes(me) ? '🎉' : ''}`;
  },
  phaseText(s, me) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    if (me >= 0 && s.dead[me] !== null) {
      return `あなたは ${(s.dead[me] / 1000).toFixed(1)}秒 もちました。` + (turretOn(s) && s.phase === 'play' ? '砲台になりました。盤を押すと、その真上から弾を撃てます！' : 'ほかの人を見ています…');
    }
    return darkOn(s) && me >= 0 ? '暗やみ: 自分のまわりしか見えない。弾をよけ続けよう！' : '弾をよけ続けよう！';
  },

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
    if (s0.phase !== 'play' || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    if (typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > durOf(s0) * 1000) return null;
    if (m.t === 'shot') { // 砲台が撃った（脱落した人だけ・3秒に1回・同じ手は1回だけ）
      if (!turretOn(s0) || s0.dead[m.p] === null || m.ms < s0.dead[m.p]) return null;
      if (typeof m.x !== 'number' || !(m.x >= 0 && m.x <= 1)) return null;
      const mine = shotsBy(s0, m.p);
      if (m.k !== mine.length) return null;
      if (mine.length && m.ms - mine[mine.length - 1].ms < COOL_SEC * 1000) return null;
      const s = clone(s0);
      s.step += 1;
      s.shots.push({ p: m.p, x: Math.round(m.x * 1000) / 1000, k: m.k, ms: Math.round(m.ms) });
      return s;
    }
    if (s0.dead[m.p] !== null) return null;
    const s = clone(s0);
    s.step += 1;
    if (m.t === 'slow') {
      if (!slowOn(s0) || s0.slow[m.p] !== null) return null; // なし・2回目は弾く
      s.slow[m.p] = Math.round(m.ms);
      return s;
    }
    if (m.t === 'hit') {
      if ((m.k ?? 0) !== s0.hits[m.p]) return null; // 同じ当たりが2回届いた
      s.hits[m.p] += 1;
      if (s.hits[m.p] < livesOf(s0)) return s; // 残機がある
      s.dead[m.p] = Math.round(m.ms);
      // 砲台の弾で落とした（by: 撃った人の席。その人が当たるより前に撃っていること（撃てるのは脱落した人だけなので、自分・残っている人はここで外れる）。合わなければ by だけ無視する）
      if (turretOn(s0) && Number.isInteger(m.by) && shotsBy(s0, m.by).some((x) => x.ms <= m.ms)) s.downBy[m.p] = m.by;
      if (aliveSeats(s).length === 0) s.phase = 'end';
      return s;
    }
    if (m.t === 'last') {
      // 最後の1人が、ほかの全員より長くもった
      if (aliveSeats(s0).length !== 1 || m.ms < maxDead(s0)) return null;
      s.phase = 'end';
      return s;
    }
    return null;
  },

  // CPU（と部屋を出た人の席）: ホストの端末で、始まりからの時刻まで少しずつよける動きを進める
  cpuDelay(s) { return s.phase === 'play' ? 100 : 500; },
  cpu(s, p) {
    if (s.phase !== 'play') return null;
    const key = `${s.seed}:${p}`;
    const now = Math.min(since(goKey(s)) / 1000, durOf(s));
    syncShots(s, now);
    if (s.dead[p] !== null) return turretOn(s) ? cpuShot(s, p, now) : null;
    let c = sims.get(key);
    // 前に代わったときの覚えの続きから計算すると、間に本人がよけていた時刻で当たったことになる（2026-12-23 の点検）。いまの所から作り直す
    const from = (uiOf(s)?.me === p ? { x: ui.x, y: ui.y } : uiOf(s)?.ghosts.get(p)) ?? c;
    if (c && now - c.seen >= TAKE_SEC) c = null;
    if (!c) {
      uiOf(s)?.ghosts.delete(p); // 引き継いだら、本人から届いた位置は古い
      // slowAt: スローを使った実の秒（部屋を出た人がもう使っていたら、それを引き継ぐ）。hitAt も、部屋を出た人がもう当たった回数ぶんを埋めておく（送るのはその先だけ）
      const used = slowOn(s) && s.slow[p] !== null ? s.slow[p] / 1000 : null;
      c = { x: from?.x ?? 0.2 + Math.random() * 0.6, y: from?.y ?? H - 0.15, vx: 0, vy: 0, timer: 0, sec: now, dead: null, hitAt: Array(s.hits[p]).fill(0), hitBy: Array(s.hits[p]).fill(null), safe: 0, slowAt: used, view: tracker(bulletsOf(s)) };
      sims.set(key, c);
      if (sims.size > 40) sims.delete(sims.keys().next().value);
    }
    c.seen = now;
    const dt = 1 / 30;
    while (!c.dead && c.sec + dt <= now) {
      c.sec += dt;
      const bt = slowClock(c.sec, c.slowAt); // 弾の時計（スローを使ったあとは遅れる）
      const active = turretOn(s) ? c.view(bt).concat(extraActive(s.seed, bt, c.slowAt)) : c.view(bt);
      cpuStep(c, active, bt, dt, Math.random, darkOn(s) ? CPU_SENSE_DARK : CPU_SENSE);
      // スロー: 弾がすぐそばに来たとき、ときどき使う（1回だけ）
      if (slowOn(s) && c.slowAt === null && c.sec >= c.safe && Math.random() < 0.15 && dangerAt(active, bt, c.x, c.y)) { c.slowAt = c.sec; c.timer = 0; } // すぐよけ直す
      const hb = c.sec >= c.safe ? hitAt(active, bt, c.x, c.y) : null;
      if (hb) {
        c.hitAt.push(Math.round(c.sec * 1000));
        c.hitBy.push(byOf(hb).by ?? null);
        c.safe = c.sec + SAFE_SEC;
        if (c.hitAt.length >= livesOf(s)) c.dead = c.hitAt[c.hitAt.length - 1];
      }
    }
    if (slowOn(s) && s.slow[p] === null && c.slowAt !== null) return { t: 'slow', ms: Math.round(c.slowAt * 1000) }; // 当たりより先に送る
    const k = s.hits[p];
    if (k < c.hitAt.length) return { t: 'hit', ms: c.hitAt[k], k, ...(c.hitBy[k] !== null ? { by: c.hitBy[k] } : {}) }; // まだ送っていない当たり（1回に1つずつ）
    const others = s.dead.filter((v, q) => q !== p);
    if (others.every((v) => v !== null) && now * 1000 > maxDead(s)) return { t: 'last', ms: Math.round(now * 1000) };
    return null;
  },

  onStream(d) {
    if (!ui || !Array.isArray(d?.a)) return;
    syncLate(d.t);
    for (const e of d.a) {
      if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] === ui.me) continue;
      const g = ui.ghosts.get(e[0]) ?? {};
      g.x = clamp(Number(e[1]) || 0, 0, 1);
      g.y = clamp(Number(e[2]) || 0, 0, H);
      g.at = performance.now();
      ui.ghosts.set(e[0], g);
    }
  },

  render(root, s, o) {
    if (s.phase === 'play' && (!seen(`danmaku:${s.seed}:ready`) || (!seen(goKey(s)) && !root.contains(ui?.canvas ?? null)))) lateSeed = s.seed; // 始まってから初めて描いた画面（「よーい」だけ見て待合室へ行った人も）
    leftFlash(root, 'danmaku:' + s.seed, aliveSeats(s).length, true); // だれかが脱落したら「のこり◯人」（2026-11-24。party.js の leftFlash）
    if (turretOn(s) && s.phase !== 'ready') syncShots(s, since(goKey(s)) / 1000); // 砲台の弾を、手を受け取ったいまの時刻に出す
    const me = o.me >= 0 && !o.watching ? o.me : null; // 観戦で見ている人は、ほかの機体と同じに届いた位置で描く（2026-12-23 の点検）
    const sc = s.dead.map((v) => (v === null ? '' : (v / 1000).toFixed(1)));
    const lives = livesOf(s);
    const chips = scoreChips(o, s.dead.map(() => 0), {
      extra: (p) => {
        const t = s.dead[p] === null ? (s.phase === 'end' ? '最後まで' : lives > 1 ? `残機 ${lives - s.hits[p]}` : '') : `${esc(sc[p])}秒で脱落`;
        return slowOn(s) && s.slow[p] !== null && s.phase !== 'end' ? `${t}${t ? '・' : ''}⏱済` : t; // スローを使った人
      },
    });
    chips.querySelectorAll('.pt-score').forEach((e) => e.remove());
    const key = `${s.seed}:${me}`;
    if (s.phase === 'play' && drawn !== s.seed) {
      drawn = s.seed;
      // 時計は、始まりの合図が届いたいまから数える（描き替えから数え始めると、裏にいる間に始まったとき、戻った時が0になる）。
      // 画面ごと止まっていて途中から数える時計（party.js の lendClocks）をもらったときは、止まっていた分を自己ベストに数えない
      if (since(goKey(s)) > STOP_MS && wasOpen(s)) stalled = { seed: s.seed, at: 0 };
    }
    if (ui?.key === key && root.contains(ui.canvas)) {
      chips.scrollLeft = ui.chips.scrollLeft;
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.cur = { s, o };
      ui.wrap.classList.toggle('ac-live', s.phase === 'play' && me !== null && s.dead[me] === null);
      noteDowns(s, false); // 砲台の弾で落ちた人が増えたら演出する
      if (slowOn(s)) { // ほかの人がスローを使ったら知らせる
        s.slow.forEach((v, p) => {
          if (v === null || ui.slowSeen[p]) return;
          ui.slowSeen[p] = true;
          if (p !== me) ui.slowNote = { p, at: performance.now() };
        });
      }
      return;
    }
    // 待合室から戻った: 離れていた間は CPU が動かしている。盤を作り直すと frameAt が新しくなるので、先に止まった時刻を覚える
    if (s.phase === 'play' && ui?.key === key && performance.now() - ui.frameAt > STOP_MS && stalled?.seed !== s.seed) stalled = { seed: s.seed, at: stopAt(s) };
    root.innerHTML = '';
    root.className = 'board ac';
    const wrap = document.createElement('div');
    wrap.className = 'ac-field';
    const canvas = document.createElement('canvas');
    canvas.className = 'ac-canvas';
    const note = document.createElement('p');
    note.className = 'ac-note';
    const tip = '画面を指でなぞると、なぞった分だけ自機が動きます（パソコンはマウスか矢印キー）。当たるのは真ん中の白い点だけ。';
    const ph = phraseHtml(tip); // 「パソコ／ン」と言葉の途中で折れないように
    if (ph) { note.classList.add('phrase'); note.innerHTML = ph; } else note.textContent = tip;
    wrap.append(canvas);
    let slowBtn = null;
    if (slowOn(s)) {
      const bar = document.createElement('div');
      bar.className = 'dm-slow';
      slowBtn = document.createElement('button');
      slowBtn.type = 'button';
      slowBtn.className = 'btn small secondary dm-slow-btn';
      slowBtn.textContent = '⏱ スロー（1回だけ）';
      slowBtn.disabled = true;
      slowBtn.title = 'パソコンはスペースキーでも押せます';
      slowBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); useSlow(); }); // 押した瞬間に効かせる
      slowBtn.addEventListener('click', useSlow); // キーボードで押したとき（2回目は canSlow が弾く）
      bar.append(slowBtn);
      root.append(chips, bar, wrap, note);
    } else root.append(chips, wrap, note);
    const spacer = document.createElement('div'); // ページの下が足りずに真ん中まで送れないときの余白
    root.append(spacer);
    // 大きさは上から測って決め（resize）、描き終わってから弾幕の場が画面の縦の真ん中に来るように送る
    // （2026-11-16 本人の依頼「遊びが始まる前に画面の縦位置を中央に移動させてから開始する」。前は一番上へ戻していた）
    if (s.phase !== 'end') window.scrollTo(0, 0);
    since(`danmaku:${s.seed}:ready`);
    // 始まってから盤を作った画面（読み込み直し・待合室から戻った・空いた席に入った）は、弾の上に出ることがあるので少しの間は当たらない
    const lateSafe = s.phase === 'play' && since(goKey(s)) > LATE_GAP ? since(goKey(s)) / 1000 + SAFE_SEC : 0;
    ui = {
      key, canvas, ctx: canvas.getContext('2d'), chips, wrap, me, cur: { s, o }, scale: 300,
      x: START.x, y: START.y, hit: me !== null && s.hits[me] >= livesOf(s), hits: me !== null ? s.hits[me] : 0, safeUntil: lateSafe, boomAt: 0, sentLast: false, lastSend: 0, selfPos: null, last: null, frameAt: performance.now(),
      ghosts: new Map(), keys: new Set(), view: tracker(bulletsOf(s)), bt: 0, mine: tracker(bulletsOf(s)),
      shotAt: null, slowBtn, slowAt: null, slowNote: null, slowSeen: slowOn(s) ? s.slow.map((v) => v !== null) : [],
      late: lateSeed === s.seed, aim: null, gunAt: new Map(), gunDraw: new Map(), downSeen: [], downFx: [], boomPos: null,
    };
    wrap.classList.toggle('ac-live', s.phase === 'play' && me !== null);
    noteDowns(s, true); // 開き直す前にもう落ちていた分は演出しない
    resize();
    if (s.phase !== 'end') setTimeout(() => centerInView(wrap, spacer), 0);
    // なぞった分だけ動かす（指で自機が隠れないように）。マウスは押さなくても、その位置へ動く
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => {
      const b = toBoard(canvas, e);
      if (shotWait() !== null) { aim(b.x); e.preventDefault(); return; } // 砲台: 押した所へ大砲が滑り、その真上から撃つ
      if (drag && drag.id !== e.pointerId) return; // 2本目の指では持ち替えない（2026-12-23 の点検）
      drag = { id: e.pointerId, bx: b.x, by: b.y, x: ui.x, y: ui.y };
      try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れていたとき */ }
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => {
      const b = toBoard(canvas, e);
      if (drag && drag.id === e.pointerId) {
        ui.x = clamp(drag.x + (b.x - drag.bx) * 1.2, 0.02, 0.98);
        ui.y = clamp(drag.y + (b.y - drag.by) * 1.2, 0.02, H - 0.02);
      } else if (e.pointerType === 'mouse') {
        ui.x = clamp(b.x, 0.02, 0.98);
        ui.y = clamp(b.y, 0.02, H - 0.02);
      }
      e.preventDefault();
    });
    const up = (e) => { if (drag?.id === e.pointerId) drag = null; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    const token = ui;
    const kd = (e) => {
      if (ui !== token || !canvas.isConnected) { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', off); return; } // 盤が画面から消えたら外す（2026-12-23 の点検。前は遊び終わっても矢印とスペースを止めていた）
      if (ui.me === null || ui.cur.s.phase === 'end' || ui.cur.s.dead[ui.me] !== null || !keyForGame(e, canvas)) return;
      if (e.key.startsWith('Arrow')) { ui.keys.add(e.key); e.preventDefault(); } else if (e.key === ' ' && ui.slowBtn) { e.preventDefault(); useSlow(); }
    };
    const ku = (e) => { if (ui === token) ui.keys.delete(e.key); };
    window.addEventListener('keydown', kd);
    const off = () => { if (ui === token) ui.keys.clear(); }; // 押したまま別の窓へ行くと、離した知らせが届かない
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', off);
    loop(ui);
  },
};
