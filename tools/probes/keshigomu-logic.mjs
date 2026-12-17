// 消しゴム落とし（2026-12-09）の、画面に頼らない部分の確認（node tools/probes/keshigomu-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   始めの並び・手の受け付け（何回目か・強さ・ためる時間）・はじきが効く時刻・ぶつかる・落ちる・机が狭くなる・点と決着・同じ手の一覧から同じ局面・CPU どうしの対局。
//   STATS=1 を付けると、CPU どうしの対局の長さと落ち方を数えて出す（数を決めるとき用）。QUICK=1 では CPU どうしの対局の数を減らす。
import assert from 'node:assert/strict';
import { GAMES, seatPoints } from '../../app/js/games/index.js';
import {
  W, H, R, TICK, MAXV, CD, DELAY, AHEAD, SHRINK0, SHRINK1, HORIZON, LAP_FULL, LAP_END,
  startPos, deskAt, deskLap, clone, run, advTarget, nowTick, clockSrc, aliveCount, toVel, cpuAim,
} from '../../app/js/games/keshigomu.js';

const G = GAMES.keshigomu;
const QUICK = !!process.env.QUICK;
const STATS = !!process.env.STATS;
const go = (s) => G.apply(s, { p: -1, t: 'go', rd: s.rd });
const started = (n, seed = 3, rules = {}) => go(G.init(n, seed, { rules }));
const adv = (s, to) => G.apply(s, { p: -1, t: 'adv', to });
// 時計を to まで（HORIZON ずつ）進める
function advTo(s, to) {
  while (s.phase === 'play' && s.t < to) s = adv(s, Math.min(to, s.t + HORIZON));
  return s;
}
const flick = (s, p, k, x, y) => G.apply(s, { p, t: 'f', n: s.e[p].f, k, x, y });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 始めの並び
for (let n = 2; n <= 6; n++) {
  const e = startPos(n);
  assert.equal(e.length, n, '消しゴム落とし: 人数ぶん並ぶ');
  for (const a of e) assert.ok(Number.isInteger(a.x) && Number.isInteger(a.y) && Math.abs(a.x - W / 2) < W / 2 - R && Math.abs(a.y - H / 2) < H / 2 - R, '消しゴム落とし: 始めは机の上（整数）');
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(Math.hypot(e[i].x - e[j].x, e[i].y - e[j].y) > 4 * R, '消しゴム落とし: 始めは離れている');
  assert.ok(e[0].y > H / 2, '消しゴム落とし: 1回戦は席0 が下');
  assert.deepEqual(startPos(n, 1).map((a) => [a.x, a.y]), [...e.slice(1), e[0]].map((a) => [a.x, a.y]), '消しゴム落とし: 回ごとに並びを1つずらす');
}
assert.deepEqual([G.init(3, 1).rounds, G.init(3, 1, { rules: { rounds: 5 } }).rounds, G.init(3, 1, { rules: { rounds: 1 } }).rounds, G.init(3, 1, { rules: { rounds: 4 } }).rounds], [3, 5, 1, 3], '消しゴム落とし: 何回戦は 3（最初）・1・5');
assert.deepEqual([G.minPlayers, G.maxPlayers], [2, 6], '消しゴム落とし: 2〜6人');

// 進行役の手
{
  const s0 = G.init(3, 5);
  assert.equal(G.referee(s0).move.t, 'go', '消しゴム落とし: 待ちのあと始まる');
  assert.equal(G.apply(s0, { p: -1, t: 'go', rd: 1 }), null, '消しゴム落とし: 違う回の始まりは弾く');
  assert.equal(G.apply(s0, { p: 0, t: 'f', n: 0, k: 0, x: 10, y: 0 }), null, '消しゴム落とし: 始まる前ははじけない');
  const s = go(s0);
  assert.equal(s.phase, 'play');
  assert.ok(G.canAct(s, 0) && !G.canAct(s0, 0), '消しゴム落とし: 始まったらはじける');
  assert.equal(adv(s, 0), null, '消しゴム落とし: 時計は戻せない');
  assert.equal(adv(s, HORIZON + 1), null, '消しゴム落とし: 一度に進めるのは2秒まで');
  assert.equal(adv(s, 1.5), null, '消しゴム落とし: 時計は整数');
  assert.equal(G.apply(s, { p: 0, t: 'adv', to: 10 }), null, '消しゴム落とし: 時計を進めるのはホストの時計だけ');
  assert.equal(adv(s, HORIZON).t, HORIZON, '消しゴム落とし: 時計が進む');
}

