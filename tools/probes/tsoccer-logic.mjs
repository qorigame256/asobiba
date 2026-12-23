// テーブルサッカー（2026-12-07）の、画面に頼らない部分の確認（node tools/probes/tsoccer-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   玉の進み方（棒から棒へ・横の壁・奥の壁・ゴールの口）・けった／通り抜けたの決まり・手の受け付け・点と決着・CPU の弱さ・玉の時計。
//   壊す確認の計画は tools/break-plans/tsoccer.json。QUICK=1 では CPU どうしの試合の数を減らす。
import assert from 'node:assert/strict';
import { GAMES, seatPoints } from '../../app/js/games/index.js';
import {
  W, L, R, GOAL, HIT, RODS, BASE_SP, MAX_SP, ACC, SERVE_V, LATE_MS,
  foldX, legOf, arrive, cpuC, holderOf, figsOf, teamOf, elapsedOf,
} from '../../app/js/games/tsoccer.js';

const G = GAMES.tsoccer;
const QUICK = !!process.env.QUICK;
const ref = (s) => ({ ...G.referee(s).move, p: -1 });
const served = (seed, n = 2, rules = {}) => G.apply(G.init(n, seed, { rules }), ref(G.init(n, seed, { rules })));
// 棒 rod の人形のどれかが x から d だけずれる c（無ければ null）
const cFor = (rod, x, d) => { for (let c = -100; c <= 100; c++) if (figsOf(rod, c).some((f) => x - f === d)) return c; return null; };
// どの人形も x に当たらない c
const cMiss = (rod, x) => { for (let c = -100; c <= 100; c++) if (figsOf(rod, c).every((f) => Math.abs(x - f) > HIT)) return c; return null; };

// 横の壁の折り返し
assert.deepEqual(foldX(R), [R, false], 'テーブルサッカー: 壁ぎわはそのまま');
assert.deepEqual(foldX(W - R + 10), [W - R - 10, true], 'テーブルサッカー: 右の壁で折り返す');
assert.deepEqual(foldX(R - 10), [R + 10, true], 'テーブルサッカー: 左の壁で折り返す');
assert.deepEqual(foldX(R + 2 * (W - 2 * R) + 5), [R + 5, false], 'テーブルサッカー: 2回折り返すと向きは元どおり');

// 始まり・人数・点
assert.equal(G.init(2, 4).max, 5, 'テーブルサッカー: 最初は5点で勝ち');
assert.equal(G.init(2, 4, { rules: { points: 3 } }).max, 3, 'テーブルサッカー: 3点も選べる');
assert.equal(G.init(2, 4, { rules: { points: 99 } }).max, 5, 'テーブルサッカー: 知らない点は5点');
assert.deepEqual([G.seats({}), G.seats({ players: 4 }), G.seats({ players: 3 })], [2, 4, 2], 'テーブルサッカー: 席は2か4');
assert.deepEqual(RODS.map((_, i) => holderOf(2, i)), [0, 0, 1, 0, 1, 1], 'テーブルサッカー: 2人なら自分のチームの棒は全部その人');
assert.deepEqual(RODS.map((_, i) => holderOf(4, i)), [0, 0, 3, 2, 1, 1], 'テーブルサッカー: 4人なら攻めの棒は席2・3');
assert.deepEqual(RODS.map((r) => L - r.y).reverse(), RODS.map((r) => r.y), 'テーブルサッカー: 棒の並びは両チームで対称');

// 玉を出す
{
  const s0 = G.init(2, 4);
  assert.equal(G.apply(s0, { p: 0, t: 'at', n: 0, c: 0 }), null, 'テーブルサッカー: 玉が出る前は手を受け付けない');
  assert.equal(G.apply(s0, { p: 0, t: 'serve', n: 0 }), null, 'テーブルサッカー: 玉を出すのはホストの時計だけ');
  assert.equal(G.apply(s0, { p: -1, t: 'serve', n: 1 }), null, 'テーブルサッカー: 何本目かが違う手は弾く');
  for (const seed of [4, 5]) {
    const s = served(seed);
    const leg = legOf(s);
    assert.equal(s.to, seed % 2, 'テーブルサッカー: 最初の玉の向きは種で決まる');
    assert.equal(RODS[leg.rod].kind, 'fw', 'テーブルサッカー: 玉は攻めの棒へ出る');
    assert.equal(RODS[leg.rod].team, s.to, 'テーブルサッカー: 玉は受けるチームの攻めの棒へ出る');
    assert.equal(Math.abs(s.vy), SERVE_V, 'テーブルサッカー: 出る玉はゆっくり');
    assert.ok(G.canAct(s, s.to) && !G.canAct(s, 1 - s.to), 'テーブルサッカー: 打てるのは次の棒を持つ人だけ');
  }
}

