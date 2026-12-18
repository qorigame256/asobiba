// ストラックアウト（2026-12-18）の、画面に頼らない部分の確認（node tools/probes/strike-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   引いた量 → 届く所・届く所 → 引く量・板の当たり・抜けた所のすり抜け・枠・2枚抜き・的の外・手の受け付け（何球目・投げ終え・パーフェクト）・
//   当たりは受け取った側が数え直す・球の数の形・同じ手の一覧から同じ局面・進行（締め切り）・CPU の腕前。
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { aimOf, pullFor, hitAt, shotOf, panelRect, cpuThrow, countOut, ballsOf, C, B, HALF, OUTER, DB, PULL_MIN, PULL_MAX } from '../../app/js/games/strike.js';
import { mulberry32 } from '../../app/js/games/util.js';

const G = GAMES.strike;
const QUICK = !!process.env.QUICK;
const NONE = Array(9).fill(0);
const center = (i) => { const r = panelRect(i); return [(r.l + r.r) / 2, (r.t + r.b) / 2]; };

// 引いた量 → 届く所
assert.equal(aimOf(PULL_MIN - 1, 0), null, 'ストラックアウト: ほんの少しの引きでは投げない');
assert.equal(aimOf(0, -200), null, 'ストラックアウト: 上へ引いても投げない');
assert.ok(aimOf(0, 300).Y > aimOf(0, 150).Y, 'ストラックアウト: 長く引くほど高い');
assert.ok(aimOf(-100, 250).X > 0 && aimOf(100, 250).X < 0, 'ストラックアウト: 左へ引くと右へ・右へ引くと左へ');
assert.ok(aimOf(0, PULL_MAX + 200).Y > OUTER, 'ストラックアウト: いっぱいに引くと的の上を越える');
assert.ok(aimOf(0, PULL_MIN + 1).Y < -OUTER, 'ストラックアウト: 短すぎると届かない');
// 届く所 → 引く量 → 同じ板（CPU と確かめに使う）
for (let i = 0; i < 9; i++) {
  const [X, Y] = center(i);
  const p = pullFor(X, Y);
  const sh = shotOf(p.x, p.y, NONE);
  assert.equal(sh.kind, 'hit', `ストラックアウト: ${i + 1}番の真ん中を狙うと当たる`);
  assert.deepEqual(sh.hits, [i], `ストラックアウト: ${i + 1}番が抜ける`);
  assert.ok(Math.abs(sh.X - X) <= 3 && Math.abs(sh.Y - Y) <= 3, 'ストラックアウト: 狙った所へ届く');
}

// 当たり
assert.deepEqual(hitAt(...center(0), NONE), { kind: 'hit', hits: [0] }, 'ストラックアウト: 左上は1番');
assert.deepEqual(hitAt(...center(8), NONE), { kind: 'hit', hits: [8] }, 'ストラックアウト: 右下は9番');
const out0 = NONE.slice(); out0[4] = 1;
assert.equal(hitAt(...center(4), out0).kind, 'hole', 'ストラックアウト: 抜けた所はすり抜ける');
const vMid = -HALF + C + B / 2; // 1番と2番の間の枠のまん中（x）
const rowY = center(0)[1];
assert.deepEqual(hitAt(vMid, rowY, NONE), { kind: 'double', hits: [0, 1] }, 'ストラックアウト: 縦の枠のまん中で2枚抜き');
assert.equal(hitAt(vMid + DB + 1, rowY, NONE).kind, 'frame', 'ストラックアウト: 枠のまん中から外れると跳ね返る');
const out1 = NONE.slice(); out1[1] = 1;
assert.equal(hitAt(vMid, rowY, out1).kind, 'frame', 'ストラックアウト: 片方が抜けていたら2枚抜きにならない');
const hMid = HALF - C - B / 2; // 1番と4番の間の枠のまん中（y）
assert.deepEqual(hitAt(center(0)[0], hMid, NONE), { kind: 'double', hits: [0, 3] }, 'ストラックアウト: 横の枠のまん中で2枚抜き');
assert.equal(hitAt(vMid, hMid, NONE).kind, 'frame', 'ストラックアウト: 枠の交わる所は跳ね返る');
assert.equal(hitAt(HALF + 5, 0, NONE).kind, 'frame', 'ストラックアウト: まわりの枠');
assert.equal(hitAt(0, OUTER + 1, NONE).kind, 'high', 'ストラックアウト: 上の外');
assert.equal(hitAt(0, -OUTER - 1, NONE).kind, 'low', 'ストラックアウト: 下の外');
assert.equal(hitAt(OUTER + 1, 0, NONE).kind, 'wide', 'ストラックアウト: 横の外');

