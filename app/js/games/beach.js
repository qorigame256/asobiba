// ビーチフラッグス。砂浜にうつぶせで並び、笛が鳴ったら起き上がって走り、旗に先に触れた人がその旗を取る。旗は人数より1本少ない。2〜10人・足りない分は CPU。
// 2026-12-15 本人の決定（Claude が出した案から本人が選んだ。docs/出した案の一覧.md の 2026-12-15 の回。rules は action-games.md の「ビーチフラッグス」）:
//   - 砂浜に旗が人数より1本少なく立つ。合図で全員が走り出し、旗に先に着いた人がその旗を取る。
//   - 走り方は指で引っぱって自由に走る（走る向きを自分で操る。体当たりも起きる）。
//   - 走り出しは合図への反応で決まる。走る速さは全員同じ。
//   - 旗が取れなかった人は詳細設定で選ぶ: 抜けて、旗を1本減らして最後の1人まで（最初）／抜けずに、決まった回数を全員で走り、取った旗の数で勝負。
// Claude の判断:
//   - 操作: 笛（ピッ）が鳴ったあとに画面を押すと起き上がり（0.35秒）、押したままの指（マウス）の方へ走る。離すと止まる。旗に触れたら飛びこんで取る。
//     笛の前に押したら「フライング」で1秒押せない（椅子取りゲームと同じく脱落にはしない。1秒たったら押し直す）。
//   - 「先に着いた」は届いた順でなく、自分の画面で笛が鳴ってから旗に触れるまでの ms で比べる（椅子取りゲームの取り合いと同じ。通信の遅れで不利にならない）。
//     同じ ms なら席の番号の小さい人。速い手が後から届いたら、先に取っていた人ははじき出され、起き上がって（0.4秒）ほかの旗へ走り直せる。
//     1人が同じ回に同じ旗へ飛びこめるのは1回まで（tried。同じ手が2回届いても2回目は弾く）。持っている旗があるあいだは、ほかの旗へは飛びこめない。
//   - 体当たり: ほかの人と重なったら、自分の画面で自分を押し出し、0.3秒だけ走る速さが4割に落ちる（強さは BUMP_*）。ぶつかった相手の動きは相手の画面が決める
//     （どちらの画面でも自分が押し出されるので、ぶつかった2人が両方よろける）。CPU は押されない（ホストの画面で決めた道を走る）。
//   - 旗の並べ方: 回ごとに種から決める。横は砂浜の幅に均等に並べて少しずらし、縦は奥の帯（0.16〜0.34）にばらす。並ぶ順（スタートの位置）も回ごとにまぜる。
//     旗はスタートの位置の間に来やすいので、まっすぐ前の旗が取り合いになる。
//   - 時間: 1回目は1.5秒・2回目からは前の回の結果を3秒見せたあと、うつぶせで 2〜4.5秒待って笛（待つ長さは種と回で決まり、全員同じ）。
//     笛から10秒で締め切り（遅れて届く手を1.5秒待つ）。旗が全部取られたら1.2秒待って締める（速い手があとから届いて入れ替わる分を待つ）。
//   - 抜ける形では、取れなかった人が抜ける。だれも取れなかった回はやり直し。最後の1人の勝ち。40回で決まらなければ残っている人の同点。
//   - 回数の形の回数は 3・5（最初）・7（詳細設定「回数」。おまかせで抽選しない KEEP_KEYS の rounds）。取った旗が多い人の勝ち（並んだら同点）。
//   - CPU は弱め: 笛から 0.33〜0.83秒で起き（5%でフライングして1秒遅れる）、着く時刻に少しくじを混ぜて旗を選ぶ（4回に1回は適当に選ぶ）。
//     走っている旗をほかの人に取られたら、自分の方が速く着くとき以外は向きを変える。はじき出されたら 0.4〜0.7秒で起きて走り直す。
//   - 音は今ある効果音だけ（笛は call、飛びこみは place、取られたは wrong、体当たりは punch を小さく）。
// 演出（2026-12-17 の UI・UX の33回目。本人の答え「おすすめ8つを作る」のうち2つ。action-games.md の「ビーチフラッグスの演出」）。Claude の判断:
//   - 回の結果（次の回の始まりまでと、終わったあと）は、その回の砂浜をそのまま見せる: 旗は取った人の色、旗の下に「名前 ◯.◯◯秒」の札（隣と重ならないよう x の順に上下へ互い違い）、
//     取った人は旗に飛びこんだ姿、取れなかった人は回が終わったときにいた所に立ち、下に「✕ 名前 取れず」（抜ける形で抜けた人は「脱落」）。上の海の帯に1行の見出し。
//     旗の位置はその回の種と走った人から layout で作り直す（全員同じ）。取れなかった人の位置は自分の画面で回が変わる直前に覚えたもの（ui.snap）。読み込み直して覚えが無ければ並ぶ線。
//   - 人の丸の中に名前の1文字目（CPU の 🤖 は外す）を白で入れ、丸の下の名前は自分（あなた）だけ（旗に集まると名前の字が重なって読めなかったため）。
// 通信（雪合戦と同じ考え方）:
//   - 自分の位置と姿勢（うつぶせ・走る・飛びこんだ）は見た目だけの中身として 0.2秒ごとに送りっぱなしにする（o.stream / onStream）。CPU の分はホストがまとめて送る。
//   - 旗に飛びこんだかは、飛びこんだ人の画面で決めて手 { t: 'grab', r, f, ms } にする。局面に入るまで0.6秒ごとに送り直す（同じ手の2回目は tried で弾かれる）。
//   - CPU（と部屋を出た人の席）の道は、ホストの画面で「どこから・いつから・どの旗へ」の形で持ち（cpuPlans）、位置はそこから計算する（画面の無い自動確認でも同じ道を走る）。
// 手: { p, t: 'grab', r: 何回目か, f: 旗の番号, ms } / { p: -1, t: 'close', r }（ホストの締め切り）