// けった・通り抜けた
{
  const s = served(4); // 赤（席0）の攻めの棒へ
  const leg = legOf(s);
  const p = holderOf(2, leg.rod);
  assert.equal(G.apply(s, { p: 1 - p, t: 'at', n: s.k, c: 0 }), null, 'テーブルサッカー: 棒を持っていない人の手は弾く');
  assert.equal(G.apply(s, { p, t: 'at', n: s.k, c: 101 }), null, 'テーブルサッカー: 動かした量は −100〜100');
  assert.equal(G.apply(s, { p, t: 'at', n: s.k, c: 1.5 }), null, 'テーブルサッカー: 動かした量は整数');
  assert.equal(G.apply(s, { p, t: 'at', n: s.k + 1, c: 0 }), null, 'テーブルサッカー: 先の脚の手は弾く');
  const mid = G.apply(s, { p, t: 'at', n: s.k, c: cFor(leg.rod, leg.x, 0) });
  assert.equal(mid.last.t, 'kick', 'テーブルサッカー: 人形のまん中に当たればける');
  assert.deepEqual([mid.vx, mid.vy], [0, BASE_SP], 'テーブルサッカー: まん中でけるとまっすぐ相手のゴールへ（最初のキックの速さ）');
  assert.equal(G.apply(mid, { p, t: 'at', n: s.k, c: 0 }), null, 'テーブルサッカー: 同じ手が2回届いても2回目は反則');
  const right = G.apply(s, { p, t: 'at', n: s.k, c: cFor(leg.rod, leg.x, 30) });
  const left = G.apply(s, { p, t: 'at', n: s.k, c: cFor(leg.rod, leg.x, -30) });
  assert.ok(right.vx > 0 && left.vx === -right.vx, 'テーブルサッカー: 当たった所のずれた向きへななめに飛ぶ');
  const edge = G.apply(s, { p, t: 'at', n: s.k, c: cFor(leg.rod, leg.x, HIT) });
  assert.equal(edge.last.t, 'kick', 'テーブルサッカー: HIT ちょうどは当たり');
  const over = arrive(s, leg, cFor(leg.rod, leg.x, HIT + 1) ?? cMiss(leg.rod, leg.x), p);
  assert.equal(over.last.t, 'pass', 'テーブルサッカー: HIT を超えたら通り抜ける');
  const miss = G.apply(s, { p, t: 'at', n: s.k, c: cMiss(leg.rod, leg.x) });
  assert.equal(miss.last.t, 'pass', 'テーブルサッカー: 当たらなければ通り抜ける');
  assert.deepEqual([miss.vx, miss.vy, miss.kicks, miss.k], [s.vx, s.vy, 0, s.k + 1], 'テーブルサッカー: 通り抜けた玉は向きも速さもそのまま');
  assert.equal(miss.c[p], cMiss(leg.rod, leg.x), 'テーブルサッカー: 棒を持つ人の動かした量を覚える');
  // 白の棒でけると赤のゴール（y が小さい側）へ
  const w = served(5);
  const wl = legOf(w);
  const wk = G.apply(w, { p: 1, t: 'at', n: w.k, c: cFor(wl.rod, wl.x, 0) });
  assert.equal(wk.vy, -BASE_SP, 'テーブルサッカー: 白がけると赤のゴールの向きへ');
  // 味方の後ろから来た玉も前へける
  const back = { ...mid, x: 500, y: 390, vx: 0, vy: 300 }; // 赤の守りの棒から前へ → 白の攻めの棒を過ぎて赤の攻めの棒へ
  const b1 = arrive(back, legOf(back), cMiss(2, 500), 1);
  const b2 = arrive(b1, legOf(b1), cFor(3, 500, 0), 0);
  assert.ok(b2.last.t === 'kick' && b2.vy > 0, 'テーブルサッカー: 味方の後ろから来た玉も相手のゴールへける');
  // けるたびに速くなり、上限で止まる
  let t = mid;
  for (let i = 0; i < 40; i++) {
    const from = { ...t, x: 400, vx: 0 }; // 横 400 は、どの棒でも人形のまん中が届く所
    const lg = legOf(from);
    t = arrive(from, lg, cFor(lg.rod, lg.x, 0), holderOf(2, lg.rod));
    assert.equal(t.last.t, 'kick', 'テーブルサッカー: 横 400 の玉はどの棒でもまん中でけれる');
    assert.equal(t.sp, Math.min(MAX_SP, BASE_SP + ACC * (i + 1)), 'テーブルサッカー: けるたびに速くなる');
  }
  assert.equal(Math.abs(t.vy), MAX_SP, 'テーブルサッカー: 速さは上限で止まる');
}

