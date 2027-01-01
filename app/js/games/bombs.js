// 2色爆弾サバイバル（本人の案。2026-10-05）。自分の盤の入り口から赤と青の爆弾が歩きながら出てくる。
// 枠は各色に「5」と「10」が1つずつ、合計4つ。爆弾を指でつまんで同じ色の枠へ入れ、5の枠に5個（10の枠に10個）入れたら、
// その数の爆弾が、生き残りの中からランダムに選んだ相手の盤へ飛んでいく。
// 爆弾は出てから FUSE 秒で爆発する（最後の3秒は点滅。2026-10-26 までは2.5秒）。入れずに爆発させる・違う色の枠に入れるとライフが1減り、3回で脱落。最後まで残った人の勝ち。
// 出てくる間は時間とともに短くなり、一度に出る数も増える（だんだん忙しくなる）。
// 詳細設定（2026-10-06 本人の決定）: ライフ 1・3（最初）・5。速さ ゆっくり・ふつう（最初）・はやい は
//   「忙しさの曲線のどこから始めるか」だけを決める（本人の指定）。いちばん短い間（0.55秒）と一度に出る数の上限（3個）はどれも同じ。
//   忙しさ L = 始まりからの秒数 ＋ 速さの差（START）。数字は Claude の判断。
// 詳細設定「送る相手」（2026-10-24 本人の決定。28回目の案。key は aim）: くじ（最初。今までと同じ）・選べる。選べるでは、上の名前の札を押すと
//   その人をねらう（🎯。もう一度押すとくじに戻る）。送りの手に to を入れ、届いた局面でその人がまだ生き残っていればその人へ、いなければ今までどおりくじ（sendTarget）。
//   Claude の判断: ねらいは次に変えるまで続く（ねらった人が脱落したらくじに戻る）。CPU はくじのまま（弱めのまま・特定の人を責めないように）。
//
// 自分の盤の爆弾の動きは自分の端末だけで計算する（ほかの人の盤は見えない）。手の一覧に入るのは「爆発した」「送った」だけ。
// 送る相手は手の一覧の中身から決める（全員同じ相手になる）。届いた分は、その人の端末が入り口から出す（受け取った合計 inc と、
// 出し終えた数を比べる。開き直したときは、それまでに届いた分は出さない）。
//
// 2026-10-26 本人の依頼（作りは Claude の判断）:
//   相手から届いた爆弾は、入り口からでなく上から降ってくる（横の位置も、止まる高さ ty もばらばら。歩く場所の全体に散らばる。
//   2026-10-30 本人の依頼で、止まる高さを上の端からばらばらに替えた。降りきるまでは壁で跳ね返らない。fall）。
//   始まってから BOTTOM_AT 秒たつと、歩く場所の下にも入り口が開き、ふつうに出てくる爆弾の半分が下から出る（速さの設定によらず同じ時間）。
//   爆発まで BLINK（3秒）を切った爆弾は、点滅に合わせて大きくなったり戻ったりし、つまめる範囲も広くなる（urgent）。
//   爆弾どうしは、直径の75%より深くは重ならない（中心の間を MIN_GAP 以上に押し離す。つまんでいる爆弾は動かさない）。
//
// 2026-11-03 本人の依頼（分かれ目は Claude の問いに本人が答えた。数字は Claude の判断）:
//   - ほかの人から届いた爆弾は、爆発までの時間を FUSE（9秒）〜 INC_FUSE（15秒）の間でずらす（一度にまとめて爆発しないように）。
//     ずらし方は届いた順に黄金比で散らす（incFuse。何個届いてもばらける）。CPU の盤も同じ。
//   - 退避スペース（盤の下。SHELTER）: どちらの色でも5個まで置け、置いている間は爆発までの時間が止まる（本人の選択）。取り出すと続きから進む。
//   - 詳細設定「送る数」（鍵は send）: 1個/2個（5の枠→1個・10の枠→2個）・半分（5→3個・10→5個）・ふつう（最初。5→5個・10→10個）。手の k は枠の大きさのまま、届く数を apply で決める。
//   - 入り口から出てくる爆弾を、時間とともに前より早く増やす（spawnGap・spawnCount。いちばん短い間 0.55→0.45秒、2個がまざり始めるのを L=60→40、3個を L=180→120）。
//   - 「違う色の枠に入れてもライフが減らない」不具合: ゲストの端末で、自分の爆発の手がホストの一覧とすれ違って消えると、
//     それからあとの爆発の手が全部「何回目か」が合わずに受け付けられなくなっていた。爆発・送りは端末の中で数えておき、
//     局面の数のほうが少なければ 0.5秒ごとに「局面の数＋1回目」として送り直す（同じ手が2回届いても2回目は反則なので、二重には数えない）。
// 進行: ready →(3秒)→ go → play → 生き残りが1人以下で end
// 手: { p: -1, t: 'go' } / { p, t: 'boom', n: その人の何回目の爆発か } / { p, t: 'send', n: 何回目の送りか, k: 5 | 10, to?: ねらった席（送る相手が「選べる」のときだけ） }

import { mulberry32, tapUp } from './util.js';
import { since, scoreChips, leftFlash } from './party.js';
import { fitCanvas, toBoard, clamp, centerInView } from './action.js';

