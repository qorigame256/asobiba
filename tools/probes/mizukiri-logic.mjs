// 水切り（2026-12-17）の、画面に頼らない部分の確認（node tools/probes/mizukiri-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   葉っぱと岩の並び・投げる向きと強さ・押す瞬間のずれ・1回の跳ねで2回押す・連打・深く入って沈む・葉っぱのおまけ・岩で止まる・流れてくる位置・
//   手の受け付け・回数は受け取った側が数え直す・投げる回数の形・同じ手の一覧から同じ局面・CPU の1投と腕前。QUICK=1 では投げる数を減らす。
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { simulate, layoutOf, launchOf, firstArc, kOf, cpuThrow, roundsOf, driftX, LATE, THROW_MS, STEEP, ROCK_W, LEAF_W, PULL_MIN } from '../../app/js/games/mizukiri.js';

const G = GAMES.mizukiri;
const QUICK = !!process.env.QUICK;
const NONE = { leaves: [], rocks: [] };
const impacts = (sim) => sim.ev.filter((e) => e.kind !== 'rock');
// 着水ごとに ofs ms ずれて押す（押し方が決まるたびに計算し直す）
function pressAll(th, lay, ofs = 0) {
  th.k = [];
  for (let i = 0; i < 40; i++) {
    const imp = impacts(simulate(th, lay));
    if (i >= imp.length) break;
    th.k.push(Math.round(imp[i].t * 1000 + ofs));
  }
  return simulate(th, lay);
}
const GOOD = { x: -320, y: 80, at: 3000 };

// 並び
for (let seed = 0; seed < 40; seed++) {
  const L = layoutOf(seed, 1);
  assert.deepEqual(layoutOf(seed, 1), L, '水切り: 同じ種と投目なら同じ葉っぱと岩');
  assert.equal(L.rocks.length, 2, '水切り: 岩は2つ');
  assert.ok(L.leaves.length >= 2, '水切り: 葉っぱが2枚以上');
  for (const r of L.rocks) assert.ok(r >= 24 && r <= 66, '水切り: 岩は 24〜66m');
  for (const l of L.leaves) assert.ok(L.rocks.every((r) => Math.abs(r - l) >= 2.5), '水切り: 葉っぱは岩から離す');
}
assert.notDeepEqual(layoutOf(5, 0), layoutOf(5, 1), '水切り: 投目ごとに並びが変わる');

// 投げる向きと強さ
assert.equal(launchOf(-PULL_MIN + 1, 0), null, '水切り: ほんの少しの引きでは投げない');
assert.equal(launchOf(200, 0), null, '水切り: 前へ飛ばない向きでは投げない');
assert.ok(launchOf(-300, 0).vx > launchOf(-120, 0).vx, '水切り: 長く引くほど速い');
assert.ok(launchOf(-300, 100).vy > 0 && launchOf(-300, -100).vy < 0, '水切り: 下へ引くほど上向き');

// 押す瞬間
assert.equal(kOf(0), 0.93);
assert.equal(kOf(null), 0.7);
assert.ok(kOf(30) > kOf(100) && kOf(100) > kOf(200), '水切り: ずれが大きいほど勢いが落ちる');
{
  const none = simulate({ ...GOOD, k: [] }, NONE);
  const just = pressAll({ ...GOOD }, NONE, 0);
  const off = pressAll({ ...GOOD }, NONE, 90);
  assert.ok(just.n > off.n && off.n > none.n, '水切り: 当たる瞬間に押すほどよく跳ねる');
  assert.ok(just.ev.filter((e) => e.kind === 'skip').every((e) => e.d === 0), '水切り: ぴったり押した着水のずれは0');
  // 着水のすぐあと（LATE ms まで）に押しても数える
  const late = pressAll({ ...GOOD }, NONE, LATE - 5);
  assert.ok(late.ev[0].d === LATE - 5, '水切り: 着水の少しあとに押しても数える');
  // 1回の跳ねで2回押したら、押さなかったのと同じ
  const th = { ...GOOD, k: [] };
  const t1 = Math.round(impacts(simulate(th, NONE))[0].t * 1000);
  const once = simulate({ ...GOOD, k: [t1] }, NONE);
  const twice = simulate({ ...GOOD, k: [t1 - 200, t1] }, NONE);
  assert.equal(once.ev[0].d, 0);
  assert.equal(twice.ev[0].d, null, '水切り: 1回の跳ねで2回押したら数えない');
  assert.ok(twice.ev[0].twice, '水切り: 2回押したことを覚える');
  // 連打（30ms ごと）は、押さなかったより得をしない
  const spam = [];
  for (let t = 30; t < 12000; t += 30) spam.push(t);
  assert.ok(simulate({ ...GOOD, k: spam }, NONE).n <= none.n, '水切り: 連打しても得をしない');
}