// 横の壁・奥の壁・ゴール
{
  const base = served(4);
  const side = { ...base, x: 900, y: 950, vx: 600, vy: 440 }; // 右の壁で1回跳ねて白の守りの棒へ
  const sl = legOf(side);
  assert.ok(sl.flip && sl.x < W - R, 'テーブルサッカー: 横の壁で跳ね返る');
  const sp = arrive(side, sl, null, -1);
  assert.equal(sp.vx, -600, 'テーブルサッカー: 跳ね返った玉は通り抜けても横の向きが逆のまま');
  const toGoal = (x) => ({ ...base, x, y: 1470, vx: 0, vy: 440 }); // 白のキーパーの棒から奥の壁へ
  assert.equal(legOf(toGoal(500)).kind, 'goal', 'テーブルサッカー: 口のまん中はゴール');
  assert.equal(legOf(toGoal(500)).side, 0, 'テーブルサッカー: 奥（白）のゴールに入れば赤の点');
  assert.equal(legOf({ ...toGoal(500), y: 130, vy: -440 }).side, 1, 'テーブルサッカー: 手前（赤）のゴールに入れば白の点');
  assert.equal(legOf(toGoal(GOAL[0])).kind, 'goal', 'テーブルサッカー: 口の端ちょうどはゴール');
  assert.equal(legOf(toGoal(GOAL[1])).kind, 'goal', 'テーブルサッカー: 口の反対の端ちょうどもゴール');
  const wide = legOf(toGoal(GOAL[0] - 1));
  assert.ok(wide.kind === 'rod' && wide.back && wide.rod === 5, 'テーブルサッカー: 口の外は奥の壁で跳ねてキーパーの棒へ戻る');
  assert.equal(wide.T, Math.round(((L - R - 1470) * 1000) / 440) * 2, 'テーブルサッカー: 壁まで行って戻る時間');
  const bounced = arrive(toGoal(GOAL[0] - 1), wide, cMiss(5, GOAL[0] - 1), 1);
  assert.equal(bounced.vy, -440, 'テーブルサッカー: 奥の壁で跳ねた玉は手前へ進む');
  const g0 = toGoal(500);
  assert.equal(G.referee(g0).move.t, 'goal', 'テーブルサッカー: ゴールはホストの時計が知らせる');
  const wait0 = G.referee(g0).ms; // 上の行で時計が動き出しているので、そのあと進んだ分だけ短い（重いときは 1ms 以上ずれて落ちた）
  assert.ok(wait0 <= legOf(g0).T && wait0 > legOf(g0).T - 100, `テーブルサッカー: ゴールの知らせは玉が口に着く時刻（${wait0} / ${legOf(g0).T}）`);
  assert.equal(G.apply(g0, { p: -1, t: 'late', n: g0.k }), null, 'テーブルサッカー: ゴールの脚に「届かない」は効かない');
  assert.equal(G.apply(g0, { p: 0, t: 'goal', n: g0.k }), null, 'テーブルサッカー: ゴールの知らせはホストの時計だけ');
  const g1 = G.apply(g0, ref(g0));
  assert.deepEqual([g1.score, g1.phase, g1.to], [[1, 0], 'ready', 1], 'テーブルサッカー: 点が入ったら、入れられたチームへ玉が出る');
  const g2 = G.apply(g1, ref(g1));
  assert.ok(g2.vy < 0 && g2.sp === 0, 'テーブルサッカー: 入れられた白の攻めの棒へ出て、速さは戻る');
  // 棒の脚: 届かなければ通り抜けた扱い
  const r0 = served(4);
  assert.equal(G.referee(r0).move.t, 'late', 'テーブルサッカー: 棒の脚はホストが届かないときの手を用意する');
  assert.equal(G.referee(r0).ms, legOf(r0).T + LATE_MS, 'テーブルサッカー: 届かないと見るまでの待ち');
  assert.equal(G.apply(r0, { p: -1, t: 'goal', n: r0.k }), null, 'テーブルサッカー: 棒の脚に「ゴール」は効かない');
  assert.equal(G.apply(r0, ref(r0)).last.t, 'pass', 'テーブルサッカー: 届かなければ通り抜けた扱い');
}