// はじく手の受け付け
{
  const s = started(3);
  assert.equal(G.apply(s, { p: 0, t: 'f', n: 1, k: 0, x: 10, y: 0 }), null, '消しゴム落とし: 何回目かが違う手は弾く');
  assert.equal(flick(s, 0, 0, MAXV, 1), null, '消しゴム落とし: 速さの上限を超える手は弾く');
  assert.equal(flick(s, 0, 0, 0, 0), null, '消しゴム落とし: 速さ0 は弾く');
  assert.equal(flick(s, 0, 0, 1.5, 0), null, '消しゴム落とし: 速さは整数');
  assert.equal(flick(s, 0, 0.5, 3, 0), null, '消しゴム落とし: 時計は整数');
  assert.equal(G.apply(s, { p: 3, t: 'f', n: 0, k: 0, x: 3, y: 0 }), null, '消しゴム落とし: いない席は弾く');
  assert.equal(G.apply(s, { p: 0, t: 'x', n: 0, k: 0, x: 3, y: 0 }), null, '消しゴム落とし: 知らない手は弾く');
  const a = flick(s, 0, 5, 0, -MAXV);
  assert.ok(a, '消しゴム落とし: 上限ちょうどの速さははじける');
  assert.equal(a.e[0].f, 1, '消しゴム落とし: 何回目かが進む');
  assert.equal(a.t, s.t, '消しゴム落とし: はじく手では時計は進まない');
  assert.deepEqual(a.pend, [{ p: 0, at: 5 + DELAY, x: 0, y: -MAXV }], '消しゴム落とし: はじきは DELAY 後に効く');
  assert.equal(G.apply(a, { p: 0, t: 'f', n: 0, k: 5, x: 0, y: -MAXV }), null, '消しゴム落とし: 同じ手が2回届いたら2回目は弾く');
  assert.equal(flick(a, 0, 5 + CD - 1, 10, 0), null, '消しゴム落とし: ためる間ははじけない');
  assert.ok(flick(a, 0, 5 + CD, 10, 0), '消しゴム落とし: ためたらまたはじける');
  assert.ok(flick(a, 1, 5, 10, 0), '消しゴム落とし: ほかの人は同時にはじける');
  // 前の回の手が遅れて届いても、次の回では効かない（2026-12-15 の Codex の点検。手に何回戦目か rd を持たせた）
  {
    const r2 = go(G.apply(advTo(started(3, 11, { rounds: 3 }), SHRINK1 + 10), { p: -1, t: 'next', rd: 0 }));
    assert.deepEqual([r2.rd, r2.phase, r2.e[0].f], [1, 'play', 0], '消しゴム落とし: 2回戦の始めは何回目かが 0');
    assert.equal(G.apply(r2, { p: 0, t: 'f', rd: 0, n: 0, k: 5, x: 10, y: 0 }), null, '消しゴム落とし: 前の回のはじきは次の回で弾く');
    assert.ok(G.apply(r2, { p: 0, t: 'f', rd: 1, n: 0, k: 5, x: 10, y: 0 }), '消しゴム落とし: いまの回のはじきは通る');
    assert.ok(flick(r2, 0, 5, 10, 0), '消しゴム落とし: rd の無い前の版の手は通す');
    const tn = started(2, 5, { turn: 'on' });
    assert.equal(G.apply(tn, { p: tn.cur, t: 'f', rd: tn.rd + 1, n: 0, k: tn.t, x: 0, y: -20 }), null, '消しゴム落とし（順番）: 違う回のはじきは弾く');
    assert.ok(G.apply(tn, { p: tn.cur, t: 'f', rd: tn.rd, n: 0, k: tn.t, x: 0, y: -20 }), '消しゴム落とし（順番）: いまの回のはじきは通る');
    // 時間切れで飛ばされた番のはじき（q が前の番の局面の k）は、次の自分の番で弾く
    assert.equal(G.apply(tn, { p: tn.cur, t: 'f', rd: tn.rd, n: 0, k: tn.t, x: 0, y: -20, q: tn.k - 1 }), null, '消しゴム落とし（順番）: 前の番の局面で狙ったはじきは弾く');
    assert.ok(G.apply(tn, { p: tn.cur, t: 'f', rd: tn.rd, n: 0, k: tn.t, x: 0, y: -20, q: tn.k }), '消しゴム落とし（順番）: いまの番の局面で狙ったはじきは通る');
    const cm = G.cpu(tn, tn.cur);
    assert.ok(cm && cm.q === tn.k && G.apply(tn, { ...cm, p: tn.cur }), '消しゴム落とし（順番）: CPU の手にも q を入れ、通る');
    // CPU の手の何回戦目か（rd が無いと前の版の手として通ってしまうので、上の「通る」では見えない。2026-12-17 の Codex の点検）
    assert.equal(cm.rd, tn.rd, '消しゴム落とし（順番）: CPU の手にも rd を入れる');
    const cf = G.cpu(r2, 0);
    assert.ok(cf && cf.rd === r2.rd, '消しゴム落とし: CPU の手にも rd を入れる');
  }
  // 遅れて届いた手は、局面の時計より前には効かせない。先の時計は AHEAD までに詰める
  const b = advTo(s, 300);
  assert.equal(flick(b, 0, 100, 10, 0).pend[0].at, 300, '消しゴム落とし: 遅れて届いた手はいまの時計で効く');
  assert.equal(flick(b, 0, 295, 10, 0).pend[0].at, 300 + 5, '消しゴム落とし: 少し遅れた手は残りの分だけ待つ');
  assert.equal(flick(b, 0, 300 + 999, 10, 0).pend[0].at, 300 + AHEAD + DELAY, '消しゴム落とし: 先すぎる時計は詰める');
}