const READY_MS = 3000;
export const LIVES = 3;
export const FUSE = 9; // 秒
const BLINK = 3; // 最後の何秒を点滅させるか（2026-10-26 に 2.5 から。点滅に合わせて大きくもなる）
const PULSE = 1.35; // 点滅しているときの大きさ
const GRAB = 0.075; // 指でつまめる範囲（爆弾の中心から）
const GRAB_URGENT = 0.1; // 爆発まで3秒を切った爆弾をつまめる範囲
const BOTTOM_AT = 30; // 下の入り口が開くまでの秒数
export const INC_FUSE = 15; // ほかの人から届いた爆弾の、爆発までのいちばん長い秒数
export const incFuse = (k) => FUSE + (INC_FUSE - FUSE) * ((k * 0.6180339887) % 1); // k = 届いた何個目か（0から）
export const H = 1.45; // 1.42 から: 「⏸ 退避」の見出しを上の枠と下の点線の間に収めるため、退避スペースを 0.025 下げた（2026-11-17 見た目の点検）
const SHELTER = { x0: 0.02, x1: 0.98, y0: 1.28, y1: 1.42, cap: 5 }; // 退避スペース（盤の下）
const STOP_SEC = 3; // 描き替えがこれより長く止まったら、止まっていたと見る（裏に回った画面でもふつうは1秒おき）
const AWAY_SEC = 5; // これより長く止まっていたら、その間はホストの CPU が代わりに打っている（main.js の LOOK_CPU_MS と同じ長さ）
const HOST_SEC = 40; // 部屋を作った人の画面ごと止まったときは CPU も動いていないので、これより短ければ、その間に届いた爆弾も出す
const CATCH_MS = 5000; // 戻ってから、止まっていた間の局面が届くのを待つ長さ（スマホは、つなぎ直しに3秒より長くかかることがある）
const LIVE_MS = 2500; // 戻ってこれを過ぎたら、1手だけ進んだ局面は、いない間の分でなく、いま打たれた手と見る（消すと、戻ったあとに送られた爆弾が降らない）
const RETRY_MS = 500; // 局面に入っていない自分の爆発・送りを送り直す間
const R = 0.035; // 爆弾の半径
const COLOR = ['#e74c3c', '#3b7ddd'];
const COLOR_NAME = ['赤', '青'];
const FIELD = { x0: 0.26, x1: 0.74, y0: 0.2, y1: 1.21 };
const DOOR = { x: 0.5, y: 0.13 };
const MIN_GAP = R * 2 * 0.25; // 爆弾の中心どうしの近さの下限（直径の75%までしか重ならない）
// 枠: 左が赤、右が青。上が 5、下が 10
const BOXES = [
  { c: 0, cap: 5, x0: 0.02, x1: 0.23, y0: 0.2, y1: 0.58 },
  { c: 0, cap: 10, x0: 0.02, x1: 0.23, y0: 0.63, y1: 1.21 },
  { c: 1, cap: 5, x0: 0.77, x1: 0.98, y0: 0.2, y1: 0.58 },
  { c: 1, cap: 10, x0: 0.77, x1: 0.98, y0: 0.63, y1: 1.21 },
];
// 速さごとの、忙しさの曲線の始まり（秒）。ゆっくりは間 1.8秒から、はやいは 1.14秒から・2個同時が出始める所から
export const START = { slow: -50, normal: 0, fast: 60 };
// 忙しさ L のとき、次が出るまでの秒数
export const spawnGap = (L) => Math.max(0.45, 1.5 - L * 0.0085);
// 忙しさ L のとき、一度に出る数（r は 0〜1 の乱数）。L=40 から2個がまざり始め、L=120 から3個もまざる
export function spawnCount(L, r) {
  const p3 = clamp((L - 120) / 200, 0, 0.25);
  const p2 = clamp((L - 40) / 200, 0, 0.5);
  return r < p3 ? 3 : r < p3 + p2 ? 2 : 1;
}
export const levelOf = (s, t) => t + (START[s.rules?.speed] ?? 0);
// 詳細設定「送る数」: 枠の大きさ k（5か10）から、相手に届く数
export const SENDS = { one: { 5: 1, 10: 2 }, half: { 5: 3, 10: 5 }, normal: { 5: 5, 10: 10 } };
export const sendCount = (s, k) => (SENDS[s.rules?.send] ?? SENDS.normal)[k];
export const livesOf = (s) => s.lives ?? LIVES;

const goKey = (s) => `bombs:${s.seed}:go`;
const clone = (s) => ({ ...s, boom: s.boom.slice(), sent: s.sent.slice(), inc: s.inc.slice(), out: s.out.slice(), log: s.log.slice() });
export const aliveOf = (s) => s.out.map((v, p) => (v === null ? p : -1)).filter((p) => p >= 0);

// 送る相手: 送った人以外の生き残りから、種と手の数で決める（全員の端末で同じになる）
export function targetOf(s, from) {
  const cand = aliveOf(s).filter((p) => p !== from);
  if (!cand.length) return -1;
  const rng = mulberry32((s.seed ^ Math.imul(s.step + 1, 0x9e3779b1)) >>> 0);
  return cand[Math.floor(rng() * cand.length)];
}

// 送りの手が届いたときの相手。送る相手が「選べる」で、ねらった人が自分以外の生き残りならその人、ほかはくじ（届いたときには脱落していることもあるため）
export const canAim = (s) => s.rules?.aim === 'pick';
export function sendTarget(s, m) {
  const ok = canAim(s) && Number.isInteger(m.to) && m.to !== m.p && m.to >= 0 && m.to < s.n && s.out[m.to] === null;
  return ok ? m.to : targetOf(s, m.p);
}

/* ---------- 画面 ---------- */

let ui = null;

const inShelter = (x, y) => x >= SHELTER.x0 - 0.02 && x <= SHELTER.x1 + 0.02 && y >= SHELTER.y0 - 0.03 && y <= SHELTER.y1 + 0.03;
const slotX = (j) => SHELTER.x0 + ((SHELTER.x1 - SHELTER.x0) * (j + 0.5)) / SHELTER.cap;
const slotY = (SHELTER.y0 + SHELTER.y1) / 2;
// 爆発までの残り秒数（退避スペースに置いている間は止まっている）
const leftOf = (b, sec) => b.fuse - ((b.stashAt ?? sec) - b.born);