// 決着と点
for (const [n, points] of [[2, 3], [4, 5]]) {
  let s = served(4, n, { players: n, points });
  for (let i = 0; i < points; i++) {
    if (s.phase === 'ready') s = G.apply(s, ref(s));
    s = { ...s, x: 500, y: 1470, vx: 0, vy: 440 };
    assert.equal(G.result(s), null, 'テーブルサッカー: 決まるまで結果は無い');
    s = G.apply(s, ref(s));
  }
  const res = G.result(s);
  assert.ok(res && s.phase === 'end', `テーブルサッカー: ${points}点で終わる`);
  assert.deepEqual(res.winners, n === 2 ? [0] : [0, 2], 'テーブルサッカー: 勝ったチームの席');
  assert.deepEqual(res.teams, [points, 0], 'テーブルサッカー: チームの点');
  assert.deepEqual(seatPoints(res, n), n === 2 ? [1, 0] : [2, 0, 2, 0], 'テーブルサッカー: 成績表の点は勝ったチームの人に（自分より下の人の数）');
  assert.equal(G.apply(s, { p: -1, t: 'serve', n: s.k }), null, 'テーブルサッカー: 決着したら手を受け付けない');
  assert.equal(G.referee(s), null, 'テーブルサッカー: 決着したらホストの時計も止まる');
}
assert.deepEqual([0, 1, 2, 3].map(teamOf), [0, 1, 0, 1], 'テーブルサッカー: 席の番号が偶数は赤・奇数は白');