import { mulberry32, shuffle } from './util.js';
import { since, leftFlash, cutName } from './party.js';
import { fitCanvas, toBoard, clamp, centerInView, SEAT_COLORS } from './action.js';
import { play } from '../sound.js';

export const H = 1.3; // 砂浜の縦（横を1として）
export const START_Y = 1.17; // うつぶせで並ぶ線
export const PR = 0.03; // 人の半径
export const FLAG_D = 0.045; // 旗に触れたと見る近さ（人の中心と旗の根元）
export const RUN = 0.42; // 走る速さ（横幅 / 秒）。全員同じ
export const RISE_MS = 350; // 押してから起き上がって走り出すまで
export const TAKEN_RISE = 400; // 取られた・はじき出されたあと起き上がるまで
export const MIN_MS = 100; // 笛からこれより速い押し（と飛びこみ）はフライング
export const LOCK_MS = 1000; // フライングで押せない時間
export const LIMIT = 10000; // 笛からの締め切り
const GRACE = 1500;
export const FULL_WAIT = 1200;
const BUMP_MS = 300; // 体当たりでよろける時間
const BUMP_SLOW = 0.4; // よろける間の速さ
const SEND_MS = 200; // 位置を送る間隔（1秒に5通。CLAUDE.md の「中継サーバーは…10通まで」）
const RESEND_MS = 600;
const MAX_R = 40;

export const introOf = (r) => (r === 1 ? 1500 : 3000);
const keyOf = (s) => `beach:${s.seed}:${s.r}`;
export const roundsOf = (s) => ([3, 5, 7].includes(Number(s.rounds)) ? Number(s.rounds) : 5);
// その回に走る人（抜ける形では残っている人、回数の形では全員）
export const runnersOf = (s) => [...Array(s.n).keys()].filter((p) => s.alive[p]);
export const flagCount = (s) => Math.max(1, runnersOf(s).length - 1);
export const ownerOf = (s, f) => s.own[f]?.p ?? -1;
export const holding = (s, p) => s.own.findIndex((o) => o?.p === p);
const lastMs = (s, p) => (s.tried[p].length ? s.tried[p][s.tried[p].length - 1][1] : 0);
const triedFlag = (s, p, f) => s.tried[p].some((t) => t[0] === f);
const seatOf = (o) => (o.me >= 0 && !o.watching ? o.me : null);
const clone = (s) => ({ ...s, alive: s.alive.slice(), outAt: s.outAt.slice(), pts: s.pts.slice(), own: s.own.slice(), tried: s.tried.map((t) => t.slice()) });

// その回の笛の時刻（回が自分の画面に出てからの ms）
export function timing(s, r = s.r) {
  const rng = mulberry32((s.seed ^ Math.imul(r, 0x85ebca6b) ^ 0x2545f491) >>> 0);
  return { intro: introOf(r), wait: 2000 + Math.round(rng() * 2500) };
}

// その回の旗とスートの位置（種と回と走る人から決まる。全員同じ）
export function layout(s) {
  const rng = mulberry32((s.seed ^ Math.imul(s.r + 17, 0x9e3779b1)) >>> 0);
  const run = shuffle(runnersOf(s), rng);
  const m = run.length;
  const lanes = {};
  run.forEach((p, i) => { lanes[p] = { x: 0.08 + (0.84 * (i + 0.5)) / m, y: START_Y }; });
  const F = flagCount(s);
  const flags = [];
  for (let j = 0; j < F; j++) {
    const w = 0.8 / F;
    flags.push({ x: clamp(0.1 + w * (j + 0.5) + (rng() - 0.5) * w * 0.7, 0.06, 0.94), y: 0.16 + rng() * 0.18 });
  }
  return { lanes, flags };
}

// その回をしめくくる（s は clone 済み）
export function resolve(s) {
  const runners = runnersOf(s);
  const owners = s.own.map((o) => o?.p).filter((p) => Number.isInteger(p));
  const L = { r: s.r, own: s.own.slice(), runners, out: [], redo: false };
  if (s.mode === 'count') {
    for (const p of owners) s.pts[p] += 1;
  } else {
    const out = owners.length ? runners.filter((p) => !owners.includes(p)) : [];
    if (!out.length) L.redo = true;
    for (const p of out) { s.alive[p] = false; s.outAt[p] = s.r; }
    L.out = out;
  }
  s.last = L;
  const done = s.mode === 'count' ? s.r >= roundsOf(s) : runnersOf(s).length <= 1;
  if (done || s.r >= MAX_R) s.phase = 'end';
  else s.r += 1;
  s.own = Array(flagCount(s)).fill(null);
  s.tried = Array(s.n).fill(null).map(() => []);
  return s;
}

/* ---------- CPU の道（ホストの端末だけ。位置は道から計算する） ---------- */

export const cpuPlans = new Map(); // 鍵は `${seed}:${r}:${席}`

// 道の上の位置（tw = 笛からの ms）
export function planPos(pl, tw) {
  if (pl.f === null || tw <= pl.t0) return { x: pl.x0, y: pl.y0, st: pl.up ? 1 : tw < pl.t0 - pl.rise ? 0 : 1 };
  const dx = pl.x1 - pl.x0; const dy = pl.y1 - pl.y0;
  const d = Math.hypot(dx, dy) || 1;
  const go = Math.min(d, (RUN * (tw - pl.t0)) / 1000);
  return { x: pl.x0 + (dx / d) * go, y: pl.y0 + (dy / d) * go, st: go >= d ? 2 : 1 };
}
const arriveAt = (x, y, fl, t0) => t0 + Math.ceil((Math.hypot(fl.x - x, fl.y - y) / RUN) * 1000);