function boxAt(x, y) {
  return BOXES.findIndex((b) => x >= b.x0 - 0.02 && x <= b.x1 + 0.02 && y >= b.y0 - 0.02 && y <= b.y1 + 0.02);
}

// 爆弾を1つ出す。incoming = 相手から届いた（上から降ってくる）、bottom = 下の入り口から
function spawn(sec, incoming, bottom = false) {
  const sp = 0.08 + Math.random() * 0.05;
  const c = Math.random() < 0.5 ? 0 : 1;
  if (incoming) {
    const x = FIELD.x0 + R + Math.random() * (FIELD.x1 - FIELD.x0 - 2 * R);
    const ty = FIELD.y0 + R + Math.random() * (FIELD.y1 - FIELD.y0 - 2 * R); // 止まる高さ
    ui.bombs.push({ c, x, y: -R, ty, vx: 0, vy: 0.6, born: sec, fuse: incFuse(ui.consumed - 1), turn: sec + 1 + Math.random(), inc: true, fall: true });
    return;
  }
  const a = (bottom ? -Math.PI / 2 : Math.PI / 2) + (Math.random() - 0.5) * 1.6;
  ui.bombs.push({ c, x: DOOR.x, y: bottom ? FIELD.y1 - R : FIELD.y0 + R, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: sec, fuse: FUSE, turn: sec + 1 + Math.random(), inc: false });
}
const urgent = (b, sec) => leftOf(b, sec) < BLINK;
// 爆弾どうしを押し離す（直径の75%より深く重ならないように）。つまんでいる爆弾は動かさない
function separate() {
  const list = ui.bombs.filter((b) => b !== ui.held);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]; const b = list[j];
      let dx = b.x - a.x; let dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= MIN_GAP) continue;
      if (d < 1e-6) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d = Math.hypot(dx, dy); }
      const push = (MIN_GAP - d) / 2;
      a.x -= (dx / d) * push; a.y -= (dy / d) * push;
      b.x += (dx / d) * push; b.y += (dy / d) * push;
    }
  }
}

function boom(x, y, sec) {
  ui.fx.push({ x, y, at: performance.now() });
  const { s, o } = ui.cur;
  if (ui.me === null || s.out[ui.me] !== null || ui.lost >= livesOf(s)) return;
  ui.lost += 1;
  // 脱落になる爆発は、まだ局面に入っていない送りがあれば先に送らない（脱落すると送りの手は弾かれるので、直前にいっぱいにした分が消えた。2026-11-19 の Codex の点検）。
  // 送りが入ってから resend が爆発を送る
  if (ui.lost >= livesOf(s) && s.sent[ui.me] < ui.sends) return;
  o.onMove({ t: 'boom', n: ui.lost });
  void sec;
}

// 局面に入っていない自分の爆発・送りを、局面の数＋1回目として送り直す（手が一覧とすれ違って消えたとき）
function resend() {
  const { s, o } = ui.cur;
  if (ui.me === null || s.phase !== 'play' || s.out[ui.me] !== null) return;
  const now = performance.now();
  if (now - ui.retryAt < RETRY_MS) return;
  const j = s.sent[ui.me];
  const sendWaits = j < ui.sends && !!ui.sendList[j];
  // 次の爆発で脱落するなら、届いていない送りを先に（上の boom と同じわけ）
  if (s.boom[ui.me] < Math.min(ui.lost, livesOf(s)) && !(sendWaits && s.boom[ui.me] + 1 >= livesOf(s))) { ui.retryAt = now; o.onMove({ t: 'boom', n: s.boom[ui.me] + 1 }); return; }
  if (sendWaits) { ui.retryAt = now; o.onMove({ t: 'send', n: j + 1, ...ui.sendList[j] }); }
}

// 裏にいる間、画面ごと止まっていたか（iPhone など）。1秒おきの予約が動いていたら（PC の別のタブ）、局面はもう届いていて、部屋を作った人なら CPU も動いている
let beatAt = -Infinity; // 裏にいる間に予約が最後に動いた時刻
let slept = false;
let beatId = 0;
function beat() {
  const t = performance.now();
  if (t - beatAt > STOP_SEC * 1000) slept = true;
  beatAt = t;
  if (document.visibilityState === 'hidden') beatId = setTimeout(beat, 1000);
}
if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  slept = false;
  beatAt = performance.now();
  clearTimeout(beatId);
  beatId = setTimeout(beat, 1000);
});
let hostSeed = null; // この端末が部屋を作った人のものなら、いまの対局の種（進行役の referee は、その端末だけで呼ばれる）

// 別のアプリへ行くなどで描き替えが stop 秒止まっていた: 止まっていた間の爆弾は出さず、盤の爆弾の時間も止めておく
// （前は戻った瞬間に全部出て爆発し、その場で脱落した。2026-12-23 の点検）
export function skipStop(u, s, sec, stop, now) {
  if (stop > STOP_SEC) {
    const froze = slept || now - beatAt > STOP_SEC * 1000;
    for (const b of u.bombs) { b.born += stop; b.turn += stop; }
    if (stop >= (froze && hostSeed === s.seed ? HOST_SEC : AWAY_SEC)) { // その間に届いた爆弾は CPU が片付けている。画面ごと止まっていて局面がまだ届いていなければ、届いたときに（catchUp）
      if (s.inc[u.me] > u.consumed) u.consumed = s.inc[u.me];
      else if (froze) { u.catchUntil = now + CATCH_MS; u.catchFrom = othersOf(s, u.me); }
    }
  }
  if (sec - u.nextSpawn > STOP_SEC) u.nextSpawn = sec;
}

