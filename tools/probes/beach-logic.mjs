// ビーチフラッグス（2026-12-15）の、画面に頼らない部分の確認（node tools/probes/beach-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   笛の時刻・旗と並ぶ位置・飛びこみの受け付け（何回目か・時刻・同じ旗・持っている間）・速い手があとから届いたらはじき出す・同着・締め切り（抜ける・やり直し・回数）・
//   順位・同じ手の一覧から同じ局面・CPU どうしで最後まで（両方の形）・CPU の飛びこみの時刻が道と合う。QUICK=1 では対局の数を減らす。
import assert from 'node:assert/strict';
import { GAMES, seatPoints } from '../../app/js/games/index.js';
import { timing, layout, flagCount, runnersOf, introOf, planPos, cpuPlans, MIN_MS, LIMIT, FULL_WAIT, RUN, RISE_MS, START_Y } from '../../app/js/games/beach.js';

const G = GAMES.beach;
const QUICK = !!process.env.QUICK;
const grab = (s, p, f, ms, r = s.r) => G.apply(s, { p, t: 'grab', r, f, ms });
const close = (s) => G.apply(s, { p: -1, t: 'close', r: s.r });

// 笛の時刻と並び
for (let seed = 0; seed < 30; seed++) {
  const s = G.init(5, seed);
  const t = timing(s);
  assert.ok(t.wait >= 2000 && t.wait <= 4500, 'ビーチ: 笛はうつぶせから2〜4.5秒');
  assert.equal(t.intro, introOf(1));
  assert.deepEqual(timing(s), t, 'ビーチ: 同じ種と回なら同じ笛の時刻');
  const L = layout(s);
  assert.equal(L.flags.length, 4, 'ビーチ: 旗は人数より1本少ない');
  assert.deepEqual(layout(G.init(5, seed)), L, 'ビーチ: 同じ種なら同じ旗と並び');
  assert.equal(Object.keys(L.lanes).length, 5);
  assert.equal(new Set(Object.values(L.lanes).map((q) => q.x.toFixed(4))).size, 5, 'ビーチ: 並ぶ位置が重ならない');
  for (const fl of L.flags) assert.ok(fl.x > 0.05 && fl.x < 0.95 && fl.y >= 0.16 && fl.y <= 0.34, 'ビーチ: 旗は奥の帯の中');
  for (const q of Object.values(L.lanes)) assert.equal(q.y, START_Y);
}
assert.notDeepEqual(layout(G.init(5, 3)).flags, layout({ ...G.init(5, 3), r: 2 }).flags, 'ビーチ: 回ごとに旗の位置が変わる');
assert.equal(flagCount(G.init(2, 1)), 1, 'ビーチ: 2人なら旗1本');