// CPU: どの端末でも同じ c・弱め・CPU どうしで最後まで
{
  const s = served(4);
  assert.equal(cpuC(s, 0), cpuC(JSON.parse(JSON.stringify(s)), 0), 'テーブルサッカー: CPU の c は局面だけで決まる');
  const games = QUICK ? 40 : 200;
  const hit = { gk: [0, 0], df: [0, 0], fw: [0, 0] };
  let ms = 0;
  for (const n of [2, 4]) {
    for (let g = 0; g < games; g++) {
      let t = G.init(n, g * 7919 + 3, { rules: { players: n } });
      let guard = 0;
      while (!G.result(t) && guard++ < 30000) {
        if (t.phase === 'ready') { ms += G.referee(t).ms; t = G.apply(t, ref(t)); continue; }
        const leg = legOf(t);
        ms += leg.T;
        assert.ok(Number.isInteger(leg.T) && leg.T > 0 && Number.isInteger(leg.x) && leg.x >= R && leg.x <= W - R, 'テーブルサッカー: 脚の時間と着く所は整数で盤の中');
        if (leg.kind === 'goal') { t = G.apply(t, ref(t)); continue; }
        const p = holderOf(n, leg.rod);
        const c = cpuC(t, p);
        assert.ok(Number.isInteger(c) && Math.abs(c) <= 100, 'テーブルサッカー: CPU の c は −100〜100 の整数');
        const before = t.kicks;
        t = G.apply(t, { p, t: 'at', n: t.k, c });
        assert.ok(t, 'テーブルサッカー: CPU の手は通る');
        assert.ok([t.x, t.y, t.vx, t.vy, t.sp].every(Number.isInteger), 'テーブルサッカー: 局面の数は整数だけ');
        const kind = RODS[leg.rod].kind;
        hit[kind][1]++;
        if (t.kicks > before) hit[kind][0]++;
      }
      assert.ok(G.result(t), 'テーブルサッカー: CPU どうしで最後まで');
      assert.equal(Math.max(...t.score), 5, 'テーブルサッカー: 勝ったチームは5点');
    }
  }
  const rate = (k) => hit[k][0] / hit[k][1];
  const all = (hit.gk[0] + hit.df[0] + hit.fw[0]) / (hit.gk[1] + hit.df[1] + hit.fw[1]);
  const sec = ms / (2 * games) / 1000;
  assert.ok(all > 0.15 && all < 0.4, `テーブルサッカー: CPU は弱め（当てた割合 ${(all * 100).toFixed(0)}%）`);
  assert.ok(rate('gk') > 0.08 && rate('df') > 0.18 && rate('fw') > 0.22, `テーブルサッカー: CPU はどの棒でもある程度は当てる（${['gk', 'df', 'fw'].map((k) => (rate(k) * 100).toFixed(0)).join('・')}%）`);
  assert.ok(sec > 70 && sec < 180, `テーブルサッカー: CPU どうしの1試合の長さ（${sec.toFixed(0)}秒）`);
  console.log(`tsoccer OK（CPU の当てた割合 キーパー ${(rate('gk') * 100).toFixed(0)}%・守り ${(rate('df') * 100).toFixed(0)}%・攻め ${(rate('fw') * 100).toFixed(0)}%・1試合 ${sec.toFixed(0)}秒）`);
}

// 玉の時計と CPU の手を出す時刻（ホストの画面の時計）
{
  const real = performance.now.bind(performance);
  let fake = 1000;
  performance.now = () => fake;
  try {
    const s = served(123456);
    const leg = legOf(s);
    const p = holderOf(2, leg.rod);
    assert.equal(elapsedOf(s), 0, 'テーブルサッカー: 玉が出た脚の時計は0から');
    fake += leg.T - 5;
    assert.equal(G.cpu(s, p), null, 'テーブルサッカー: CPU は玉が棒に着くまで待つ');
    assert.equal(G.cpu(s, 1 - p), null, 'テーブルサッカー: 棒を持たない CPU は打たない');
    fake += 5;
    const m = G.cpu(s, p);
    assert.deepEqual(m, { t: 'at', n: s.k, c: cpuC(s, p) }, 'テーブルサッカー: 着いたら決めてあった c を手にする');
    // 続きの脚は、前の脚が棒に着いた時刻から数える（手が届くのが遅れても玉の時間は続く）
    fake += 240;
    const s2 = G.apply(s, { ...m, p });
    assert.equal(elapsedOf(s2), 240, 'テーブルサッカー: 続きの脚の時計は前の脚が着いた時刻から');
    // 玉が棒に着く前に手が届いたら、そこから数える
    assert.ok(legOf(s2).T > 300, 'テーブルサッカー: （確認の前提）次の棒まで 0.3秒より長い');
    fake += 20;
    const s3 = arrive(s2, legOf(s2), null, -1);
    assert.equal(elapsedOf(s3), 0, 'テーブルサッカー: 着く前に届いた手は、届いた時刻から');
    fake += legOf(s3).T + 5000;
    const s4 = arrive(s3, legOf(s3), null, -1);
    assert.equal(elapsedOf(s4), 1000, 'テーブルサッカー: さかのぼるのは1秒まで');
  } finally {
    performance.now = real;
  }
}

// 遊び方・一覧
assert.ok(G.multi && G.realtime && G.evenTeams && G.referee, 'テーブルサッカー: 同時に動くチームの遊び');
console.log('tsoccer logic OK');