// まっすぐはじくと、効く時刻から動き出し、こすれで止まる
{
  const s = started(2, 7); // 席0 は下（y=1030）、席1 は上（y=270）
  const a = adv(flick(s, 0, 0, -30, 0), 20);
  const e0 = startPos(2)[0];
  assert.equal(adv(flick(s, 0, 0, -30, 0), DELAY).e[0].x, e0.x, '消しゴム落とし: 効く前は動かない');
  assert.ok(a.e[0].x < e0.x - 100 && a.e[0].y === e0.y, '消しゴム落とし: はじいた向きへ動く');
  const b = advTo(flick(s, 0, 0, -20, 0), 200);
  assert.equal(b.e[0].vx, 0, '消しゴム落とし: こすれで止まる');
  assert.ok(b.e[0].alive, '消しゴム落とし: 弱くはじけば机の上で止まる');
  const c = advTo(flick(s, 0, 0, -MAXV, 0), 200);
  assert.equal(c.phase, 'show', '消しゴム落とし: 机から落ちたら1人残って回が終わる');
  assert.ok(!c.e[0].alive && c.e[0].out > DELAY, '消しゴム落とし: いっぱいに横へはじくと自分が落ちる');
  assert.deepEqual([c.place, c.gain, c.pts], [[2, 1], [0, 1], [0, 1]], '消しゴム落とし: 残った人が1点');
}

// まっすぐ当てると、当てた方はほぼ止まり、当てられた方が飛ぶ
{
  const s = started(2, 7);
  const a = advTo(flick(s, 0, 0, 0, -MAXV), 80); // 下の席0 から上の席1 へ
  assert.ok(a.e[1].y < startPos(2)[1].y - 50, '消しゴム落とし: 当てられた方が押される');
  assert.ok(a.e[0].alive && a.e[0].y > startPos(2)[1].y, '消しゴム落とし: 当てた方は手前で止まる');
  const d = Math.hypot(a.e[0].x - a.e[1].x, a.e[0].y - a.e[1].y);
  assert.ok(d >= 2 * R - 1e-6, '消しゴム落とし: 重ならない');
  // 画面の「◯◯が落とした！」用: ぶつかった知らせに、ぶつけた人とぶつけられた人が付く（どちらから当てても）。知らせを受けても局面は同じ
  for (const [p, vy] of [[0, -MAXV], [1, MAXV]]) {
    const hits = [];
    const f = flick(s, p, 0, 0, vy);
    const withEv = run(clone(f), 80, (kind, x, y, v, by, victim) => { if (kind === 'hit') hits.push([by, victim]); });
    assert.deepEqual(hits[0], [p, 1 - p], `消しゴム落とし: 席${p} から当てたら、ぶつけた人は席${p}`);
    assert.deepEqual(withEv, run(clone(f), 80), '消しゴム落とし: ぶつかった知らせを受けても局面は変わらない');
  }
}