// 局面と手
const go = (s, m) => { const t = G.apply(s, m); assert.ok(t, 'ストラックアウト: 受け付けるはずの手 ' + JSON.stringify(m)); return t; };
let s = G.init(2, 7, { rules: {} });
assert.equal(ballsOf(s.rules), 12, 'ストラックアウト: 球は最初12');
assert.equal(G.apply(s, { p: 0, t: 'throw', b: 0, ...pullFor(...center(0)) }), null, 'ストラックアウト: 始まる前は投げられない');
s = go(s, { p: -1, t: 'next' });
assert.equal(s.phase, 'play');
const t1 = { p: 0, t: 'throw', b: 0, ...pullFor(...center(0)) };
s = go(s, t1);
assert.equal(countOut(s.out[0]), 1, 'ストラックアウト: 1枚抜けた');
assert.equal(G.apply(s, t1), null, 'ストラックアウト: 同じ球が2回届いても2回目は弾く');
assert.equal(G.apply(s, { ...t1, b: 2 }), null, 'ストラックアウト: 何球目が飛んだ手は弾く');
assert.equal(G.apply(s, { ...t1, b: 1, p: 2 }), null, 'ストラックアウト: いない席は弾く');
assert.equal(G.apply(s, { p: 1, t: 'throw', b: 0, x: 0, y: -100 }), null, 'ストラックアウト: 投げにならない手は弾く');
// 当たりは受け取った側が数え直す（手に当たりを入れても見ない）
const s2 = go(s, { p: 1, t: 'throw', b: 0, ...pullFor(0, OUTER + 80), hits: [0, 1, 2] });
assert.equal(countOut(s2.out[1]), 0, 'ストラックアウト: 手の中の当たりは使わない');
assert.equal(s2.shots[1][0].k, 'high');
// パーフェクトで上がり
let sp = go(G.init(1, 3, { rules: { rounds: 9 } }), { p: -1, t: 'next' });
for (let i = 0; i < 9; i++) sp = go(sp, { p: 0, t: 'throw', b: i, ...pullFor(...center(i)) });
assert.equal(countOut(sp.out[0]), 9, 'ストラックアウト: 9枚抜ける');
assert.equal(G.canAct(sp, 0), false, 'ストラックアウト: パーフェクトのあとは投げられない');
assert.equal(G.referee(sp).move.t, 'close', 'ストラックアウト: 全員終わったら締める');
const end = go(sp, { p: -1, t: 'close' });
assert.deepEqual(G.result(end).scores, [9]);
// 球を投げ終えると投げられない
let sb = go(G.init(2, 4, { rules: { rounds: 9 } }), { p: -1, t: 'next' });
for (let i = 0; i < 9; i++) sb = go(sb, { p: 1, t: 'throw', b: i, ...pullFor(0, OUTER + 50) });
assert.equal(G.apply(sb, { p: 1, t: 'throw', b: 9, ...pullFor(0, 0) }), null, 'ストラックアウト: 球の数より多くは投げられない');
assert.equal(G.referee(sb).key, 'play', 'ストラックアウト: まだ投げている人がいれば締めない');
const sbEnd = go(sb, { p: -1, t: 'close' });
assert.deepEqual(G.result(sbEnd).winners, [0, 1], 'ストラックアウト: 同じ枚数なら同じ順位');
// 球の数の形
assert.equal(ballsOf({ rounds: 15 }), 15);
assert.equal(ballsOf({ rounds: 99 }), 12, 'ストラックアウト: 知らない球の数は12');
// 同じ手の一覧から同じ局面
{
  const rnd = mulberry32(99);
  const moves = [{ p: -1, t: 'next' }];
  const used = [0, 0, 0];
  for (let k = 0; k < 30; k++) { const p = k % 3; moves.push({ p, t: 'throw', b: used[p]++, x: Math.round((rnd() - 0.5) * 300), y: Math.round(80 + rnd() * 320) }); }
  const run = () => moves.reduce((a, m) => G.apply(a, m) ?? a, G.init(3, 11, { rules: {} }));
  assert.equal(JSON.stringify(run()), JSON.stringify(run()), 'ストラックアウト: 同じ手から同じ局面');
}
// CPU の腕前（12球でおよそ何枚抜けるか）
{
  const rnd = mulberry32(5);
  const N = QUICK ? 200 : 2000;
  let sum = 0;
  for (let k = 0; k < N; k++) {
    let out = NONE.slice();
    for (let b = 0; b < 12 && countOut(out) < 9; b++) {
      const p = cpuThrow(out, rnd);
      const sh = shotOf(p.x, p.y, out);
      if (sh) for (const i of sh.hits) out[i] = 1;
    }
    sum += countOut(out);
  }
  const avg = sum / N;
  assert.ok(avg >= 3 && avg <= 6, `ストラックアウト: CPU は12球で3〜6枚（${avg.toFixed(2)}）`);
  if (!process.env.QUIET) console.log(`strike: CPU の平均 ${avg.toFixed(2)}枚 / 12球（${N}回）`);
}
console.log('strike-logic OK');
