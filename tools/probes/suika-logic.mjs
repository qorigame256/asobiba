// スイカ割り（2026-12-18）の、画面に頼らない部分の確認（node tools/probes/suika-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   スイカの位置と回された向き・打つ所・点の段・進行（回す → 歩く → 振る／時間切れ → 結果 → 次の人 → 終わり）・声の受け付け（何回目・割る人は言えない・上限）・
//   振った手の受け付け（割る人だけ・1回だけ・打つ所の長さ）・割れたら声の人に点・回数の形・同じ手の一覧から同じ局面・CPU の道と声・
//   うそつき（選ばれ方・割れたらうそつきに声の点なし・割れなければ声をかけたうそつきに点・時間切れ・なしの局面は変わらない）。
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { layoutOf, ptsOf, strikeAt, relAngle, cpuPath, breakerOf, roundsOf, liarOf, voiceOk, REACH, VOICE_PTS, LIAR_PTS } from '../../app/js/games/suika.js';

import { since } from '../../app/js/games/party.js';

const G = GAMES.suika;
const go = (s, m) => { const t = G.apply(s, m); assert.ok(t, 'スイカ割り: 受け付けるはずの手 ' + JSON.stringify(m)); return t; };
// スイカの真ん中を打つ位置（REACH 手前から、まっすぐ前を向いて）
const aimAt = (lay, off = 0) => ({ x: lay.mx + off, y: lay.my - REACH, h: 0, px: lay.mx + off, py: lay.my });

// 並び
for (let seed = 0; seed < 40; seed++) {
  const L = layoutOf(seed, 2);
  assert.deepEqual(layoutOf(seed, 2), L, 'スイカ割り: 同じ種と番なら同じ並び');
  assert.ok(L.my >= 380 && L.my < 520 && Math.abs(L.mx) <= 150, 'スイカ割り: スイカは前へ 3.8〜5.2m・左右 ±1.5m');
  assert.ok(Number.isInteger(L.h0) && L.h0 >= 0 && L.h0 < 360, 'スイカ割り: 回されたあとの向きは 0〜359');
}
assert.notDeepEqual(layoutOf(5, 0), layoutOf(5, 1), 'スイカ割り: 番ごとに並びが変わる');
// 打つ所と点
assert.deepEqual(strikeAt(0, 0, 0), { px: 0, py: REACH }, 'スイカ割り: 前を向いて振ると REACH 先');
assert.deepEqual(strikeAt(0, 0, 90), { px: REACH, py: 0 }, 'スイカ割り: 右を向いて振ると右へ');
assert.equal(ptsOf(5).pts, 10); assert.equal(ptsOf(25).pts, 6); assert.equal(ptsOf(45).pts, 2); assert.equal(ptsOf(80).pts, 0);
assert.ok(relAngle(0, 0, 0, 100, 100) > 0 && relAngle(0, 0, 0, -100, 100) < 0, 'スイカ割り: 右にあるスイカは + の向き');