// 机が狭くなる
{
  assert.deepEqual(deskAt(SHRINK0), [W / 2, H / 2], '消しゴム落とし: 20秒までは机は広いまま');
  assert.deepEqual(deskAt((SHRINK0 + SHRINK1) / 2), [W / 4, H / 4], '消しゴム落とし: 40秒で半分');
  assert.deepEqual(deskAt(SHRINK1), [0, 0], '消しゴム落とし: 60秒でなくなる');
  for (const n of [2, 4, 6]) {
    const s = advTo(started(n, 9), SHRINK1 + 10);
    assert.equal(s.phase, 'show', '消しゴム落とし: だれもはじかなくても、机が狭くなって回が終わる');
    assert.ok(s.t <= SHRINK1, '消しゴム落とし: 60秒までに終わる');
    assert.equal(Math.max(...s.place) <= n && Math.min(...s.place), 1, '消しゴム落とし: 1位がいる');
    assert.ok(s.e.every((e) => !e.alive || aliveCount(s) === 1), '消しゴム落とし: 残るのは1人だけ');
  }
  // 同時に落ちたら同じ順位・同じ点
  const s = advTo(started(4, 9), SHRINK1 + 10); // 4人は上下と左右で対称なので、上下の2人・左右の2人が同時に落ちる
  assert.equal(new Set(s.e.map((e) => e.out)).size, 2, '消しゴム落とし: 4人の対称な並びは2組が同時に落ちる');
  assert.deepEqual([...s.gain].sort(), [0, 0, 2, 2], '消しゴム落とし: 同時に落ちた人は同じ点');
  assert.ok(s.place.every((v) => v === 1 || v === 3), '消しゴム落とし: 同時に残った人はどちらも1位');
}

// 点と決着（回の数・合計・順位の点）
{
  let s = advTo(started(3, 11, { rounds: 3 }), SHRINK1 + 10);
  const first = s.pts.slice();
  assert.equal(G.result(s), null, '消しゴム落とし: 回の終わりは決着ではない');
  assert.equal(G.referee(s).move.t, 'next');
  s = G.apply(s, { p: -1, t: 'next', rd: 0 });
  assert.deepEqual([s.rd, s.phase, s.pts], [1, 'ready', first], '消しゴム落とし: 次の回は点を持ち越す');
  for (let r = 1; r < 3; r++) s = G.apply(advTo(go(s), SHRINK1 + 10), { p: -1, t: 'next', rd: r });
  assert.equal(s.phase, 'end', '消しゴム落とし: 3回で終わる');
  const res = G.result(s);
  assert.deepEqual(res.pts, s.pts);
  assert.ok(res.winners.every((p) => s.pts[p] === Math.max(...s.pts)), '消しゴム落とし: 点のいちばん多い人の勝ち');
  assert.deepEqual(res.ranking.map((p) => s.pts[p]), [...s.pts].sort((a, b) => b - a), '消しゴム落とし: 並びは点の順');
  assert.equal(seatPoints(res, 3).length, 3);
  const one = G.apply(advTo(started(2, 3, { rounds: 1 }), SHRINK1 + 10), { p: -1, t: 'next', rd: 0 });
  assert.equal(one.phase, 'end', '消しゴム落とし: 1回勝負は1回で終わる');
}