// 深く入ると沈む・入る角度
{
  const steep = simulate({ x: -200, y: 300, at: 0, k: [] }, NONE);
  assert.ok(firstArc(launchOf(-200, 300)).r >= STEEP);
  assert.equal(steep.why, 'steep', '水切り: 深く入ると1回目で沈む');
  assert.equal(steep.n, 0, '水切り: 深く入って沈んだら0回');
  const flat = pressAll({ x: -320, y: 0, at: 0 }, NONE, 0);
  const best = pressAll({ x: -320, y: 80, at: 0 }, NONE, 0);
  assert.ok(best.n > flat.n, '水切り: 強く平らに投げるより、少し上向きの方がよく跳ねる');
}

// 葉っぱと岩（着水した所で見る）・流れてくる位置
{
  const base = pressAll({ ...GOOD }, NONE, 0);
  const e = base.ev[3];
  const atS = GOOD.at / 1000;
  const leafX = e.x + DRIFT_OF(e.t + atS); // 着水の時刻にちょうど着水点に来る葉っぱの、始まった時刻の位置
  const leafSim = pressAll({ ...GOOD }, { leaves: [leafX], rocks: [] }, 0);
  assert.equal(leafSim.n, base.n + 1, '水切り: 葉っぱの上に跳ねると1回おまけ');
  assert.equal(leafSim.ev[3].leaf, 0);
  // 同じ葉っぱは1回だけ（終わり近くの小さい跳ねで、続けて2回同じ葉っぱの上に落ちても、おまけは1回）
  const sk = base.ev.filter((x) => x.kind === 'skip');
  const at0 = (x) => x.x + DRIFT_OF(x.t + atS);
  const i2 = sk.findIndex((x, i) => i + 1 < sk.length && Math.abs(at0(x) - at0(sk[i + 1])) < 2 * LEAF_W - 0.1);
  assert.ok(i2 >= 0, '前提: 同じ葉っぱに2回落ちる並びがある');
  const twoSim = pressAll({ ...GOOD }, { leaves: [(at0(sk[i2]) + at0(sk[i2 + 1])) / 2], rocks: [] }, 0);
  assert.equal(twoSim.n, base.n + 1, '水切り: 同じ葉っぱのおまけは1回');
  // 流れてくる: 離す時刻がずれると、同じ投げ方でも葉っぱに当たらない
  const later = pressAll({ ...GOOD, at: GOOD.at + 4000 }, { leaves: [leafX], rocks: [] }, 0);
  assert.equal(later.n, base.n, '水切り: 葉っぱは流れてくる（離す時刻で位置が変わる）');
  assert.ok(Math.abs(driftX(leafX, atS + e.t) - e.x) < 1e-9);
  // 岩の上に落ちたら止まる（その着水は数えない）
  const rockSim = pressAll({ ...GOOD }, { leaves: [], rocks: [leafX] }, 0);
  assert.equal(rockSim.why, 'rock', '水切り: 岩の上に落ちたら止まる');
  assert.equal(rockSim.n, 3, '水切り: 岩に落ちた着水は数えない');
  // 岩の幅の少し外なら止まらない
  const miss = pressAll({ ...GOOD }, { leaves: [], rocks: [leafX + ROCK_W + 0.3] }, 0);
  assert.ok(miss.ev[3].kind === 'skip', '水切り: 岩の幅の外なら跳ねる');
  assert.ok(LEAF_W > 0);
}
function DRIFT_OF(T) { return driftX(0, 0) - driftX(0, T); }