// 飛びこみの受け付け
{
  let s = G.init(4, 7); // 旗3本
  assert.equal(grab(s, 0, 0, 2000, 2), null, 'ビーチ: 別の回の手は弾く');
  assert.equal(grab(s, 0, 0, MIN_MS - 1), null, 'ビーチ: 笛から速すぎる飛びこみは弾く');
  assert.equal(grab(s, 0, 0, LIMIT + 1), null, 'ビーチ: 締め切りのあとは弾く');
  assert.equal(grab(s, 0, 3, 2000), null, 'ビーチ: 無い旗は弾く');
  assert.equal(grab(s, 9, 0, 2000), null, 'ビーチ: 無い席は弾く');
  s = grab(s, 0, 0, 2000);
  assert.deepEqual(s.own[0], { p: 0, ms: 2000 }, 'ビーチ: 最初に飛びこんだ人の旗');
  assert.equal(grab(s, 0, 0, 2000), null, 'ビーチ: 同じ手が2回届いたら2回目は弾く');
  assert.equal(grab(s, 0, 1, 2500), null, 'ビーチ: 旗を持っている間はほかの旗へ飛びこめない');
  const late = grab(s, 1, 0, 2300);
  assert.deepEqual([late.own[0], late.tried[1]], [{ p: 0, ms: 2000 }, [[0, 2300]]], 'ビーチ: 遅く着いた人は取れない（飛びこんだ記録は残る）');
  assert.equal(grab(late, 1, 0, 2600), null, 'ビーチ: 同じ回に同じ旗へは1回だけ');
  s = grab(s, 1, 0, 1900);
  assert.deepEqual(s.own[0], { p: 1, ms: 1900 }, 'ビーチ: 後から届いても速い手のもの（先に取っていた人ははじき出される）');
  assert.ok(G.canAct(s, 0), 'ビーチ: はじき出された人はまた走れる');
  assert.equal(grab(s, 0, 1, 1950), null, 'ビーチ: 飛びこみは前の飛びこみより後の時刻だけ');
  s = grab(s, 0, 1, 2600);
  assert.equal(s.own[1].p, 0, 'ビーチ: はじき出された人はほかの旗を取れる');
  // 同着は届いた順によらず席の番号の小さい人
  const t0 = G.init(3, 5);
  assert.deepEqual([grab(grab(t0, 2, 0, 1800), 1, 0, 1800).own[0].p, grab(grab(t0, 1, 0, 1800), 2, 0, 1800).own[0].p], [1, 1], 'ビーチ: 同じ ms なら席の番号の小さい人');
  // 締め切りの決め方
  assert.equal(G.referee(s).key, 'close1', 'ビーチ: 旗が残っているうちはふつうの締め切り');
  s = grab(s, 2, 2, 3000);
  assert.deepEqual([G.referee(s).key, G.referee(s).ms], ['full1:1,0,2', FULL_WAIT], 'ビーチ: 旗が全部取られたら少し待って締める');
  s = close(s);
  assert.deepEqual([s.last.out, s.alive, s.r, s.own.length], [[3], [true, true, true, false], 2, 2], 'ビーチ: 取れなかった人が抜け、旗が1本減る');
  assert.ok(s.tried.every((t) => t.length === 0) && s.own.every((x) => x === null), 'ビーチ: 次の回は旗も飛びこみも空');
  assert.equal(grab(s, 3, 0, 2000), null, 'ビーチ: 抜けた人は飛びこめない');
  s = close(s);
  assert.ok(s.last.redo && s.alive.filter(Boolean).length === 3 && s.r === 3, 'ビーチ: だれも取れなかった回はやり直し');
  s = grab(s, 2, 0, 2000);
  s = close(s); // 0 と 1 が抜ける
  assert.deepEqual([s.phase, G.result(s).winners, G.result(s).place], ['end', [2], [2, 2, 1, 4]], 'ビーチ: 最後の1人の勝ち・抜けた回の遅い順に下');
  assert.deepEqual(seatPoints(G.result(s), 4), [1, 1, 3, 0], 'ビーチ: 成績表の順位で点');
}

// 回数で勝負
{
  let s = G.init(3, 4, { rules: { mode: 'count', rounds: '3' } });
  assert.equal(s.rounds, 3);
  s = grab(s, 0, 0, 2000); s = grab(s, 1, 1, 2100); s = close(s);
  assert.deepEqual([s.pts, s.alive, s.own.length], [[1, 1, 0], [true, true, true], 2], 'ビーチ: 回数の形では抜けずに、取った旗が点になる');
  s = grab(s, 2, 0, 2000); s = close(s);
  s = grab(s, 2, 1, 2000); s = grab(s, 0, 0, 2400); s = close(s);
  assert.equal(s.phase, 'end', 'ビーチ: 決めた回数で終わる');
  assert.deepEqual([s.pts, G.result(s).winners, G.result(s).place], [[2, 1, 2], [0, 2], [1, 3, 1]], 'ビーチ: 取った旗の多い人の勝ち（並んだら同点）');
  assert.deepEqual(G.init(3, 4, { rules: { mode: 'count', rounds: '9' } }).rounds, 5, 'ビーチ: 知らない回数は5回');
}
assert.equal(G.init(3, 4, { rules: { rounds: '3' } }).rounds, undefined, 'ビーチ: 抜ける形では回数を持たない');