// 同じ手の一覧から同じ局面（進め方を区切っても同じ）
{
  const s = started(5, 13);
  const moves = [[0, 3, 20, -30], [2, 4, -25, 10], [4, 10, 15, 35], [1, 12, -40, -5]];
  let a = s;
  for (const [p, k, x, y] of moves) a = flick(a, p, k, x, y);
  const b = advTo(a, 400);
  let c = adv(a, 37);
  c = adv(c, 100);
  c = advTo(c, 400);
  assert.ok(same({ ...b, k: 0 }, { ...c, k: 0 }), '消しゴム落とし: 時計の進め方を区切っても同じ局面（手の数 k のほか）');
  assert.ok(same(advTo(a, 400), b), '消しゴム落とし: 同じ手の一覧から同じ局面');
  assert.equal(advTarget(a), Math.min(a.t + HORIZON, run(clone(a), a.t + HORIZON).t), '消しゴム落とし: ホストが進める先');
}

// 局面を書き換えない
{
  const s = started(3, 2);
  const before = JSON.stringify(s);
  flick(s, 0, 0, 10, 10);
  adv(s, 50);
  advTarget(s);
  assert.equal(JSON.stringify(s), before, '消しゴム落とし: apply は前の局面を書き換えない');
}

// 速さを整数に
for (const [x, y] of [[46, 1], [33.2, 33.2], [-46, -0.4], [0.2, 0.3]]) {
  const [a, b] = toVel(x, y);
  assert.ok(Number.isInteger(a) && Number.isInteger(b) && a * a + b * b <= MAXV * MAXV, '消しゴム落とし: 速さは上限の中の整数');
}

// この端末の時計: 回の始まりを見たときから数え、届いた局面より遅れていたら追いつく
{
  let now = 1000;
  const keep = clockSrc.now;
  clockSrc.now = () => now;
  try {
    const s = started(2, 21);
    assert.equal(nowTick(s), 0, '消しゴム落とし: 始まりを見たときが0');
    now += 10 * TICK + 5;
    assert.equal(nowTick(s), 10, '消しゴム落とし: 時計が進む');
    const later = adv(s, 60);
    assert.equal(nowTick(later), 60, '消しゴム落とし: 遅れていたら届いた局面に追いつく');
    now += 2 * TICK;
    assert.equal(nowTick(later), 62, '消しゴム落とし: 追いついたあとも進む');
    assert.equal(nowTick(s), 62, '消しゴム落とし: 古い局面を見ても戻らない');
    assert.equal(nowTick(G.init(2, 21)), 0, '消しゴム落とし: 始まる前は局面の時計');
  } finally { clockSrc.now = keep; }
}

// CPU どうしの対局（ホストの時計と予約をまねる）
function cpuGame(n, seed, rules = {}) {
  let now = 0;
  const keep = clockSrc.now;
  clockSrc.now = () => now;
  const stat = { rounds: [], flicks: 0, rejected: 0, selfOut: 0, laps: 0, deskEnds: 0 };
  try {
    let s = G.init(n, seed, { rules });
    const due = Array(n).fill(null);
    let ref = null;
    for (let i = 0; i < 400000 && s.phase !== 'end'; i++) {
      now += TICK;
      const r = G.referee(s);
      if (r && ref?.key !== r.key) ref = { key: r.key, at: now + r.ms };
      if (ref && now >= ref.at) {
        const r2 = G.referee(s);
        if (r2?.key === ref.key) {
          const before = s.phase;
          const t = G.apply(s, { ...r2.move, p: -1 });
          assert.ok(t, '消しゴム落とし: 進行役の手は通る');
          s = t;
          if (before === 'play' && s.phase === 'show') {
            stat.rounds.push(s.t);
            if (s.turn) { stat.laps += s.lap; if (s.lap >= LAP_END) stat.deskEnds += 1; }
          }
        }
        ref = null;
      }
      for (let p = 0; p < n; p++) {
        if (!G.canAct(s, p)) { due[p] = null; continue; }
        if (due[p] === null) due[p] = now + G.cpuDelay(s, p);
        if (now < due[p]) continue;
        due[p] = null;
        const m = G.cpu(s, p);
        if (!m) continue;
        const t = G.apply(s, { ...m, p });
        if (!t) { stat.rejected += 1; continue; }
        stat.flicks += 1;
        s = t;
      }
    }
    return { s, stat };
  } finally { clockSrc.now = keep; }
}
{
  const games = QUICK ? 6 : 24;
  const lens = [];
  const byN = {};
  let shrinkEnds = 0;
  let total = 0;
  for (let g = 0; g < games; g++) {
    const n = 2 + (g % 5);
    const { s, stat } = cpuGame(n, 100 + g);
    assert.equal(s.phase, 'end', '消しゴム落とし: CPU どうしで最後まで進む');
    assert.equal(stat.rejected, 0, '消しゴム落とし: CPU の手はいつも通る');
    assert.equal(s.pts.reduce((a, b) => a + b, 0) >= 3 * (n - 1), true, '消しゴム落とし: 毎回だれかが点を取る');
    for (const t of stat.rounds) { lens.push(t); (byN[n] ??= []).push(t); total += 1; if (t >= SHRINK1 - 5) shrinkEnds += 1; }
  }
  if (STATS) {
    const sec = (t) => (t * TICK / 1000).toFixed(1);
    const line = (a) => { a.sort((x, y) => x - y); return `最短 ${sec(a[0])}・中央 ${sec(a[a.length >> 1])}・最長 ${sec(a.at(-1))}`; };
    console.log(`回の長さ（秒）: ${line(lens)}・机がなくなって終わった回 ${shrinkEnds}/${total}`);
    for (const [n, a] of Object.entries(byN)) console.log(`  ${n}人: ${line(a)}（${a.length}回）`);
  }
  assert.ok(shrinkEnds < total / 2, '消しゴム落とし: CPU どうしでも、たいていは机がなくなる前に決まる');
}