// 手の受け付け
{
  let s = G.init(3, 11);
  s = G.apply(s, { p: -1, t: 'next' });
  assert.equal(s.phase, 'open');
  const th = cpuThrow(layoutOf(11, 0), mulberry(5));
  const mv = (p, extra = {}) => ({ p, t: 'throw', q: 0, x: th.x, y: th.y, at: th.at, k: th.k, ...extra });
  assert.equal(G.apply(s, mv(0, { q: 1 })), null, '水切り: 別の投目の手は弾く');
  assert.equal(G.apply(s, mv(0, { at: THROW_MS + 1 })), null, '水切り: 投げられる時間のあとの手は弾く');
  assert.equal(G.apply(s, mv(0, { k: [500, 300] })), null, '水切り: 押した時刻が並んでいない手は弾く');
  assert.equal(G.apply(s, mv(0, { k: Array.from({ length: 61 }, (_, i) => i * 10) })), null, '水切り: 押した数が多すぎる手は弾く');
  assert.equal(G.apply(s, mv(0, { x: -10, y: 0 })), null, '水切り: 投げない引き方の手は弾く');
  assert.equal(G.apply(s, mv(5)), null, '水切り: 無い席は弾く');
  const s1 = G.apply(s, mv(0, { n: 99 }));
  const n = simulate(th, layoutOf(11, 0)).n;
  assert.equal(s1.res[0].n, n, '水切り: 跳ねた回数は受け取った側が数え直す');
  assert.equal(s1.total[0], n);
  assert.equal(G.apply(s1, mv(0)), null, '水切り: 1投目を2回は投げられない');
  assert.equal(G.referee(s1).ms > 2000, true);
  let s2 = G.apply(G.apply(s1, mv(1)), mv(2));
  assert.equal(G.referee(s2).key, 'all0', '水切り: 全員投げたら少し待って締める');
  s2 = G.apply(s2, { p: -1, t: 'close' });
  assert.equal(s2.phase, 'shown');
  assert.equal(s2.log.length, 1);
  // まだ投げていない人でも、締めたあとは弾く
  const s3 = G.apply(G.apply(s1, mv(1)), { p: -1, t: 'close' });
  assert.equal(s3.res[2], null);
  assert.equal(G.apply(s3, mv(2)), null, '水切り: 締めたあとの手は弾く');
}

// 投げる回数・順位・同じ手の一覧から同じ局面（CPU どうしで最後まで）
for (const [rounds, want] of [[1, 1], [3, 3], [5, 5], [undefined, 3], [4, 3]]) {
  assert.equal(roundsOf({ rounds }), want);
  const n = 4;
  const moves = [];
  let s = G.init(n, 77, { rules: rounds === undefined ? {} : { rounds } });
  const rnd = mulberry(rounds ?? 9);
  const step = (m) => { moves.push(m); const r = G.apply(s, m); assert.ok(r, '水切り: CPU どうしの手が通る ' + JSON.stringify(m).slice(0, 80)); s = r; };
  step({ p: -1, t: 'next' });
  let throws = 0;
  while (s.phase !== 'end') {
    if (s.phase === 'open') {
      for (let p = 0; p < n; p++) {
        if (p === 3 && s.q === 0) continue; // 投げない人もいる
        const th = cpuThrow(layoutOf(s.seed, s.q), rnd);
        step({ p, t: 'throw', q: s.q, x: th.x, y: th.y, at: th.at, k: th.k });
        throws++;
      }
      step({ p: -1, t: 'close' });
    } else step({ p: -1, t: 'next' });
  }
  assert.equal(s.log.length, want, '水切り: 決めた回数を投げて終わる');
  assert.equal(throws, want * n - 1);
  assert.equal(s.log[0][3], null);
  const res = G.result(s);
  const top = Math.max(...s.total);
  assert.deepEqual(res.winners, s.total.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0), '水切り: 合計がいちばん多い人の勝ち');
  // 同じ手の一覧から同じ局面
  let r = G.init(n, 77, { rules: rounds === undefined ? {} : { rounds } });
  for (const m of moves) r = G.apply(r, m);
  assert.equal(JSON.stringify(r), JSON.stringify(s), '水切り: 同じ手の一覧から同じ局面');
}

// CPU の1投と腕前（弱め: 押さない人よりは跳ね、ぴったり押す人よりは跳ねない）
{
  const N = QUICK ? 300 : 1500;
  const rnd = mulberry(123);
  let sum = 0, rock = 0, maxEnd = 0;
  for (let i = 0; i < N; i++) {
    const lay = layoutOf(i, i % 5);
    const c = cpuThrow(lay, rnd);
    assert.deepEqual(simulate(c, lay), c.sim);
    assert.ok(c.k.every((v, j) => j === 0 || v > c.k[j - 1]), '水切り: CPU の押した時刻は並んでいる');
    assert.ok(c.at >= 1500 && c.at <= 5000, '水切り: CPU は始まってから 1.5〜5秒で投げる');
    sum += c.sim.n; if (c.sim.why === 'rock') rock++; maxEnd = Math.max(maxEnd, c.sim.end);
  }
  const avg = sum / N;
  assert.ok(avg > 6.5 && avg < 12.5, '水切り: CPU の1投はおよそ 6.5〜12.5回');
  assert.ok(THROW_MS / 1000 + maxEnd + 1 < 28, '水切り: いちばん長く飛ぶ石も締め切りに間に合う');
  console.log(`  水切り: CPU の1投 平均 ${avg.toFixed(2)}回・岩で止まる ${(rock / N * 100).toFixed(1)}%・いちばん長く飛んだ ${maxEnd.toFixed(1)}秒`);
}

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
console.log('mizukiri-logic OK');