// 進行
let s = G.init(3, 21, { rules: {} });
assert.equal(G.apply(s, { p: 1, t: 'voice', r: 0, n: 0, v: 'R' }), null, 'スイカ割り: 始まる前は声を出せない');
s = go(s, { p: -1, t: 'next' });
assert.equal(s.phase, 'spin');
assert.equal(breakerOf(s), 0, 'スイカ割り: 1人目は席0');
assert.equal(G.apply(s, { p: 1, t: 'voice', r: 0, n: 0, v: 'R' }), null, 'スイカ割り: 回している間は声を出せない');
s = go(s, { p: -1, t: 'go' });
assert.equal(s.phase, 'walk');
// 声
s = go(s, { p: 1, t: 'voice', r: 0, n: 0, v: 'R' });
assert.equal(G.apply(s, { p: 1, t: 'voice', r: 0, n: 0, v: 'R' }), null, 'スイカ割り: 同じ声が2回届いても2回目は弾く');
assert.equal(G.apply(s, { p: 1, t: 'voice', r: 0, n: 2, v: 'R' }), null, 'スイカ割り: 何回目が飛んだ声は弾く');
assert.equal(G.apply(s, { p: 0, t: 'voice', r: 0, n: 0, v: 'L' }), null, 'スイカ割り: 割る人は声を出せない');
assert.equal(G.apply(s, { p: 2, t: 'voice', r: 0, n: 0, v: 'X' }), null, 'スイカ割り: 知らない言葉は弾く');
assert.equal(G.apply(s, { p: 2, t: 'voice', r: 1, n: 0, v: 'F' }), null, 'スイカ割り: ほかの番の声は弾く');
s = go(s, { p: 1, t: 'voice', r: 0, n: 1, v: 'F' });
assert.deepEqual(s.voices, [[1, 'R'], [1, 'F']], 'スイカ割り: 届いた声は順に残る');
// 振る
const lay0 = layoutOf(21, 0);
const sw = { p: 0, t: 'swing', r: 0, ...aimAt(lay0) };
assert.equal(G.apply(s, { ...sw, p: 1 }), null, 'スイカ割り: 割る人でない人は振れない');
assert.equal(G.apply(s, { ...sw, px: sw.px + 40 }), null, 'スイカ割り: 打つ所が REACH から離れた手は弾く');
const hit = go(s, sw);
assert.equal(hit.phase, 'shown');
assert.equal(hit.hit.pts, 10, 'スイカ割り: 真ん中を打つと真っ二つ');
assert.deepEqual(hit.total, [10, VOICE_PTS, 0], 'スイカ割り: 割れたら声をかけた人にも点（かけていない人は0）');
assert.equal(G.apply(hit, sw), null, 'スイカ割り: 振るのは1回だけ');
// かすっただけでは声の人に点が入らない
const graze = go(s, { p: 0, t: 'swing', r: 0, ...aimAt(lay0, 40) });
assert.equal(graze.hit.pts, 2);
assert.deepEqual(graze.total, [2, 0, 0], 'スイカ割り: 割れなければ声の人に点は入らない');
// 時間切れ
assert.equal(G.referee(s).move.t, 'close');
const to = go(s, { p: -1, t: 'close' });
assert.equal(to.hit.timeout, true);
assert.deepEqual(to.total, [0, 0, 0], 'スイカ割り: 時間切れは0点');
// 次の人へ。全員で終わり
let e = hit;
for (let r = 1; r < 3; r++) {
  e = go(e, { p: -1, t: 'next' });
  assert.equal(breakerOf(e), r, 'スイカ割り: 席の順に割る');
  assert.deepEqual(e.vc, [0, 0, 0], 'スイカ割り: 声の数は番ごとに数え直す');
  e = go(go(e, { p: -1, t: 'go' }), { p: -1, t: 'close' });
}
e = go(e, { p: -1, t: 'next' });
assert.equal(e.phase, 'end', 'スイカ割り: 全員が1回ずつで終わり');
assert.deepEqual(G.result(e).winners, [0]);
assert.equal(roundsOf({ rounds: 2 }), 2); assert.equal(roundsOf({}), 1);
// 2回ずつでは 6番目まで
let e2 = go(G.init(3, 1, { rules: { rounds: 2 } }), { p: -1, t: 'next' });
for (let r = 0; r < 5; r++) e2 = go(go(go(e2, { p: -1, t: 'go' }), { p: -1, t: 'close' }), { p: -1, t: 'next' });
assert.equal(e2.phase, 'spin'); assert.equal(breakerOf(e2), 2, 'スイカ割り: 2回ずつでは2周目もある');
// 同じ手の一覧から同じ局面
{
  const moves = [{ p: -1, t: 'next' }, { p: -1, t: 'go' }, { p: 1, t: 'voice', r: 0, n: 0, v: 'L' }, { p: 2, t: 'voice', r: 0, n: 0, v: 'S' }, sw, { p: -1, t: 'next' }];
  const run = () => moves.reduce((a, m) => G.apply(a, m) ?? a, G.init(3, 21, { rules: {} }));
  assert.equal(JSON.stringify(run()), JSON.stringify(run()), 'スイカ割り: 同じ手から同じ局面');
}
// CPU の道: 時間がたつと振る。振った手は受け付けられる。おおよそスイカの近くへ行く
{
  let near = 0, broke = 0;
  for (let seed = 0; seed < 200; seed++) {
    const L = layoutOf(seed, 0);
    const end = cpuPath(seed, 0, 0).end;
    assert.ok(end > 1 && end < 25, 'スイカ割り: CPU は持ち時間のうちに振る');
    const c = cpuPath(seed, 0, end);
    const h = ((Math.round(c.h) % 360) + 360) % 360;
    const x = Math.round(c.x), y = Math.round(c.y);
    const { px, py } = strikeAt(x, y, h);
    const d = Math.sqrt((px - L.mx) ** 2 + (py - L.my) ** 2);
    if (d <= 150) near++;
    if (ptsOf(d).pts >= 6) broke++;
    let st = go(go(G.init(2, seed, { rules: {} }), { p: -1, t: 'next' }), { p: -1, t: 'go' });
    st = go(st, { p: 0, t: 'swing', r: 0, x, y, h, px, py });
    assert.equal(st.phase, 'shown');
  }
  assert.ok(near >= 140, `スイカ割り: CPU はたいていスイカの近くまで行く（${near}/200）`);
  assert.ok(broke >= 10 && broke <= 120, `スイカ割り: CPU はときどき割る（${broke}/200）`);
  if (!process.env.QUIET) console.log(`suika: CPU が割った ${broke}/200・近くまで ${near}/200`);
}
// うそつき（2026-12-18 の62回目の案）
{
  assert.equal(liarOf(go(G.init(3, 1, { rules: {} }), { p: -1, t: 'next' })), -1, 'スイカ割り: うそつきなしでは、うそつきはいない');
  assert.equal(liarOf(go(G.init(2, 1, { rules: { liar: true } }), { p: -1, t: 'next' })), -1, 'スイカ割り: 2人ではうそつきはいない');
  const seen = new Set();
  for (let seed = 0; seed < 60; seed++) {
    const st = go(G.init(4, seed, { rules: { liar: true } }), { p: -1, t: 'next' });
    const lr = liarOf(st);
    assert.ok(lr >= 0 && lr < 4 && lr !== breakerOf(st), 'スイカ割り: うそつきは見ている人の中から');
    assert.equal(liarOf(st), lr, 'スイカ割り: 同じ局面なら同じうそつき');
    seen.add(lr);
  }
  assert.equal(seen.size, 3, 'スイカ割り: 見ている人のだれでもうそつきになる');
  const base = go(go(G.init(4, 8, { rules: { liar: true } }), { p: -1, t: 'next' }), { p: -1, t: 'go' });
  const lr = liarOf(base), b = breakerOf(base);
  const others = [0, 1, 2, 3].filter((p) => p !== b && p !== lr);
  let v = base;
  for (const p of [lr, ...others]) v = go(v, { p, t: 'voice', r: 0, n: 0, v: 'F' });
  const lay = layoutOf(8, 0);
  // 割れた: 声の点はうそつき以外へ
  const broke = go(v, { p: b, t: 'swing', r: 0, ...aimAt(lay) });
  const want = [0, 0, 0, 0]; want[b] = 10; for (const p of others) want[p] = VOICE_PTS;
  assert.deepEqual(broke.total, want, 'スイカ割り: 割れたら、うそつきには声の点が入らない');
  assert.equal(broke.log.at(-1).liar, lr); assert.equal(broke.log.at(-1).lp, 0);
  assert.ok(!broke.log.at(-1).helpers.includes(lr), 'スイカ割り: うそつきは声の人に数えない');
  // 割れなかった: 声をかけたうそつきに点
  const miss = go(v, { p: b, t: 'swing', r: 0, ...aimAt(lay, 40) });
  const want2 = [0, 0, 0, 0]; want2[b] = 2; want2[lr] = LIAR_PTS;
  assert.deepEqual(miss.total, want2, 'スイカ割り: 割れなければ、声をかけたうそつきに点');
  // 黙っていたうそつきには入らない
  let quiet = base;
  for (const p of others) quiet = go(quiet, { p, t: 'voice', r: 0, n: 0, v: 'F' });
  const miss2 = go(quiet, { p: b, t: 'swing', r: 0, ...aimAt(lay, 40) });
  assert.equal(miss2.total[lr], 0, 'スイカ割り: 1回も声をかけていないうそつきには点が入らない');
  // 時間切れも割れなかったのと同じ
  const to2 = go(v, { p: -1, t: 'close' });
  assert.equal(to2.total[lr], LIAR_PTS, 'スイカ割り: 時間切れでも、声をかけたうそつきに点');
  // なしでは記録に liar を持たない
  const plain = go(go(go(G.init(4, 8, { rules: {} }), { p: -1, t: 'next' }), { p: -1, t: 'go' }), { p: -1, t: 'close' });
  assert.equal('liar' in plain.log[0], false, 'スイカ割り: うそつきなしでは記録が変わらない');
}
// 結果の場面の声の ○✕（UI・UX の35回目。見た目だけ）: スイカがまっすぐ前 4m・右前・真後ろ・振れば当たる所のとき
{
  const lay = { mx: 0, my: 400 };
  const ok = (pos) => ['L', 'F', 'R', 'B', 'S'].filter((v) => voiceOk(v, pos, lay)).join('');
  assert.equal(ok({ x: 0, y: 0, h: 0 }), 'F', 'スイカ割り: 前にあるときは「まえ」だけが合う');
  assert.equal(ok({ x: 0, y: 0, h: 270 }), 'R', 'スイカ割り: 左を向いているときは「みぎ」だけが合う');
  assert.equal(ok({ x: 0, y: 0, h: 180 }), 'B', 'スイカ割り: 後ろにあるときは「うしろ」だけが合う');
  assert.equal(ok({ x: 0, y: 0, h: 310 }), 'R', 'スイカ割り: 右へ 50° なら「まえ」は違う（±45° まで）');
  assert.equal(ok({ x: 0, y: 0, h: 130 }), 'LB', 'スイカ割り: 左後ろ 130° なら「ひだり」も「うしろ」も合う（うしろは 110° から）');
  assert.equal(ok({ x: 0, y: 0, h: 30 }), 'LF', 'スイカ割り: 少し左にあるときは「まえ」も「ひだり」も合う');
  assert.equal(ok({ x: 0, y: 400 - REACH, h: 0 }), 'FS', 'スイカ割り: 振れば当たる所なら「そこ！」も合う');
  assert.equal(ok({ x: 0, y: 400 - REACH - 60, h: 0 }), 'F', 'スイカ割り: 50cm より遠ければ「そこ！」は違う');
}
// 2026-12-22 の点検で直したところ: 時計は歩き始めから数える・途中で代わった CPU
{
  const real = performance.now;
  let now = 2e7;
  performance.now = () => now;
  try {
    const seed = 777001, w = go(go(G.init(3, seed, { rules: {} }), { p: -1, t: 'next' }), { p: -1, t: 'go' });
    since(`suika:${seed}:0`); // 回される場面の描き始め
    now += 2600;
    const end = cpuPath(seed, 0, 0).end;
    G.cpu(w, 0); // 歩く場面の時計が動き始める
    now += (end - 0.2) * 1000;
    assert.equal(G.cpu(w, 0), null, 'スイカ割り: CPU の道は歩き始めから数える（回される時間を足さない）');
    now += 400;
    assert.equal(G.cpu(w, 0)?.t, 'swing', 'スイカ割り: 道の終わりで振る');
    // 見ている人の CPU: 20秒たってから代わっても、声をまとめて言わない
    let v = go(go(G.init(3, 777002, { rules: {} }), { p: -1, t: 'next' }), { p: -1, t: 'go' });
    G.cpu(v, 0);
    now += 20000;
    let said = 0;
    for (let k = 0; k < 10; k++) { const m = G.cpu({ ...v, vc: v.vc }, 1); if (m) { v = go(v, { ...m, p: 1 }); said++; } now += 200; }
    assert.ok(said <= 1, `スイカ割り: 途中から代わった CPU は声をまとめて言わない（2秒で ${said}回）`);
  } finally { performance.now = real; }
  // 途中で代わった CPU は、その人がいた所と向きから歩き始める
  for (let seed = 0; seed < 30; seed++) {
    const from = { x: 200, y: 300, h: 77 }, L = layoutOf(seed, 0);
    const a = cpuPath(seed, 0, 0, from), z = cpuPath(seed, 0, a.end, from);
    assert.deepEqual([a.x, a.y, a.h], [200, 300, 77], 'スイカ割り: 代わった CPU はその人がいた所から始める');
    const { px, py } = strikeAt(z.x, z.y, z.h);
    assert.ok(Math.hypot(px - L.mx, py - L.my) < 170, 'スイカ割り: 代わった CPU もスイカの近くへ行く');
  }
}
console.log('suika-logic OK');