// CPU のねらいは上限の中の整数
{
  const s = started(4, 31);
  for (let p = 0; p < 4; p++) {
    const v = cpuAim(s, p, 0);
    assert.ok(v && v.every(Number.isInteger) && v[0] ** 2 + v[1] ** 2 <= MAXV ** 2, '消しゴム落とし: CPU のねらいは上限の中の整数');
  }
}

// 順番にはじく（2026-12-09 の57回目の案。鍵 turn）
{
  const T = { turn: 'on' };
  assert.equal('turn' in G.init(3, 1), false, '消しゴム落とし: 順番なしでは局面の形が前と同じ');
  assert.equal(JSON.stringify(G.init(3, 1, { rules: { turn: 'off' } })), JSON.stringify(G.init(3, 1)), '消しゴム落とし: 順番なしの局面は設定を書かないときと同じ');
  const s0 = started(3, 5, T);
  assert.deepEqual([s0.cur, s0.st0, s0.lap, s0.roll, s0.shot], [0, 0, 0, false, 0], '消しゴム落とし（順番）: 1回戦は席0 から');
  assert.equal(G.turn(s0), 0, '消しゴム落とし（順番）: 狙っている人が番');
  assert.equal(G.turn(started(3, 5)), null, '消しゴム落とし: 同時のときは番が無い');
  assert.deepEqual([0, 1, 2].map((p) => G.canAct(s0, p)), [true, false, false], '消しゴム落とし（順番）: はじけるのは番の人だけ');
  assert.equal(flick(s0, 1, 0, 10, 0), null, '消しゴム落とし（順番）: 番でない人の手は弾く');
  assert.equal(adv(s0, 10), null, '消しゴム落とし（順番）: 狙っている間は時計が進まない');
  assert.equal(G.referee(s0).move.t, 'skip', '消しゴム落とし（順番）: 狙っている間の進行役は「飛ばす」');
  assert.equal(G.referee(s0).ms, 15000, '消しゴム落とし（順番）: 狙う時間は15秒');
  const a = flick(s0, 0, 999, 0, -20);
  assert.ok(a && a.roll && a.shot === 1 && a.e[0].vy === -20 && a.t === s0.t && a.pend.length === 0, '消しゴム落とし（順番）: はじいたらすぐ動き出す（k は見ない）');
  assert.equal(G.turn(a), null, '消しゴム落とし（順番）: 転がっている間は番が無い');
  assert.equal(flick(a, 0, 0, 10, 0), null, '消しゴム落とし（順番）: 転がっている間ははじけない');
  assert.equal(G.apply(a, { p: -1, t: 'skip', k: a.k }), null, '消しゴム落とし（順番）: 転がっている間は飛ばせない');
  const to = advTarget(a);
  assert.ok(to > a.t && to < a.t + HORIZON, '消しゴム落とし（順番）: ホストは全部止まる目盛りまで進める');
  const b = adv(a, to);
  assert.ok(b.e.every((e) => e.vx === 0 && e.vy === 0) && !b.roll, '消しゴム落とし（順番）: 止まったら転がり終わり');
  assert.deepEqual([b.cur, b.lap, b.t], [1, 0, to], '消しゴム落とし（順番）: 止まった目盛りで次の人へ');
  assert.equal(adv(a, to - 1).roll, true, '消しゴム落とし（順番）: 止まる1つ前はまだ転がっている');
  assert.equal(G.sound(a, b, null, 1), 'turn', '消しゴム落とし（順番）: 自分の番が来たら音');
  assert.equal(G.sound(a, b, null, 2), null, '消しゴム落とし（順番）: ほかの人の番では鳴らさない');
  // 飛ばす: その番の k と同じときだけ
  assert.equal(G.apply(b, { p: -1, t: 'skip', k: b.k - 1 }), null, '消しゴム落とし（順番）: 古い番の飛ばしは弾く');
  const c = G.apply(b, { p: -1, t: 'skip', k: b.k });
  assert.deepEqual([c.cur, c.lap, c.t], [2, 0, b.t], '消しゴム落とし（順番）: 飛ばすと次の人へ（時計はそのまま）');
  const d = G.apply(c, { p: -1, t: 'skip', k: c.k });
  assert.deepEqual([d.cur, d.lap], [0, 1], '消しゴム落とし（順番）: 回の最初の人へ戻ったら周が進む');
}
{
  const T = { turn: 'on' };
  const skip = (x) => G.apply(x, { p: -1, t: 'skip', k: x.k });
  const settle = (x) => { while (x.phase === 'play' && x.roll) x = adv(x, advTarget(x)); return x; };
  // だれもはじかなくても、周が進んで机が狭くなり、回が終わる（3人の始めの並びは 5周目に全員が同時に落ちる）
  let s = started(3, 5, T);
  while (s.phase === 'play') s = skip(s);
  assert.equal(s.phase, 'show', '消しゴム落とし（順番）: だれもはじかなくても、机が狭くなって回が終わる');
  assert.equal(s.lap, 4, '消しゴム落とし（順番）: 3人の始めの並びは5周目（半分の机）で落ちる');
  assert.ok(s.e.every((e) => !e.alive) && s.place.every((v) => v === 1), '消しゴム落とし（順番）: 同時に落ちたら同じ順位');
  // 机のまん中近くにいても、8周目に入ると机がなくなって全員落ちる
  {
    let w = started(2, 5, T);
    w.e[0].x = W / 2; w.e[0].y = H / 2; w.e[1].x = W / 2; w.e[1].y = H / 2 + 2 * R + 10;
    while (w.phase === 'play') w = skip(w);
    assert.deepEqual([w.lap, w.place], [LAP_END, [1, 1]], '消しゴム落とし（順番）: 8周目に入るときに机がなくなる');
  }
  // 2回戦は席1 から
  s = go(G.apply(s, { p: -1, t: 'next', rd: 0 }));
  assert.deepEqual([s.rd, s.cur, s.st0, s.lap, s.roll, s.shot], [1, 1, 1, 0, false, 0], '消しゴム落とし（順番）: 2回戦は席1 から・周と数は戻る');
  // 机は周で狭くなる
  assert.deepEqual([deskLap(0), deskLap(1)], [[W / 2, H / 2], [W / 2, H / 2]], '消しゴム落とし（順番）: はじめの2周は広いまま');
  assert.deepEqual(deskLap(4), [W / 4, H / 4], '消しゴム落とし（順番）: 5周目で半分');
  assert.deepEqual(deskLap(LAP_END), [0, 0], '消しゴム落とし（順番）: 8周目でなくなる');
  // 落ちた人は番を飛ばす（席1 を机の外へはじいて落とす）
  let u = started(3, 5, T);
  u = skip(u); // 席1 の番（左上）。左へいっぱいにはじくと自分が落ちる
  u = settle(flick(u, 1, 0, -MAXV, 0));
  assert.ok(!u.e[1].alive && !u.roll && u.phase === 'play', '消しゴム落とし（順番）: 自分ではじいて落ちることもある');
  assert.equal(u.cur, 2, '消しゴム落とし（順番）: 次の人へ');
  u = skip(u);
  assert.deepEqual([u.cur, u.lap], [0, 1], '消しゴム落とし（順番）: 回の最初の人で周が進む');
  u = skip(u);
  assert.equal(u.cur, 2, '消しゴム落とし（順番）: 落ちた人の番は飛ばす');
  // 回の最初の人が落ちていても、その席をまたいだら周が進む（3人で席0 を落とし、席1・2 だけで回す）
  let x = started(3, 5, T);
  x = settle(flick(x, 0, 0, 0, MAXV)); // 席0（下）が下へ落ちる
  assert.ok(!x.e[0].alive && x.cur === 1, '消しゴム落とし（順番）: 席0 が落ちて席1 の番');
  x = skip(skip(x));
  assert.deepEqual([x.cur, x.lap], [1, 1], '消しゴム落とし（順番）: 落ちた最初の人の席をまたいでも周が進む');
  // 周が進んで机が狭くなったら、ふちより外の消しゴムが落ちる（2人は上下にいて、半分の机になる5周目に入るとき2人とも落ちる）
  let v = started(2, 5, T);
  for (let i = 0; i < 2 * 4 - 1; i++) v = skip(v);
  assert.deepEqual([v.phase, v.lap, v.e.every((e) => e.alive)], ['play', 3, true], '消しゴム落とし（順番）: 4周目（2/3 の机）ではまだ残る');
  v = skip(v);
  assert.deepEqual([v.phase, v.lap, v.place], ['show', 4, [1, 1]], '消しゴム落とし（順番）: 番が替わって5周目に入った瞬間に落ちる');
}
// 順番: 画面の時計は、はじいた局面を初めて見たときから数え直す
{
  let now = 1000;
  const keep = clockSrc.now;
  clockSrc.now = () => now;
  try {
    const s = started(2, 21, { turn: 'on' });
    assert.equal(nowTick(s), 0, '消しゴム落とし（順番）: 狙っている間は局面の時計');
    now += 5000;
    assert.equal(nowTick(s), 0, '消しゴム落とし（順番）: 狙っている間は時計が進まない');
    const a = flick(s, 0, 0, 0, -20);
    assert.equal(nowTick(a), 0, '消しゴム落とし（順番）: はじいた局面を見たときから数える');
    now += 10 * TICK;
    assert.equal(nowTick(a), 10, '消しゴム落とし（順番）: 転がっている間は進む');
    const b = adv(a, advTarget(a));
    now += 3000;
    assert.equal(nowTick(b), b.t, '消しゴム落とし（順番）: 止まったらまた止まる');
    const c = flick(b, 1, 0, 0, 20);
    assert.equal(nowTick(c), c.t, '消しゴム落とし（順番）: 次のはじきも、見たときから数え直す');
  } finally { clockSrc.now = keep; }
}
// 順番: CPU どうしの対局
{
  const games = QUICK ? 4 : 15;
  let laps = 0;
  let rounds = 0;
  let deskEnds = 0;
  for (let g = 0; g < games; g++) {
    const n = 2 + (g % 5);
    const { s, stat } = cpuGame(n, 300 + g, { turn: 'on' });
    assert.equal(s.phase, 'end', '消しゴム落とし（順番）: CPU どうしで最後まで進む');
    assert.equal(stat.rejected, 0, '消しゴム落とし（順番）: CPU の手はいつも通る');
    rounds += stat.rounds.length;
    deskEnds += stat.deskEnds;
    laps += stat.laps;
  }
  if (STATS) console.log(`順番にはじく: 回 ${rounds}・机がなくなって終わった回 ${deskEnds}・終わったときの周の平均 ${(laps / rounds + 1).toFixed(1)}`);
  assert.ok(deskEnds < rounds / 2, '消しゴム落とし（順番）: CPU どうしでも、たいていは机がなくなる前に決まる');
}

console.log('keshigomu-logic OK');