const othersOf = (s, p) => s.step - s.boom[p] - s.sent[p]; // 席 p のほかの手の数（自分の爆発・送りは、つなぎ直す前でも局面に入る）
// CPU が代わりに打っていた分（局面の数が端末の中の数より多い）を合わせる。合わせないと、戻ったあとの爆発と送りがその数だけ局面に入らない（2026-12-23 の点検）
export function catchUp(u, s, now) {
  const p = u.me;
  if (p === null) return;
  const proxied = s.boom[p] > u.lost || s.sent[p] > u.sends;
  u.lost = Math.max(u.lost, s.boom[p]);
  u.sends = Math.max(u.sends, s.sent[p]);
  // 止まっていた間の局面は、まとめて1回で届く。届いたら待つのをやめる（そのあとに送られた爆弾は降らせる）
  const came = now < u.catchUntil ? othersOf(s, p) - u.catchFrom : 0;
  if (proxied || came > (now < u.catchUntil - CATCH_MS + LIVE_MS ? 0 : 1)) u.consumed = s.inc[p];
  if (proxied || came > 0) u.catchUntil = 0;
}

function step() {
  const { s, o } = ui.cur;
  const now = performance.now();
  const stop = (now - ui.last) / 1000;
  const dt = Math.min(0.05, stop);
  ui.last = now;
  if (s.phase !== 'play' || ui.me === null || s.out[ui.me] !== null || !o.canMove) return;
  resend();
  const sec = since(goKey(s)) / 1000;
  skipStop(ui, s, sec, stop, now);
  // ふつうに出てくる分
  while (ui.nextSpawn <= sec) {
    const L = levelOf(s, ui.nextSpawn);
    const open = ui.nextSpawn >= BOTTOM_AT; // 下の入り口が開いたら、半分は下から
    if (open && !ui.bottomOpen) { ui.bottomOpen = true; ui.flash = { text: '下の入り口が開いた！', at: performance.now() }; }
    for (let i = spawnCount(L, Math.random()); i > 0; i--) spawn(ui.nextSpawn, false, open && Math.random() < 0.5);
    ui.nextSpawn += spawnGap(L);
  }
  // 相手から届いた分（0.15秒おきに1個）
  if (ui.consumed < s.inc[ui.me] && sec >= ui.nextInc) {
    ui.consumed += 1;
    ui.nextInc = sec + 0.15;
    spawn(sec, true);
  }
  for (const b of ui.bombs) {
    if (b === ui.held) continue;
    if (b.fall) { // 上から降っている間は、決めた高さ ty までまっすぐ落ちる
      b.y += b.vy * dt;
      if (b.y >= (b.ty ?? FIELD.y0 + R + 0.06)) {
        b.y = Math.min(b.y, FIELD.y1 - R);
        b.fall = false;
        const a = Math.random() * Math.PI * 2;
        const sp = 0.08 + Math.random() * 0.05;
        b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
      }
      continue;
    }
    if (sec > b.turn) { // ときどき向きを変える
      const a = Math.random() * Math.PI * 2;
      const sp = Math.hypot(b.vx, b.vy);
      b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
      b.turn = sec + 1 + Math.random();
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < FIELD.x0 + R) { b.x = FIELD.x0 + R; b.vx = Math.abs(b.vx); }
    if (b.x > FIELD.x1 - R) { b.x = FIELD.x1 - R; b.vx = -Math.abs(b.vx); }
    if (b.y < FIELD.y0 + R) { b.y = FIELD.y0 + R; b.vy = Math.abs(b.vy); }
    if (b.y > FIELD.y1 - R) { b.y = FIELD.y1 - R; b.vy = -Math.abs(b.vy); }
  }
  separate();
  // 時間切れで爆発（退避スペースの爆弾は止まっているので数えない）
  ui.bombs = ui.bombs.filter((b) => {
    if (leftOf(b, sec) > 0) return true;
    if (b === ui.held) ui.held = null;
    boom(b.x, b.y, sec);
    return false;
  });
}

function drop(b) {
  const { s, o } = ui.cur;
  const sec = since(goKey(s)) / 1000;
  if (inShelter(b.x, b.y) && ui.shelter.filter(Boolean).length < SHELTER.cap) { // 退避スペースに置く（空いている所へ。時間は止まる）
    const j = ui.shelter.findIndex((q) => !q);
    ui.bombs = ui.bombs.filter((q) => q !== b);
    b.stashAt = sec;
    b.fall = false;
    b.x = slotX(j);
    b.y = slotY;
    ui.shelter[j] = b;
    return;
  }
  const i = boxAt(b.x, b.y);
  if (i < 0) { // 枠の外: 歩く場所へ戻す
    b.x = clamp(b.x, FIELD.x0 + R, FIELD.x1 - R);
    b.y = clamp(b.y, FIELD.y0 + R, FIELD.y1 - R);
    b.fall = false;
    return;
  }
  ui.bombs = ui.bombs.filter((q) => q !== b);
  const box = BOXES[i];
  if (box.c !== b.c) { boom(b.x, b.y, sec); return; } // 違う色の枠
  ui.counts[i] += 1;
  if (ui.counts[i] >= box.cap) {
    ui.counts[i] = 0;
    ui.sends += 1;
    const to = aimNow(s);
    const k = sendCount(s, box.cap);
    ui.flash = { text: to === null ? `${k}個 発射！` : `${o.names[to]}へ ${k}個 発射！`, at: performance.now() };
    ui.sendList[ui.sends - 1] = { k: box.cap, ...(to === null ? {} : { to }) };
    o.onMove({ t: 'send', n: ui.sends, k: box.cap, ...(to === null ? {} : { to }) });
  }
}