// 同じ手の一覧から同じ局面（手の順を入れ替えても、速さで決まる所は同じ）
{
  const moves = [[0, 0, 2000], [1, 0, 1900], [2, 1, 2500], [0, 2, 3000], [3, 2, 2900], [0, 1, 3500]];
  const run = (ms) => ms.reduce((s, [p, f, t]) => grab(s, p, f, t) ?? s, G.init(4, 9));
  assert.deepEqual(run(moves), run(moves), 'ビーチ: 同じ手の一覧から同じ局面');
  const a = run(moves); const b = run([moves[1], moves[0], moves[2], moves[4], moves[3], moves[5]]);
  assert.deepEqual(a.own, b.own, 'ビーチ: 届いた順が入れ替わっても、旗の持ち主は速さで決まる');
}

// CPU どうしで最後まで（時計を進めて、ホストと同じく referee と cpu を回す）
function runCpus(n, seed, rules, stepMs = 50, guardMax = 40000) {
  const realNow = performance.now.bind(performance);
  let fake = 1e6 + seed * 1e5;
  performance.now = () => fake;
  try {
    let st = G.init(n, seed, { rules });
    let rk = null, rAt = 0, grabs = 0;
    const seen = [];
    for (let guard = 0; guard < guardMax && !G.result(st); guard++) {
      fake += stepMs;
      for (let p = 0; p < n; p++) {
        if (!G.canAct(st, p)) continue;
        const m = G.cpu(st, p);
        if (!m) continue;
        const nx = G.apply(st, { ...m, p });
        if (nx) { st = nx; grabs += 1; seen.push({ p, m, pl: cpuPlans.get(`${st.seed}:${m.r}:${p}`) }); }
      }
      const r = G.referee?.(st);
      if (r && r.key !== rk) { rk = r.key; rAt = fake; }
      if (r && fake - rAt >= r.ms) st = G.apply(st, { ...r.move, p: -1 }) ?? st;
    }
    return { st, grabs, seen };
  } finally {
    performance.now = realNow;
  }
}
for (let seed = 0; seed < (QUICK ? 3 : 8); seed++) {
  const { st, grabs, seen } = runCpus(6, seed, {});
  assert.ok(G.result(st) && G.result(st).winners.length === 1, `ビーチ: CPU どうしで最後まで（種 ${seed}）`);
  assert.ok(grabs >= 5, 'ビーチ: CPU が旗に飛びこむ');
  for (const { m, pl } of seen) {
    assert.ok(m.ms >= RISE_MS + 330, 'ビーチ: CPU は起き上がってから走る');
    // 飛びこんだ時刻には、道の上で旗に着いている
    const q = planPos(pl, m.ms);
    assert.equal(q.st, 2, 'ビーチ: CPU は旗に着いてから飛びこむ');
    assert.ok(Math.hypot(q.x - pl.x1, q.y - pl.y1) < 1e-6);
  }
  const c = runCpus(4, seed + 1000, { mode: 'count', rounds: '3' }); // 種を変える（同じ種だと、CPU の道の覚え cpuPlans が上の6人の対局のまま使われ、4人の旗の並びと合わない。種 7002 で旗が5本しか取られなかった）
  assert.ok(G.result(c.st) && c.st.r === 3 && c.st.pts.reduce((a, b) => a + b, 0) >= 6, `ビーチ: 回数の形でも CPU どうしで最後まで（種 ${seed}）`);
}
// CPU の速さの目安: 着くまでの時間は 反応＋起き上がり＋距離/速さ。いちばん近い旗でも2秒はかかる
{
  const { seen } = runCpus(3, 11, {});
  assert.ok(seen.every(({ m }) => m.ms > 1500), 'ビーチ: CPU が旗に着くのは1.5秒より後');
  assert.ok(RUN > 0.3 && RUN < 0.6);
}
assert.equal(runnersOf(G.init(4, 1)).length, 4);
console.log('beach OK');