// (x, y) から t0 に走り出して、取りにいく旗を選ぶ。着く時刻にくじを混ぜ、4回に1回は適当に選ぶ
function pickFlag(s, p, flags, x, y, t0) {
  const ok = flags.map((fl, f) => ({ f, at: arriveAt(x, y, fl, t0) }))
    .filter(({ f, at }) => !triedFlag(s, p, f) && (!s.own[f] || s.own[f].ms > at));
  if (!ok.length) return null;
  if (Math.random() < 0.25) return ok[Math.floor(Math.random() * ok.length)];
  return ok.map((c) => ({ ...c, k: c.at + Math.random() * 350 })).sort((a, b) => a.k - b.k)[0];
}

function newPlan(s, p, from, t0, rise) {
  const { flags } = layout(s);
  const c = pickFlag(s, p, flags, from.x, from.y, t0);
  return { x0: from.x, y0: from.y, t0, rise, up: rise === 0, f: c ? c.f : null, x1: c ? flags[c.f].x : from.x, y1: c ? flags[c.f].y : from.y, at: c ? c.at : Infinity };
}

// CPU の道を今の局面に合わせて作る・直す。tw = 笛からの ms（笛の前は負）
export function cpuThink(s, p, tw, ghost = null) {
  const key = `${s.seed}:${s.r}:${p}`;
  let pl = cpuPlans.get(key);
  if (!pl) {
    const lane = layout(s).lanes[p];
    if (tw > 0 && ghost) pl = newPlan(s, p, ghost, tw + 200, 0); // 部屋を出た人の席を途中から代わる
    else {
      const react = 330 + Math.round(Math.random() * 500) + (Math.random() < 0.05 ? LOCK_MS : 0);
      pl = newPlan(s, p, lane, react + RISE_MS, RISE_MS);
    }
    cpuPlans.set(key, pl);
    if (cpuPlans.size > 200) cpuPlans.delete(cpuPlans.keys().next().value);
  }
  if (tw < 0) return pl;
  // 飛びこんだ旗を取られた（はじき出された・先に取られていた）: 起き上がって、まだ飛びこんでいない旗へ走り直す
  if (pl.f !== null && triedFlag(s, p, pl.f) && ownerOf(s, pl.f) !== p) {
    const t0 = Math.max(tw, pl.at) + TAKEN_RISE + Math.round(Math.random() * 300);
    const np = newPlan(s, p, { x: pl.x1, y: pl.y1 }, t0, TAKEN_RISE);
    cpuPlans.set(key, np);
    return np;
  }
  // まだ走っている旗を、自分より速く着いた人に取られた: その場から向きを変える
  if (pl.f !== null && !triedFlag(s, p, pl.f) && s.own[pl.f] && s.own[pl.f].ms <= pl.at && tw >= pl.t0) {
    const here = planPos(pl, tw);
    const np = newPlan(s, p, here, tw + 150, 0);
    cpuPlans.set(key, np);
    return np;
  }
  return pl;
}

/* ---------- 画面 ---------- */

let ui = null;

const planKey = (s, p) => `${s.seed}:${s.r}:${p}`;
// ホストの端末で CPU の道を持っている席か（合図が途切れた人の代わりも）（道は cpu() が作るので、ホストにしか無い）
const simulated = (s, o, p) => !!(o.cpu?.[p] || o.sub?.[p]) && cpuPlans.has(planKey(s, p));

function posOf(p) {
  if (p === ui.me && ui.self) return ui.self;
  const { s, o } = ui.cur;
  if (s.phase === 'run' && simulated(s, o, p)) return planPos(cpuPlans.get(planKey(s, p)), whistleOfState(s));
  return ui.ghosts.get(p) ?? null;
}

// 回が変わったら、自分の位置と姿勢を並ぶ線に戻す
function resetRound(s) {
  const { lanes, flags } = layout(s);
  ui.lanes = lanes;
  ui.flags = flags;
  ui.rk = keyOf(s);
  ui.whistleAt = null;
  ui.lockUntil = 0;
  ui.sent = null;
  ui.msg = '';
  ui.touching = new Set();
  ui.ghosts = new Map();
  for (const p of runnersOf(s)) if (p !== ui.me) ui.ghosts.set(p, { ...lanes[p], st: 0 });
  ui.self = ui.me !== null && s.alive[ui.me] ? { ...lanes[ui.me], st: 0, mode: 'down', riseUntil: 0, slowUntil: 0 } : null;
  // 読み込み直したとき: 取っている旗があればそこに飛びこんでいる
  if (ui.self) {
    const f = holding(s, ui.me);
    if (f >= 0) { Object.assign(ui.self, { x: flags[f].x, y: flags[f].y + PR * 0.6, st: 2, mode: 'dive' }); ui.sent = { f, ms: s.own[f].ms, at: performance.now() }; }
    else if (s.tried[ui.me].length) Object.assign(ui.self, { st: 1, mode: 'run' });
  }
}