// いまねらっている席（送る相手が「選べる」で、自分以外の生き残りを選んでいるときだけ。ほかは null ＝ くじ）
function aimNow(s) {
  if (!ui || !canAim(s) || ui.aim === null || ui.aim === ui.me || s.out[ui.aim] !== null) return null;
  return ui.aim;
}

// 送る相手が「選べる」とき、上の名前の札を押すとその人をねらう（🎯。もう一度押すとくじに戻る）。札は描き直しのたびに作り直すので、そのたびに付け直す
function aimChips(chips, s, me) {
  if (!canAim(s) || me === null || s.phase === 'end' || s.out[me] !== null) return;
  [...chips.children].forEach((chip, p) => {
    if (p === me || s.out[p] !== null) return;
    const on = aimNow(s) === p;
    chip.classList.add('aimable');
    chip.classList.toggle('aim', on);
    chip.setAttribute('role', 'button');
    chip.setAttribute('aria-pressed', String(on));
    chip.tabIndex = 0;
    chip.title = on ? 'この人をねらっています（押すとくじに戻る）' : '押すと、この人へ爆弾を送る';
    const was = ui;
    const pick = () => {
      if (ui !== was) return; // 次の対局に替わった
      ui.aim = ui.aim === p ? null : p;
      aimChips(ui.chips, ui.cur.s, ui.me);
    };
    tapUp(chip, pick); // 押している間にほかの人が爆発・発射すると作り直される
    chip.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBomb(ctx, k, b, sec, scale = 1) {
  const left = leftOf(b, sec);
  const blink = left < BLINK && Math.floor(left * 6) % 2 === 0;
  if (blink) scale *= PULSE; // 最後の3秒は、点滅に合わせて大きくなる
  ctx.beginPath();
  ctx.arc(b.x * k, b.y * k, R * k * scale, 0, Math.PI * 2);
  ctx.fillStyle = blink ? '#fff' : COLOR[b.c];
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = b.inc ? '#ffd400' : '#222';
  ctx.stroke();
  // 導火線と残り秒
  ctx.strokeStyle = '#555';
  ctx.beginPath();
  ctx.moveTo(b.x * k, (b.y - R * scale) * k);
  ctx.lineTo((b.x + R * 0.5) * k, (b.y - R * 1.5 * scale) * k);
  ctx.stroke();
  ctx.fillStyle = blink ? COLOR[b.c] : '#fff';
  ctx.font = `bold ${R * k * 0.95 * scale}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.max(0, Math.ceil(left))), b.x * k, b.y * k + 1);
  ctx.textBaseline = 'alphabetic';
}

function draw() {
  const { s } = ui.cur;
  const ctx = ui.ctx;
  const k = ui.scale;
  const sec = s.phase === 'play' ? since(goKey(s)) / 1000 : 0;
  ctx.fillStyle = '#2b2f3a';
  ctx.fillRect(0, 0, k, k * H);
  // 歩く場所と入り口
  ctx.fillStyle = '#3c4252';
  roundRect(ctx, FIELD.x0 * k, FIELD.y0 * k, (FIELD.x1 - FIELD.x0) * k, (FIELD.y1 - FIELD.y0) * k, 10); // 角は枠と同じ丸み（2026-11-20 の見た目の点検。ここだけ直角だった）
  ctx.fill();
  ctx.fillStyle = '#111';
  roundRect(ctx, (DOOR.x - 0.07) * k, (FIELD.y0 - 0.05) * k, 0.14 * k, 0.06 * k, 6);
  ctx.fill();
  if (s.phase === 'play' && sec >= BOTTOM_AT) { // 下の入り口
    roundRect(ctx, (DOOR.x - 0.07) * k, (FIELD.y1 - 0.01) * k, 0.14 * k, 0.05 * k, 6);
    ctx.fill();
  }
  // 枠
  BOXES.forEach((b, i) => {
    roundRect(ctx, b.x0 * k, b.y0 * k, (b.x1 - b.x0) * k, (b.y1 - b.y0) * k, 10);
    ctx.fillStyle = b.c === 0 ? 'rgba(231,76,60,.18)' : 'rgba(59,125,221,.18)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = COLOR[b.c];
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = `bold ${k * 0.07}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    const cx = ((b.x0 + b.x1) / 2) * k;
    ctx.fillText(String(b.cap), cx, (b.y0 + 0.09) * k);
    ctx.font = `${k * 0.04}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.fillText(`${ui.counts[i]}/${b.cap}`, cx, (b.y0 + 0.15) * k);
    // 入った数を小さな玉で
    for (let j = 0; j < ui.counts[i]; j++) {
      ctx.beginPath();
      ctx.arc(cx + ((j % 2) - 0.5) * 0.07 * k, (b.y0 + 0.2 + Math.floor(j / 2) * 0.06) * k, 0.022 * k, 0, Math.PI * 2);
      ctx.fillStyle = COLOR[b.c];
      ctx.fill();
    }
  });
  // 退避スペース（盤の下。5つの置き場）
  roundRect(ctx, SHELTER.x0 * k, SHELTER.y0 * k, (SHELTER.x1 - SHELTER.x0) * k, (SHELTER.y1 - SHELTER.y0) * k, 10);
  ctx.fillStyle = 'rgba(255,212,0,.08)';
  ctx.fill();
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffd400';
  ctx.stroke();
  ctx.setLineDash([]);
  for (let j = 0; j < SHELTER.cap; j++) {
    ctx.beginPath();
    ctx.arc(slotX(j) * k, slotY * k, R * 1.15 * k, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.25)';
    ctx.stroke();
  }
  ctx.fillStyle = '#ffd400';
  ctx.textAlign = 'left';
  ctx.font = `bold ${k * 0.032}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  ctx.fillText(`⏸ 退避 ${ui.shelter.filter(Boolean).length}/${SHELTER.cap}`, (SHELTER.x0 + 0.015) * k, (SHELTER.y0 - 0.012) * k);
  ctx.textAlign = 'center';
  if (s.phase === 'play') { // 終わったら爆弾は消す（前は残りの秒数がおかしな数で残っていた）
    for (const b of ui.shelter) if (b && b !== ui.held) drawBomb(ctx, k, b, sec);
    for (const b of ui.bombs) if (b !== ui.held) drawBomb(ctx, k, b, sec);
    if (ui.held) drawBomb(ctx, k, ui.held, sec, 1.25);
  }
  // 爆発
  const now = performance.now();
  ui.fx = ui.fx.filter((f) => now - f.at < 500);
  for (const f of ui.fx) {
    ctx.beginPath();
    ctx.arc(f.x * k, f.y * k, (0.04 + (now - f.at) / 4000) * k, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,170,40,${1 - (now - f.at) / 500})`;
    ctx.fill();
  }
  // 上の文字: ライフと知らせ
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.max(13, k * 0.05)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  if (ui.me !== null) {
    const life = Math.max(0, livesOf(s) - s.boom[ui.me]);
    ctx.fillText(s.out[ui.me] !== null ? (s.phase === 'end' ? '脱落…' : '脱落… ほかの人を待っています') : `ライフ ${'❤'.repeat(life)}${'♡'.repeat(livesOf(s) - life)}`, k / 2, k * 0.06);
  } else ctx.fillText('観戦中', k / 2, k * 0.06);
  if (ui.flash && now - ui.flash.at < 1600) {
    ctx.font = `bold ${k * 0.055}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.fillStyle = '#ffd400';
    ctx.fillText(ui.flash.text, k / 2, k * 0.12);
  }
  if (s.phase === 'ready') {
    const left = Math.ceil((READY_MS - since(`bombs:${s.seed}:ready`)) / 1000);
    ctx.font = `bold ${k * 0.18}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.fillText(left > 0 ? String(left) : 'スタート！', k / 2, k * H * 0.55);
  } else if (s.phase === 'end') {
    ctx.font = `bold ${k * 0.1}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.fillText('おしまい！', k / 2, k * H * 0.55);
  }
}

function loop(token) {
  if (ui !== token || !ui.canvas.isConnected) return;
  if (ui.wrap.clientWidth !== ui.boxW) resize(); // 画面の幅が変わった（向きを変えたときなど、知らせを取りこぼしても合わせ直す）
  step();
  draw();
  requestAnimationFrame(() => loop(token));
}

function resize() {
  if (!ui?.canvas.isConnected) return;
  // 送り直すのは、遊んでいる間と幅が変わったときだけ（脱落のあとや結果を見て自分で送ると、スマホはアドレスの帯が縮んで resize が来る。そのたびに送ると引き戻される）
  const again = ui.live || ui.wrap.clientWidth !== ui.boxW;
  if (again && ui.moved) { ui.moved = false; ui.spacer.style.height = ''; window.scrollTo(0, 0); } // 送った分を戻してから測る
  ui.scale = fitCanvas(ui.canvas, ui.ctx, H, { below: 24 });
  ui.boxW = ui.wrap.clientWidth;
  if (again) setTimeout(showAll, 0);
}
// スマホの横画面などで盤の上か下が切れているときだけ、盤が全部見える所へ送る（遊んでいる間は自分で送れないため。2026-12-23 の点検）
function showAll() {
  if (!ui?.canvas.isConnected || ui.cur.s.phase === 'end') return;
  const r = ui.canvas.getBoundingClientRect();
  if (r.top >= 0 && r.bottom <= window.innerHeight) return;
  ui.moved = true;
  centerInView(ui.wrap, ui.spacer);
}
if (typeof window !== 'undefined') window.addEventListener('resize', resize);

/* ---------- CPU（ホストの端末だけ） ---------- */
// 盤の上の爆弾を「出た時刻の列」で持ち、1.0〜1.4秒に1個ずつ古い順に片付ける。2.5% は違う色の枠へ入れてしまう。
// 片付けが追いつかずに FUSE 秒たった爆弾は爆発する（だんだん忙しくなり、送られるとあふれる）。出方は人と同じ（c.start は速さの差）。
const sims = new Map();
const SIM_STALE = 3;
export function cpuAdvance(c, upto, incTotal, rnd) {
  while (c.t < upto) {
    const t = Math.min(upto, c.t + 0.1);
    while (c.nextSpawn <= t) {
      const L = c.nextSpawn + (c.start ?? 0);
      for (let i = spawnCount(L, rnd()); i > 0; i--) c.q.push(c.nextSpawn + FUSE);
      c.nextSpawn += spawnGap(L);
    }
    while (c.consumed < incTotal) { c.consumed += 1; c.q.push(t + incFuse(c.consumed - 1)); } // c.q は爆発する時刻の列
    c.q.sort((a, b) => a - b);
    while (c.q.length && t >= c.q[0]) { c.q.shift(); c.events.push('boom'); }
    if (t >= c.handleAt && c.q.length) {
      c.q.shift();
      c.handleAt = t + 1.0 + rnd() * 0.4;
      if (rnd() < 0.025) c.events.push('boom');
      else {
        const col = rnd() < 0.5 ? 0 : 1;
        const i = c.box[col][0] > 0 || rnd() < 0.5 ? 0 : 1; // 入れ始めた枠を先にうめる
        const cap = i === 0 ? 5 : 10;
        c.box[col][i] += 1;
        if (c.box[col][i] >= cap) { c.box[col][i] = 0; c.events.push(cap); }
      }
    } else if (!c.q.length) c.handleAt = Math.max(c.handleAt, t);
    c.t = t;
  }
}

export default {
  id: 'bombs',
  name: '2色爆弾サバイバル',
  icon: '💣',
  desc: '赤と青の爆弾を同じ色の枠へ。いっぱいにすると相手へ送れる。3回爆発させたら脱落',
  ready: true,
  multi: true,
  realtime: true,
  lookCpu: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'lives', label: 'ライフ', desc: '何回爆発させたら脱落か', def: '3', choices: [['1', '1回'], ['3', '3回'], ['5', '5回']] },
    { key: 'speed', label: '速さ', desc: '始まったときの忙しさ。どれも時間がたつほど爆弾が多く出てくる（いちばん忙しい所は同じ）', def: 'normal', choices: [['slow', 'ゆっくり'], ['normal', 'ふつう'], ['fast', 'はやい']] },
    { key: 'send', label: '送る数', desc: '枠をいっぱいにしたとき相手に届く爆弾の数（5の枠／10の枠）', def: 'normal', choices: [['one', '1個／2個'], ['half', '半分（3個／5個）'], ['normal', 'ふつう（5個／10個）']] },
    { key: 'aim', label: '送る相手', desc: '3人以上のとき、いっぱいにした爆弾をだれへ送るか。選べる では上の名前を押した人をねらう（押さなければくじ）', def: 'random', choices: [['random', 'くじ'], ['pick', '選べる']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { lives: '3', speed: 'normal', ...rules };
    const lives = [1, 3, 5].includes(Number(r.lives)) ? Number(r.lives) : LIVES;
    return { n, seed, rules: r, lives, phase: 'ready', boom: Array(n).fill(0), sent: Array(n).fill(0), inc: Array(n).fill(0), out: Array(n).fill(null), outN: 0, log: [], step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'play' && s.out[p] === null; },
  sound(a, b, m, me) {
    if (m.p === -1) return 'question';
    if (m.t === 'boom') return m.p === me ? 'boom' : null;
    if (m.t === 'send') return m.p === me || b.log.at(-1)?.to === me ? 'punch' : null;
    return null;
  },
  result(s) {
    if (s.phase !== 'end') return null;
    // 順位: 生き残り → あとで脱落した人ほど上
    const ranking = Array.from({ length: s.n }, (_, p) => p).sort((p, q) => (s.out[q] ?? 99) - (s.out[p] ?? 99));
    const winners = aliveOf(s);
    return { winners: winners.length ? winners : [ranking[0]], ranking };
  },
  resultText(res, me, pn) {
    const w = res.winners[0];
    return w === me ? 'あなたの勝ち！🎉' : `${pn(w)}の勝ち！`;
  },
  phaseText(s, me, pn) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    const last = s.log.at(-1);
    if (last && last.to === me) return `${pn(last.from)}から ${last.k}個 飛んできた！`;
    if (last) return `${pn(last.from)} → ${pn(last.to)} に ${last.k}個`;
    return '同じ色の枠へ入れよう！';
  },

  referee(s) {
    hostSeed = s.seed;
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'go' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t !== 'go' || s0.phase !== 'ready') return null;
      const s = clone(s0);
      s.step += 1;
      s.phase = 'play';
      return s;
    }
    if (s0.phase !== 'play' || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || s0.out[m.p] !== null) return null;
    if (m.t === 'boom') {
      if (m.n !== s0.boom[m.p] + 1) return null;
      const s = clone(s0);
      s.step += 1;
      s.boom[m.p] = m.n;
      if (m.n >= livesOf(s0)) {
        s.out[m.p] = s.outN;
        s.outN += 1;
        if (aliveOf(s).length <= 1) s.phase = 'end';
      }
      return s;
    }
    if (m.t === 'send') {
      if (m.n !== s0.sent[m.p] + 1 || (m.k !== 5 && m.k !== 10)) return null;
      const to = sendTarget(s0, m);
      const s = clone(s0);
      s.step += 1;
      s.sent[m.p] = m.n;
      if (to >= 0) {
        const k = sendCount(s0, m.k);
        s.inc[to] += k;
        s.log = [...s.log.slice(-4), { from: m.p, to, k }];
      }
      return s;
    }
    return null;
  },

  cpuDelay(s) { return s.phase === 'play' ? 150 : 500; },
  cpu(s, p) {
    if (s.phase !== 'play' || s.out[p] !== null) return null;
    const key = `${s.seed}:${p}`;
    const now = since(goKey(s)) / 1000;
    let c = sims.get(key);
    // CPU → 人 → CPU と替わった席（途中から空いた席に入った人がまた出た など）は、前の CPU の盤を使い回さず今から作り直す。使い回すと、人が遊んでいた間の分を
    // まとめて進めて、その間の爆発と送りが一気に出る（2026-11-19 の Codex の点検）。cpu() は 0.15秒おきに呼ばれるので、SIM_STALE 秒あいたら替わっていたと見る
    //（Claude の判断: ホストのタブが裏に回って呼ばれる間が延びても、ふつうは1秒おきなので作り直さない）
    if (c && now - c.t > SIM_STALE) { sims.delete(key); c = null; }
    if (!c) {
      c = { t: now, nextSpawn: now, start: levelOf(s, 0), q: [], consumed: s.inc[p], handleAt: now + 1, box: [[0, 0], [0, 0]], events: [] };
      sims.set(key, c);
      if (sims.size > 40) sims.delete(sims.keys().next().value);
    }
    cpuAdvance(c, now, s.inc[p], Math.random);
    const e = c.events.shift();
    if (e === undefined) return null;
    if (e === 'boom') return { t: 'boom', n: s.boom[p] + 1 };
    return { t: 'send', n: s.sent[p] + 1, k: e };
  },

  render(root, s, o) {
    leftFlash(root, 'bombs:' + s.seed, aliveOf(s).length, true); // だれかが脱落したら「のこり◯人」（2026-11-24。party.js の leftFlash）
    // 観戦の人が「見る画面」で選んだ人の席は、自分の席として扱わない（扱うと、その席に入った瞬間にたまった爆弾で脱落した。2026-12-23 の点検）
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const chips = scoreChips(o, s.boom.map(() => 0), {
      extra: (p) => (s.out[p] !== null ? '脱落' : `${'❤'.repeat(Math.max(0, livesOf(s) - s.boom[p]))}`),
    });
    chips.querySelectorAll('.pt-score').forEach((e) => e.remove());
    const key = `${s.seed}:${me}`;
    if (ui?.key === key && root.contains(ui.canvas)) {
      const last = s.log.at(-1);
      const sends = s.sent.reduce((x, y) => x + y, 0); // 描き直しのたびに局面は作り直されるので、送りの合計で新しい知らせか見分ける
      if (last && sends !== ui.cur.s.sent.reduce((x, y) => x + y, 0) && last.to === me) ui.flash = { text: `${o.names[last.from]}から ${last.k}個！`, at: performance.now() };
      chips.scrollLeft = ui.chips.scrollLeft;
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.cur = { s, o };
      catchUp(ui, s, performance.now());
      aimChips(chips, s, me);
      const live = s.phase === 'play' && me !== null && s.out[me] === null;
      if (ui.wrap.classList.toggle('ac-live', live) && !ui.live) setTimeout(showAll, 0);
      ui.live = live;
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
    note.textContent = '爆弾を指（マウス）でつまんで、同じ色の枠へ運びます。下の退避スペースには、どちらの色でも5個まで置けて、置いている間は時間が止まります。黄色いふちの爆弾は、ほかの人から送られてきたものです。'
      + (canAim(s) && s.n > 2 && me !== null ? '上の名前を押すと、その人へ送ります（もう一度押すとくじ）。' : '');
    wrap.append(canvas);
    const spacer = document.createElement('div'); // ページの下が足りずに真ん中まで送れないときの余白
    root.append(chips, wrap, note, spacer);
    if (s.phase !== 'end') window.scrollTo(0, 0);
    since(`bombs:${s.seed}:ready`);
    if (s.phase !== 'ready') since(goKey(s));
    const sec = s.phase === 'play' ? since(goKey(s)) / 1000 : 0;
    ui = {
      key, canvas, ctx: canvas.getContext('2d'), chips, wrap, me, cur: { s, o }, scale: 300,
      bombs: [], shelter: Array(SHELTER.cap).fill(null), held: null, fx: [], counts: [0, 0, 0, 0], flash: null, last: performance.now(), retryAt: 0, sendList: [],
      // 開き直したときは、それまでの爆発・送り・届いた分を引き継ぐ（同じ番号の手を送らないように）
      lost: me === null ? 0 : s.boom[me], sends: me === null ? 0 : s.sent[me], consumed: me === null ? 0 : s.inc[me],
      nextSpawn: sec, nextInc: 0, catchUntil: 0, catchFrom: 0, aim: null, spacer, moved: false, live: false,
    };
    aimChips(chips, s, me);
    ui.live = wrap.classList.toggle('ac-live', s.phase === 'play' && me !== null && s.out[me] === null);
    resize();
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => {
      const { s: cur } = ui.cur;
      // 爆弾をつまんでいる間の2本目の指は受けない（受けると、1本目の爆弾が置かれないまま宙に残った。2026-11-19 の Codex の点検）
      if (drag) { e.preventDefault(); return; }
      if (ui.me === null || cur.phase !== 'play' || cur.out[ui.me] !== null) return;
      const p = toBoard(canvas, e);
      // つまむ爆弾: 範囲の中でいちばん近いもの。爆発まで3秒を切った爆弾は範囲が広く、少し選ばれやすい
      const sec = since(goKey(cur)) / 1000;
      let best = null; let bd = Infinity;
      for (const b of [...ui.bombs, ...ui.shelter.filter(Boolean)]) {
        const d = Math.hypot(b.x - p.x, b.y - p.y);
        const u = urgent(b, sec);
        if (d > (u ? GRAB_URGENT : GRAB)) continue;
        const score = d - (u ? GRAB_URGENT - GRAB : 0);
        if (score < bd) { bd = score; best = b; }
      }
      e.preventDefault();
      if (!best) return;
      const j = ui.shelter.indexOf(best);
      if (j >= 0) { // 退避スペースから取り出す: 止まっていた時間のぶん、続きから進む
        ui.shelter[j] = null;
        best.born += sec - best.stashAt;
        delete best.stashAt;
        ui.bombs.push(best);
      }
      ui.held = best;
      best.fall = false;
      drag = { id: e.pointerId, dx: best.x - p.x, dy: best.y - p.y };
      try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れていたとき */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag?.id !== e.pointerId || !ui.held) return;
      const p = toBoard(canvas, e);
      ui.held.x = clamp(p.x + drag.dx, 0, 1);
      ui.held.y = clamp(p.y + drag.dy, 0, H);
      e.preventDefault();
    });
    const up = (e) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      const b = ui.held;
      ui.held = null;
      if (b && ui.bombs.includes(b)) drop(b);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    loop(ui);
  },
};