function press(e) {
  const { s, o } = ui.cur;
  if (!ui.self || s.phase !== 'run' || !o.canMove || ui.me === null || !s.alive[ui.me]) return;
  const b = toBoard(ui.canvas, e);
  if (!ui.ptr?.down || ui.ptr.id === e.pointerId || e.isPrimary) ui.ptr = { x: b.x, y: b.y, down: true, id: e.pointerId }; // 押している間の2本目の指には替えない（isPrimary は、ほかに触れている指が無いとき）
  const now = performance.now();
  const tm = timing(s);
  if (since(keyOf(s)) < tm.intro) return; // 前の回の結果を見せている間
  if (ui.self.mode !== 'down' || now < ui.lockUntil) return;
  const react = ui.whistleAt === null ? -1 : now - ui.whistleAt;
  if (react < MIN_MS) {
    ui.lockUntil = now + LOCK_MS;
    play('wrong');
    return;
  }
  ui.self.mode = 'rise';
  ui.self.st = 1;
  ui.self.riseUntil = now + RISE_MS;
  ui.msg = '';
}

function step() {
  const { s, o } = ui.cur;
  const now = performance.now();
  const dt = Math.min(0.05, (now - ui.last) / 1000);
  ui.last = now;
  if (s.phase !== 'run') return;
  const tm = timing(s);
  const t = since(keyOf(s));
  if (ui.whistleAt === null && t >= tm.intro + tm.wait) {
    ui.whistleAt = now - (t - tm.intro - tm.wait);
    if (t - tm.intro - tm.wait < 500) play('call');
  }
  const tw = ui.whistleAt === null ? -1 : now - ui.whistleAt;
  // CPU（ホストの画面だけ）: 道を今の局面に合わせる
  for (const p of runnersOf(s)) if (!o.cpu?.[p] && !o.sub?.[p]) cpuPlans.delete(planKey(s, p)); // 本人が戻った席の道は捨てる（また抜けたとき、前の道で旗に着いたことにしない）
  const cpus = runnersOf(s).filter((p) => simulated(s, o, p));
  for (const p of cpus) cpuThink(s, p, ui.whistleAt === null ? t - tm.intro - tm.wait : tw, ui.ghosts.get(p));
  const me = ui.self;
  if (me && o.canMove) {
    if (me.mode === 'rise' && now >= me.riseUntil) me.mode = 'run';
    if (me.mode === 'run' && ui.ptr?.down) {
      const dx = ui.ptr.x - me.x; const dy = ui.ptr.y - me.y;
      const d = Math.hypot(dx, dy);
      const st = RUN * dt * (now < me.slowUntil ? BUMP_SLOW : 1);
      if (d > 0.004) { const g = Math.min(d, st); me.x += (dx / d) * g; me.y += (dy / d) * g; }
    }
    // 体当たり: 重なったら自分を押し出してよろける
    if (me.mode !== 'dive' && me.mode !== 'down') {
      const touching = new Set();
      for (const p of runnersOf(s)) {
        if (p === ui.me) continue;
        const q = posOf(p);
        if (!q) continue;
        const ex = me.x - q.x; const ey = me.y - q.y;
        const d = Math.hypot(ex, ey);
        if (d >= PR * 2) continue;
        touching.add(p);
        const nx = d > 1e-6 ? ex / d : 0; const ny = d > 1e-6 ? ey / d : 1;
        me.x += nx * (PR * 2 - d);
        me.y += ny * (PR * 2 - d);
        if (!ui.touching.has(p) && me.mode === 'run') { me.slowUntil = now + BUMP_MS; play('punch', 0.4); }
      }
      ui.touching = touching;
    }
    me.x = clamp(me.x, PR, 1 - PR);
    me.y = clamp(me.y, 0.1 + PR, H - PR);
    // 旗に触れたら飛びこむ（自分の画面で決める）
    if (me.mode === 'run' && holding(s, ui.me) < 0 && tw >= MIN_MS && tw <= LIMIT) {
      const ms = Math.round(tw);
      const f = ui.flags.findIndex((fl, i) => Math.hypot(fl.x - me.x, fl.y - me.y) < FLAG_D && !triedFlag(s, ui.me, i) && (!s.own[i] || s.own[i].ms > ms) && ms > lastMs(s, ui.me));
      if (f >= 0) {
        Object.assign(me, { x: ui.flags[f].x, y: ui.flags[f].y + PR * 0.6, st: 2, mode: 'dive' });
        ui.sent = { f, ms, at: now };
        play('place');
        o.onMove({ t: 'grab', r: s.r, f, ms });
      }
    }
    // 局面に入っていない飛びこみを送り直す
    if (ui.sent && !triedFlag(s, ui.me, ui.sent.f) && now - ui.sent.at > RESEND_MS) {
      ui.sent.at = now;
      o.onMove({ t: 'grab', r: s.r, f: ui.sent.f, ms: ui.sent.ms });
    }
  }
  // ほかの人の位置はなめらかに追いかける
  for (const g of ui.ghosts.values()) {
    if (g.dx === undefined) { g.dx = g.x; g.dy = g.y; }
    g.dx += (g.x - g.dx) * 0.3;
    g.dy += (g.y - g.dy) * 0.3;
  }
  // 位置を送る（自分と、ホストなら CPU の分も）
  if (now - ui.lastSend >= SEND_MS && t >= tm.intro) {
    ui.lastSend = now;
    const a = [];
    // 旗を持っている間は canMove が false。ここで止めると、ほかの人の画面で旗の手前に立ったまま残った（2026-12-23 の点検）。CPU が代わりに打っている席は送らない
    if (me && (o.canMove || (holding(s, ui.me) >= 0 && !o.sub?.[ui.me]))) a.push([ui.me, +me.x.toFixed(3), +me.y.toFixed(3), me.st]);
    for (const p of cpus) { const q = posOf(p); if (q) a.push([p, +q.x.toFixed(3), +q.y.toFixed(3), q.st]); }
    if (a.length && o.stream) o.stream({ r: s.r, a });
  }
}

const FONT = '"Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
// 丸に入れる名前の1文字目（CPU の 🤖・初心者の 🔰 は外す）
export const initialOf = (name) => [...String(name ?? '').replace(/🤖|🔰/gu, '').trim()][0] ?? '';

function drawFlag(ctx, k, fl, color, taken) {
  const x = fl.x * k; const y = fl.y * k;
  ctx.strokeStyle = '#6b5434';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 0.06 * k);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.globalAlpha = taken ? 0.55 : 1;
  ctx.beginPath();
  ctx.moveTo(x, y - 0.06 * k);
  ctx.lineTo(x + 0.04 * k, y - 0.047 * k);
  ctx.lineTo(x, y - 0.034 * k);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(120, 90, 40, .35)';
  ctx.beginPath();
  ctx.ellipse(x, y, 0.012 * k, 0.005 * k, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawRunner(ctx, k, p, q, isMe, name) {
  const x = q.x * k; const y = q.y * k;
  const col = SEAT_COLORS[p % SEAT_COLORS.length];
  ctx.beginPath();
  if (q.st === 1) ctx.arc(x, y, PR * k, 0, Math.PI * 2); // 立って走る
  else ctx.ellipse(x, y, PR * 1.35 * k, PR * 0.7 * k, 0, 0, Math.PI * 2); // うつぶせ・飛びこんだ
  ctx.fillStyle = col;
  ctx.fill();
  ctx.lineWidth = isMe ? 3 : 1.5;
  ctx.strokeStyle = isMe ? '#222' : 'rgba(0, 0, 0, .35)';
  ctx.stroke();
  ctx.textAlign = 'center';
  if (!isMe) {
    // ほかの人は丸の中に名前の1文字目（演出の節）
    ctx.font = `bold ${Math.max(9, PR * k * (q.st === 1 ? 1.15 : 0.95))}px ${FONT}`;
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(initialOf(name), x, y + 0.5);
    ctx.textBaseline = 'alphabetic';
    return;
  }
  ctx.font = `bold ${Math.max(10, k * 0.03)}px ${FONT}`;
  ctx.fillStyle = '#3d3020';
  const nw = ctx.measureText(name).width / 2 + 2; // 横は盤のふちで切れないよう中へ寄せる（2027-01-01）
  ctx.fillText(name, clamp(x, nw, k - nw), y + (PR + 0.034) * k);
}

function draw() {
  const { s, o } = ui.cur;
  const ctx = ui.ctx;
  const k = ui.scale;
  const now = performance.now();
  // 砂浜と海
  const g = ctx.createLinearGradient(0, 0, 0, k * H);
  g.addColorStop(0, '#f6e7bd');
  g.addColorStop(1, '#ecd39a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, k, k * H);
  ctx.fillStyle = '#5cb2d6';
  ctx.fillRect(0, 0, k, 0.08 * k);
  ctx.strokeStyle = 'rgba(255, 255, 255, .85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const x = (i / 20) * k;
    const y = (0.08 + Math.sin(i * 1.3 + (ui.calm ? 0 : now / 700)) * 0.006) * k;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.stroke();
  // 並ぶ線
  ctx.strokeStyle = 'rgba(255, 255, 255, .9)';
  ctx.lineWidth = 2;
  ctx.setLineDash([k * 0.02, k * 0.014]);
  ctx.beginPath();
  ctx.moveTo(0.03 * k, (START_Y - PR - 0.018) * k);
  ctx.lineTo(0.97 * k, (START_Y - PR - 0.018) * k);
  ctx.stroke();
  ctx.setLineDash([]);
  const me = ui.me;
  const name = (p) => (p === me ? 'あなた' : cutName(o.names?.[p], 6));
  const run = s.phase === 'run';
  // 前の回の結果（次の回が始まるまでと、終わったあと）は、その回の砂浜で見せる（演出の節）
  if (s.last && (s.phase === 'end' || since(keyOf(s)) < timing(s).intro)) { drawLast(ctx, k, s, s.last, name); return; }
  // 旗（取られた旗は取った人の色）
  if (run) ui.flags.forEach((fl, f) => { const w = ownerOf(s, f); drawFlag(ctx, k, fl, w >= 0 ? SEAT_COLORS[w % SEAT_COLORS.length] : '#ff6a13', w >= 0); });
  // 指の先（走っている間）
  if (ui.self && run && ui.ptr?.down && ui.self.mode === 'run') {
    ctx.strokeStyle = 'rgba(40, 40, 40, .45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ui.ptr.x * k, ui.ptr.y * k, PR * 0.7 * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 人（自分をいちばん上に）
  if (run) {
    for (const p of runnersOf(s)) {
      if (p === me) continue;
      const q = posOf(p);
      if (!q) continue;
      drawRunner(ctx, k, p, q.dx !== undefined ? { x: q.dx, y: q.dy, st: q.st } : q, false, name(p));
    }
    if (ui.self) {
      const blink = ui.self.slowUntil > now && !ui.calm && Math.floor(now / 80) % 2;
      if (blink) ctx.globalAlpha = 0.6;
      drawRunner(ctx, k, me, ui.self, true, name(me));
      ctx.globalAlpha = 1;
    }
  }
  // まん中の字
  const tm = timing(s);
  const t = since(keyOf(s));
  ctx.textAlign = 'center';
  let big = '';
  if (run && t >= tm.intro) {
    if (ui.whistleAt === null) big = 'よーい…';
    else if (now - ui.whistleAt < 700) big = 'ピッ！';
  }
  if (big) {
    ctx.font = `bold ${k * 0.11}px ${FONT}`;
    ctx.fillStyle = big === 'ピッ！' ? '#d9480f' : 'rgba(60, 50, 30, .75)';
    ctx.fillText(big, k / 2, 0.72 * k);
  }
  let msg = ui.msg;
  if (!msg && run && ui.self && t >= tm.intro) {
    if (now < ui.lockUntil) msg = 'フライング！ 1秒待って';
    else if (ui.self.mode === 'down') msg = ui.whistleAt === null ? '笛が鳴ったら押す' : 'いま！ 押して走る';
    else if (ui.self.mode === 'dive') msg = ownerOf(s, ui.sent?.f) === me ? '取った！🚩' : '飛びこんだ！';
  }
  if (msg) {
    ctx.font = `bold ${Math.max(13, k * 0.045)}px ${FONT}`;
    ctx.fillStyle = '#3d3020';
    ctx.fillText(msg, k / 2, 0.84 * k);
  }
}

// 前の回の砂浜（旗・取った人・取れなかった人・見出し）
function drawLast(ctx, k, s, L, name) {
  const sL = { ...s, r: L.r, alive: Array.from({ length: s.n }, (_, p) => L.runners.includes(p)) };
  const { lanes, flags } = layout(sL);
  const snap = ui.snap?.seed === s.seed && ui.snap.r === L.r ? ui.snap.pos : null;
  const small = Math.max(10, k * 0.03);
  const short = (p) => [...name(p).replace(/🤖/gu, '')].slice(0, 5).join(''); // 札の名前（🤖 を外して5文字まで）
  const boxes = []; // 描いた札（重なったら下へずらす）
  const tag = (text, x, y0, color, fill, edge = null) => {
    ctx.font = `bold ${small}px ${FONT}`;
    const w = ctx.measureText(text).width + small * 0.8;
    const h = small * 1.5;
    const lx = clamp(x - w / 2, 2, k - w - 2);
    let y = y0;
    for (let i = 0; i < 8 && boxes.some((b) => lx < b.x + b.w && b.x < lx + w && y - h / 2 < b.y + b.h / 2 && b.y - b.h / 2 < y + h / 2); i++) y += h + 2;
    boxes.push({ x: lx, y, w, h });
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(lx, y - h / 2, w, h, h / 2); else ctx.rect(lx, y - h / 2, w, h);
    ctx.fill();
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.stroke(); } // 取った人の色の縁（下へずれても、どの旗の札か分かるように）
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, lx + w / 2, y + 0.5);
    ctx.textBaseline = 'alphabetic';
  };
  // 旗と、取った人（飛びこんだ姿）
  flags.forEach((fl, f) => {
    const w = L.own[f]?.p ?? -1;
    drawFlag(ctx, k, fl, w >= 0 ? SEAT_COLORS[w % SEAT_COLORS.length] : '#ff6a13', false);
    if (w >= 0) {
      drawRunner(ctx, k, w, { x: fl.x, y: fl.y + PR * 0.6, st: 2 }, w === ui.me, name(w));
      boxes.push({ x: (fl.x - PR * 1.4) * k, y: (fl.y + PR * 0.6) * k, w: PR * 2.8 * k, h: PR * 1.5 * k }); // 札で隠さない
    }
  });
  // 取れなかった人（回が終わったときにいた所）
  const lost = L.runners.filter((p) => !L.own.some((x) => x?.p === p));
  for (const p of lost) {
    const q = snap?.get(p) ?? lanes[p];
    if (!q) continue;
    drawRunner(ctx, k, p, { x: q.x, y: q.y, st: 1 }, p === ui.me, name(p));
    tag(`✕ ${short(p)} ${L.out.includes(p) ? '脱落' : '取れず'}`, q.x * k, (q.y - PR - 0.03) * k, '#b42318', 'rgba(255, 255, 255, .92)');
  }
  // 旗の下の札（取った人の丸の下。重なったら下へずらす）
  flags.map((fl, f) => ({ fl, f })).filter(({ f }) => L.own[f]).sort((a, b) => a.fl.y - b.fl.y || a.fl.x - b.fl.x).forEach(({ fl, f }) => {
    const o = L.own[f];
    tag(`${short(o.p)} ${(o.ms / 1000).toFixed(2)}秒`, fl.x * k, (fl.y + 0.065) * k, '#3d3020', 'rgba(255, 253, 245, .9)', SEAT_COLORS[o.p % SEAT_COLORS.length]);
  });
  // 見出し（海の帯の上に1行）
  const head = `${L.r}回目` + (s.mode === 'count' ? '' : L.redo ? ' … だれも取れず、やり直し' : ` … ${L.out.map(name).join('・')}が取れなかった`);
  ctx.font = `bold ${Math.max(12, k * 0.038)}px ${FONT}`;
  const text = [...head].length > 26 ? cutName(head, 25) + '…' : head;
  const w = Math.min(k * 0.94, ctx.measureText(text).width + k * 0.06);
  ctx.fillStyle = 'rgba(255, 255, 255, .95)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect((k - w) / 2, 0.012 * k, w, 0.06 * k, 0.03 * k); else ctx.rect((k - w) / 2, 0.012 * k, w, 0.06 * k);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, k / 2, 0.043 * k);
  ctx.textBaseline = 'alphabetic';
}

// 回が変わる直前に、その回の全員の位置を覚える（結果の砂浜で、取れなかった人を止まった所に立たせるため）
function snapRound(prev) {
  const { o } = ui.cur;
  const pos = new Map();
  for (const p of runnersOf(prev)) {
    let q = null;
    if (p === ui.me && ui.self) q = ui.self;
    else if (prev.phase === 'run' && simulated(prev, o, p)) q = planPos(cpuPlans.get(planKey(prev, p)), whistleOfState(prev));
    else q = ui.ghosts?.get(p) ?? null;
    if (q) pos.set(p, { x: q.dx ?? q.x, y: q.dy ?? q.y });
  }
  ui.snap = { seed: prev.seed, r: prev.r, pos };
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

function chipsOf(s, o) {
  const me = seatOf(o);
  const row = document.createElement('div');
  row.className = 'mq-players';
  for (let p = 0; p < s.n; p++) {
    const c = document.createElement('div');
    c.className = 'mq-chip' + (p === me ? ' me' : '') + (s.alive[p] ? '' : ' out');
    const dot = document.createElement('span');
    dot.className = 'bfl-dot';
    dot.style.background = SEAT_COLORS[p % SEAT_COLORS.length];
    const nm = document.createElement('span');
    nm.className = 'mq-chip-name';
    nm.textContent = p === me ? 'あなた' : o.names[p];
    const v = document.createElement('span');
    v.className = 'mq-chip-val';
    v.textContent = s.mode === 'count' ? `🚩${s.pts[p]}` : s.alive[p] ? '🏃' : '脱落';
    c.append(dot, nm, v);
    const away = o.away?.[p] ? '応答なし' : o.sub?.[p] ? 'CPU が代わりに' : '';
    if (away) { const tg = document.createElement('span'); tg.className = 'mq-chip-tag'; tg.textContent = away; c.append(tg); }
    row.append(c);
  }
  return row;
}

const okSeat = (q, n) => Number.isInteger(q) && q >= 0 && q < n;

export default {
  id: 'beach',
  name: 'ビーチフラッグス',
  icon: '🏃',
  desc: '笛が鳴ったら起きて走り、旗に飛びこむ。旗は人数より1本少ない',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'mode', label: '取れなかった人', desc: '抜けて最後の1人まで続けるか、抜けずに決まった回数を走って取った旗の数で勝負するか', def: 'out', choices: [['out', '抜ける'], ['count', '回数で勝負']] },
    { key: 'rounds', label: '回数', desc: '「回数で勝負」のときに走る回数', def: '5', choices: [['3', '3回'], ['5', '5回'], ['7', '7回']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const mode = rules.mode === 'count' ? 'count' : 'out';
    const s = { n, seed, mode, r: 1, phase: 'run', alive: Array(n).fill(true), outAt: Array(n).fill(0), pts: Array(n).fill(0), own: [], tried: Array(n).fill(null).map(() => []), last: null, step: 0 };
    if (mode === 'count') s.rounds = roundsOf({ rounds: rules.rounds });
    s.own = Array(flagCount(s)).fill(null);
    return s;
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'run' && s.alive[p] && holding(s, p) < 0; },
  result(s) {
    if (s.phase !== 'end') return null;
    const all = [...Array(s.n).keys()];
    if (s.mode === 'count') {
      const top = Math.max(...s.pts);
      return { winners: all.filter((p) => s.pts[p] === top), place: all.map((p) => 1 + all.filter((q) => s.pts[q] > s.pts[p]).length), scores: s.pts.slice() };
    }
    const place = all.map((p) => 1 + all.filter((q) => q !== p && (s.alive[q] ? !s.alive[p] : !s.alive[p] && s.outAt[q] > s.outAt[p])).length);
    return { winners: runnersOf(s), place };
  },
  resultText(res, me, pn) {
    const tail = res.scores ? `（${res.scores[res.winners[0]]}本）` : '';
    if (res.winners.length === 1) return res.winners[0] === me ? `あなたの勝ち！🎉${tail}` : `${pn(res.winners[0])}の勝ち！${tail}`;
    return `${res.winners.map((p) => (p === me ? 'あなた' : pn(p))).join('・')}が同点で勝ち！${tail}`;
  },
  phaseText(s, me) {
    const F = flagCount(s);
    const what = s.mode === 'count' ? `${s.r}回目 / ${roundsOf(s)}・旗${F}本` : `残り${runnersOf(s).length}人・旗${F}本`;
    if (me >= 0 && !s.alive[me]) return `${what}　抜けました。見ています`;
    return `<b>${what}</b>　笛が鳴ったら走る`;
  },
  sound(a, b, m, me) {
    if (m.p === -1) return b.last && b.last !== a.last && b.last.out.includes(me) ? 'wrong' : 'pop';
    if (m.p !== me && a.own.some((x, f) => x?.p === me && b.own[f]?.p !== me)) return 'wrong'; // はじき出された
    return null;
  },

  referee(s) {
    if (s.phase !== 'run') return null;
    if (s.own.every((x) => x)) return { key: `full${s.r}:${s.own.map((x) => x.p).join(',')}`, ms: FULL_WAIT, move: { t: 'close', r: s.r } };
    const tm = timing(s);
    return { key: `close${s.r}`, ms: tm.intro + tm.wait + LIMIT + GRACE, move: { t: 'close', r: s.r } };
  },

  apply(s0, m) {
    if (!m || s0.phase !== 'run' || m.r !== s0.r) return null;
    if (m.p === -1) {
      if (m.t !== 'close') return null;
      const s = clone(s0);
      s.step += 1;
      return resolve(s);
    }
    const p = m.p;
    if (m.t !== 'grab' || !okSeat(p, s0.n) || !this.canAct(s0, p)) return null;
    if (!Number.isInteger(m.f) || m.f < 0 || m.f >= s0.own.length || triedFlag(s0, p, m.f)) return null;
    if (typeof m.ms !== 'number' || !(m.ms >= MIN_MS) || m.ms > LIMIT) return null;
    const ms = Math.round(m.ms);
    if (ms <= lastMs(s0, p)) return null; // 飛びこみは前の飛びこみより後の時刻だけ（同じ手が2回届いても2回目は弾く）
    const s = clone(s0);
    s.step += 1;
    s.tried[p].push([m.f, ms]);
    const cur = s.own[m.f];
    // 速く着いた人のもの。同じ ms なら席の番号の小さい人（届いた順で決めない）。後から届いた速い手は、先に取っていた人をはじき出す
    if (!cur || ms < cur.ms || (ms === cur.ms && p < cur.p)) s.own[m.f] = { p, ms };
    return s;
  },

  // CPU（と部屋を出た人の席）: 道はホストの画面（step）でも作るが、画面の無いときもここで作る。道の旗に着いたら飛びこむ手にする
  cpuDelay(s) { return s.phase === 'run' ? 100 : 500; },
  cpu(s, p) {
    if (s.phase !== 'run' || !s.alive[p]) return null;
    const tw = whistleOfState(s);
    const pl = cpuThink(s, p, tw, ui?.ghosts?.get(p) ?? null);
    if (pl.f === null || tw < pl.at || tw > LIMIT || triedFlag(s, p, pl.f)) return null;
    if (s.own[pl.f] && s.own[pl.f].ms <= pl.at) return null; // 着く前に速い人に取られた（次の cpuThink で向きを変える）
    return { t: 'grab', r: s.r, f: pl.f, ms: Math.max(MIN_MS, Math.round(pl.at)) };
  },

  onStream(d, from) {
    if (!ui || !Array.isArray(d?.a)) return;
    const { s, o } = ui.cur;
    if (d.r !== s.r) return;
    for (const e of d.a) {
      // 送った人の分と、ホストが送る CPU（合図が途切れた人の代わりも）の分だけ受け取る（自分の端末で道を持っている CPU は捨てる）
      if (!Array.isArray(e) || !okSeat(e[0], s.n) || e[0] === ui.me || (e[0] !== from && !o.cpu?.[e[0]] && !o.away?.[e[0]]) || simulated(s, o, e[0])) continue;
      const [x, y] = [Number(e[1]), Number(e[2])];
      if (![x, y].every(Number.isFinite)) continue;
      const g = ui.ghosts.get(e[0]) ?? {};
      g.x = clamp(x, 0, 1);
      g.y = clamp(y, 0, H);
      g.st = [0, 1, 2].includes(e[3]) ? e[3] : 1;
      ui.ghosts.set(e[0], g);
    }
  },

  render(root, s, o) {
    if (s.mode !== 'count') leftFlash(root, 'beach:' + s.seed, runnersOf(s).length); // だれかが抜けたら「のこり◯人」
    const me = seatOf(o);
    const key = `${s.seed}:${me}`;
    if (ui?.key === key && root.contains(ui.canvas)) {
      const prev = ui.cur.s;
      ui.cur = { s, o };
      const chips = chipsOf(s, o);
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      if (s.r !== prev.r || s.phase !== prev.phase) { if (prev.phase === 'run') snapRound(prev); resetRound(s); }
      else if (ui.self && ui.sent && triedFlag(s, me, ui.sent.f) && ownerOf(s, ui.sent.f) !== me) {
        // 飛びこんだ旗を取られた（先に取られていた・あとから速い手が届いた）: 起き上がって走り直す
        const who = ownerOf(s, ui.sent.f);
        ui.msg = `${who >= 0 ? cutName(o.names[who], 6) : 'ほかの人'}に取られた！`;
        setTimeout(() => { if (ui?.msg?.endsWith('に取られた！')) ui.msg = ''; }, 1500);
        ui.sent = null;
        Object.assign(ui.self, { mode: 'rise', st: 1, riseUntil: performance.now() + TAKEN_RISE });
        play('wrong');
      }
      const live = s.phase === 'run' && !!ui.self;
      if (ui.wrap.classList.toggle('ac-live', live) && !ui.live) setTimeout(showAll, 0);
      ui.live = live;
      since(keyOf(s));
      return;
    }
    root.innerHTML = '';
    root.className = 'board ac bfl';
    const chips = chipsOf(s, o);
    const wrap = document.createElement('div');
    wrap.className = 'ac-field';
    const canvas = document.createElement('canvas');
    canvas.className = 'ac-canvas';
    const note = document.createElement('p');
    note.className = 'ac-note';
    note.textContent = me === null ? '観戦中' : '笛が鳴ったら押して起き、押したまま指の方へ走る。旗に触れたら取れる';
    wrap.append(canvas);
    const spacer = document.createElement('div'); // ページの下が足りずに真ん中まで送れないときの余白
    root.append(chips, wrap, note, spacer);
    if (s.phase !== 'end') window.scrollTo(0, 0);
    since(keyOf(s));
    ui = { key, canvas, ctx: canvas.getContext('2d'), chips, wrap, me, cur: { s, o }, scale: 300, last: performance.now(), lastSend: 0, ptr: null, spacer, moved: false, live: false,
      calm: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches };
    resetRound(s);
    ui.live = wrap.classList.toggle('ac-live', s.phase === 'run' && !!ui.self);
    resize();
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* 取れなくても動く */ }
      press(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!ui.ptr?.down || ui.ptr.id !== e.pointerId) return;
      const b = toBoard(canvas, e);
      ui.ptr.x = b.x;
      ui.ptr.y = b.y;
    });
    // 持っている指を離したときだけ止まる（2026-12-17 の Codex の点検。前はほかの指を離しても止まった）
    const up = (e) => { if (ui.ptr && ui.ptr.id === e.pointerId) ui.ptr.down = false; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    loop(ui);
  },
};

// 笛からの ms（CPU の手を決めるとき。画面の無い自動確認でも、回が出た時刻から数える）
function whistleOfState(s) { const tm = timing(s); return since(keyOf(s)) - tm.intro - tm.wait; }
