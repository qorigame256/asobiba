// スロットカー（2026-12-10）の、画面に頼らない部分の確認（node tools/probes/slotcar-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   コースの形（どの車線も1周の長さが同じ・区間がつながる・交差点の位置）・押した／離したの受け付け（何回目か・時刻・重なり）・効く時刻・
//   カーブで飛び出す・交差点でスピン・決着と順位・同じ手の一覧から同じ局面・自動の運転（CPU）どうしと、人の真似との強さ。
//   STATS=1 を付けると、CPU どうしの長さと飛び出し方を数えて出す（数を決めるとき用）。QUICK=1 では対局の数を減らす。
import assert from 'node:assert/strict';
import { GAMES, seatPoints } from '../../app/js/games/index.js';
import {
  LAP, SEGS, OFFS, DIAG, START, VLIM, VTOP, SL_MAX, OFF_T, SPIN_T, GHOST, DELAY, AHEAD, HORIZON, DRAG0, DRAGK,
  segOf, posOf, isArc, diagXY, geomAt, clone, run, advTarget, addToggles, lanesFor, rankOf, limitOf, humansOf, sendMsOf, lagOf,
} from '../../app/js/games/slotcar.js';

const G = GAMES.slotcar;
const QUICK = !!process.env.QUICK;
const STATS = !!process.env.STATS;
const go = (s) => G.apply(s, { p: -1, t: 'go' });
const started = (n, seed = 3, rules = {}) => go(G.init(n, seed, { rules }));
const adv = (s, to) => G.apply(s, { p: -1, t: 'adv', to });
function advTo(s, to) {
  while (s.phase === 'play' && s.t < to) s = adv(s, Math.min(to, s.t + HORIZON));
  return s;
}
const th = (s, p, a, n = s.c[p].f) => G.apply(s, { p, t: 'th', n, a });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// コースの形
assert.equal(SEGS.length, 4, 'スロットカー: 4車線');
for (const seg of SEGS) assert.equal(seg.reduce((x, y) => x + y, 0), LAP, 'スロットカー: どの車線も1周の長さが同じ');
for (let L = 0; L < 4; L++) {
  // 区間の終わりと次の区間の始まりがつながる（画面の形）
  let pos = 0;
  for (let g = 0; g < 8; g++) {
    pos += SEGS[L][g];
    const a = geomAt(OFFS[L], pos - 0.01, L);
    const b = geomAt(OFFS[L], pos + 0.01, L);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 2, `スロットカー: 車線${L}の区間${g}のつなぎ目がつながる`);
  }
  // ななめの直線では、ぶつかりの計算（四則）と画面の形が同じ所を指す
  for (const g of [0, 4]) {
    const u = 333;
    const at = SEGS[L].slice(0, g).reduce((x, y) => x + y, 0) + u;
    const [x, y] = geomAt(OFFS[L], at, L);
    const [cx, cy] = diagXY(L, g, u);
    assert.ok(Math.hypot(x - cx, y - cy) < 0.01, 'スロットカー: 交差点の計算と画面の形が同じ');
  }
  // ななめの直線のまん中は交差点（(0,0) のそば）
  const [x0, y0] = diagXY(L, 0, DIAG / 2);
  assert.ok(Math.hypot(x0, y0) <= 61, 'スロットカー: ななめの直線のまん中は交差点のそば');
}
assert.ok(isArc(segOf(1, posOf(0))[0]) === false && segOf(1, posOf(0))[0] === 0, 'スロットカー: スタートはななめの直線の上');
assert.deepEqual([lanesFor(2), lanesFor(3), lanesFor(4)], [[1, 2], [0, 1, 2], [0, 1, 2, 3]], 'スロットカー: 席ごとの車線');
assert.deepEqual([G.minPlayers, G.maxPlayers], [2, 4], 'スロットカー: 2〜4人');
assert.deepEqual([G.init(2, 1).laps, G.init(2, 1, { rules: { laps: 3 } }).laps, G.init(2, 1, { rules: { laps: 10 } }).laps, G.init(2, 1, { rules: { laps: 7 } }).laps], [5, 3, 10, 5], 'スロットカー: 周回は 5（最初）・3・10');

// 進行役の手
{
  const s0 = G.init(3, 5);
  assert.equal(G.referee(s0).move.t, 'go', 'スロットカー: 待ちのあと始まる');
  assert.equal(th(s0, 0, [0]), null, 'スロットカー: 始まる前の押したは弾く');
  const s1 = go(s0);
  assert.equal(s1.phase, 'play');
  const r = G.referee(s1);
  assert.equal(r.move.t, 'adv');
  assert.ok(r.move.to > 0 && r.move.to <= HORIZON, 'スロットカー: 進める先は2秒先まで');
  assert.equal(adv(s1, HORIZON + 1), null, 'スロットカー: 2秒より先へは一度に進めない');
  assert.equal(adv(s1, 0), null, 'スロットカー: 戻す手は弾く');
}

// 押した・離したの受け付け
{
  let s = started(2, 7);
  const a = th(s, 0, [10]);
  assert.ok(a, 'スロットカー: 1回目の押したを受け付ける');
  assert.equal(a.c[0].f, 1);
  assert.equal(th(a, 0, [10], 0), null, 'スロットカー: 同じ手が2回届いたら2回目は弾く');
  assert.equal(th(a, 0, [30], 2), null, 'スロットカー: 飛ばした回数の手は弾く（間が届くのを待つ）');
  const b = th(a, 0, [10, 30, 50], 0);
  assert.ok(b && b.c[0].f === 3 && b.pend.filter((q) => q.p === 0).length === 3, 'スロットカー: 重なった手は、まだの分だけ足す');
  assert.equal(th(a, 0, [5]), null, 'スロットカー: 前の時刻より前の手は弾く');
  assert.equal(th(a, 0, [20.5]), null, 'スロットカー: 時刻は整数');
  assert.equal(th(s, 1, Array(41).fill(0)), null, 'スロットカー: 一度に送れるのは40回まで');
  assert.deepEqual(b.pend.filter((q) => q.p === 0).map((q) => q.at), [10 + DELAY, 30 + DELAY, 50 + DELAY], 'スロットカー: 押した時刻 + DELAY に効く');
  // 効く前は止まったまま、効いたら加速、離したら減速
  let c = advTo(b, 10 + DELAY);
  assert.equal(c.c[0].v, 0, 'スロットカー: 効く前は動かない');
  c = advTo(c, 30 + DELAY);
  assert.ok(c.c[0].v > 3 && c.c[0].th === 1, 'スロットカー: 押している間は加速する');
  const v30 = c.c[0].v;
  c = advTo(c, 50 + DELAY);
  assert.ok(c.c[0].th === 0 && c.c[0].v < v30, 'スロットカー: 離すと遅くなる');
  assert.equal(c.c[1].v, 0, 'スロットカー: 押していない人は動かない');
  // 遅れて届いた手は、いまの時計で効く（過去を書き換えない）・先すぎる手は詰める
  s = advTo(started(2, 7), 80);
  const late = th(s, 0, [10]);
  assert.equal(late.pend[0].at, 80, 'スロットカー: 遅れて届いた手は局面の時計で効く');
  const far = th(s, 1, [80 + 999]);
  assert.equal(far.pend[0].at, 80 + AHEAD + DELAY, 'スロットカー: 先すぎる時刻は詰める');
}

// カーブで飛び出す・限界の速さなら飛び出さない
function holdUntil(s, p, pred, limit = 3000) {
  s = th(s, p, [s.t]);
  while (s.phase === 'play' && !pred(s) && s.t < limit) s = adv(s, s.t + 1);
  return s;
}
{
  // 押しっぱなしで最初のカーブに入ると飛び出す
  let s = holdUntil(started(2, 9), 0, (x) => x.c[0].off > 0);
  assert.ok(s.c[0].off === OFF_T && s.c[0].dr === 1, 'スロットカー: 押しっぱなしでカーブに入ると飛び出す');
  assert.ok(isArc(segOf(s.lane[0], posOf(s.c[0].d))[0]), 'スロットカー: 飛び出すのはカーブ');
  const d0 = s.c[0].d;
  s = advTo(s, s.t + OFF_T - 1);
  assert.ok(s.c[0].off > 0 && s.c[0].d === d0, 'スロットカー: 飛び出している間は進まない');
  s = advTo(s, s.t + 1);
  assert.ok(s.c[0].off === 0 && s.c[0].v === 0 && s.c[0].d === d0, 'スロットカー: 2.5秒で同じ所から速さ0で戻る');
  // 限界より少し遅く回れば、何周しても飛び出さない（自動の運転の割合を 0.98 にした人の真似）
  let t = started(2, 9);
  let cur = 0;
  while (t.phase === 'play' && t.c[0].d < 2 * LAP) {
    const c = t.c[0];
    const [g, , rem] = segOf(t.lane[0], posOf(c.d));
    const tgt = VLIM * 0.98;
    const want = isArc(g) ? (c.v < tgt ? 1 : 0) : c.v * c.v - tgt * tgt > 2 * (DRAG0 + DRAGK * tgt) * rem ? 0 : 1;
    if (want !== cur) { cur = want; t = th(t, 0, [t.t]); }
    t = adv(t, t.t + 1);
  }
  assert.equal(t.c[0].dr, 0, 'スロットカー: 限界の速さを守れば飛び出さない');
  assert.ok(t.c[0].sl < SL_MAX, 'スロットカー: 滑りもたまりきらない');
}

// 交差点でスピン
{
  // 席0（ななめ1本目）と席1（ななめ2本目）を、同じ時刻に交差点へ着くように置く
  const s0 = started(2, 11);
  const s = clone(s0);
  const L0 = s.lane[0];
  const L1 = s.lane[1];
  const atU = (L, g, u) => {
    const base = SEGS[L].slice(0, g).reduce((x, y) => x + y, 0) + u;
    return ((base - START) % LAP + LAP) % LAP;
  };
  // 交わる所の u（2本の直線の交点）を探す
  let best = null;
  for (let u0 = 300; u0 <= 500; u0 += 1) for (let u1 = 300; u1 <= 500; u1 += 1) {
    const a = diagXY(L0, 0, u0);
    const b = diagXY(L1, 4, u1);
    const dd = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (!best || dd < best.dd) best = { u0, u1, dd };
  }
  s.c[0].d = atU(L0, 0, best.u0 - 40);
  s.c[1].d = atU(L1, 4, best.u1 - 40);
  s.c[0].v = 8;
  s.c[1].v = 8;
  s.c[0].auto = true; // 押したままにする代わり（自動の運転は直線では押している）
  s.c[1].auto = true;
  let w = run(clone(s), 20);
  assert.ok(w.c[0].spin > 0 && w.c[1].spin > 0 && w.c[0].cr === 1 && w.c[1].cr === 1, 'スロットカー: 交差点で同時に通るとどちらもスピン');
  assert.ok(w.c[0].v === 0 && w.c[1].v === 0, 'スロットカー: スピンの間は止まる');
  w = run(w, w.t + SPIN_T + GHOST);
  assert.ok(w.c[0].cr === 1 && w.c[1].cr === 1, 'スロットカー: スピンのあとはすぐにはまたぶつからない');
  // ずらして通ればぶつからない
  const s2 = clone(s);
  s2.c[1].d = atU(L1, 4, best.u1 - 200);
  const w2 = run(clone(s2), 20);
  assert.ok(w2.c[0].cr === 0 && w2.c[1].cr === 0, 'スロットカー: 時刻がずれていればぶつからない');
  // 同じななめの直線どうしはぶつからない
  const s3 = clone(s);
  s3.c[1].d = atU(L1, 0, best.u0 - 40);
  const w3 = run(clone(s3), 30);
  assert.ok(w3.c[0].cr === 0, 'スロットカー: 同じ向きの車線どうしはぶつからない');
}

// 決着と順位
{
  const s = clone(started(3, 13, { laps: 3 }));
  s.c[0].d = 3 * LAP - 2;
  s.c[0].v = 5;
  s.c[1].d = 1000;
  s.c[2].d = 2000;
  const w = run(clone(s), 5);
  assert.equal(w.phase, 'end', 'スロットカー: 先に決めた周回を走ったら終わる');
  const res = G.result(w);
  assert.deepEqual(res.ranking, [0, 2, 1], 'スロットカー: 走った長さの順');
  assert.deepEqual(res.winners, [0]);
  assert.equal(res.done, true);
  assert.deepEqual(seatPoints(res, 3), [2, 0, 1], 'スロットカー: 順位で点（成績表）');
  assert.equal(advTarget(s), 1, 'スロットカー: 決着する時刻までしか進めない');
  // だれも走らなければ打ち切る
  const idle = run(clone(started(2, 13, { laps: 3 })), limitOf(3) + 10);
  assert.ok(idle.phase === 'end' && idle.t === limitOf(3), 'スロットカー: だれも走らなければ周回 × 30秒で打ち切る');
  assert.equal(G.result(idle).done, false);
}

// 自動の運転（CPU）
{
  let s = G.init(2, 21);
  assert.deepEqual(G.cpu(s, 1), { t: 'auto' }, 'スロットカー: CPU は自動にする手を出す');
  s = G.apply(s, { p: 1, t: 'auto' });
  assert.ok(s.c[1].auto, 'スロットカー: 始まる前に自動にできる');
  assert.equal(G.cpu(s, 1), null, 'スロットカー: 一度自動にしたら手を出さない');
  assert.equal(G.apply(s, { p: 1, t: 'auto' }), null, 'スロットカー: 2回目の自動にする手は弾く');
  s = advTo(go(s), 200);
  assert.ok(s.c[1].d > 300 && s.c[0].d === 0, 'スロットカー: 自動の車は手を送らなくても走る');
  const back = th(s, 1, [s.t]);
  assert.ok(back && !back.c[1].auto, 'スロットカー: 人が押したら自動が外れる（戻ってきた人）');
}

// 同じ手の一覧から同じ局面（進め方を細かくしても同じ）
{
  let a = G.init(4, 31);
  for (let p = 1; p < 4; p++) a = G.apply(a, { p, t: 'auto' });
  a = go(a);
  let b = a;
  a = th(a, 0, [5, 90, 140, 260]);
  b = th(b, 0, [5, 90, 140, 260]);
  a = advTo(a, 600);
  for (let t = 1; t <= 600; t++) b = adv(b, t);
  assert.ok(same({ ...a, k: 0 }, { ...b, k: 0 }), 'スロットカー: 時計を一度に進めても1つずつ進めても同じ局面（手の数 k のほか）');
  const c = run(clone(a), 900);
  const d = run(clone(a), 900);
  assert.ok(same(c, d), 'スロットカー: 同じ局面から同じ計算');
}

// CPU どうし・人の真似との強さ
function human(s, p, tgt, rt, hist) {
  const c = s.c[p];
  const [g, , rem] = segOf(s.lane[p], posOf(c.d));
  const T = VLIM * tgt;
  const want = isArc(g) ? (c.v < T ? 1 : 0) : c.v * c.v - T * T > 2 * (DRAG0 + DRAGK * T) * rem ? 0 : 1;
  hist.push(want);
  return hist.length > rt ? hist[hist.length - 1 - rt] : 0;
}
function race(n, seed, humans, laps = 5) {
  let s = G.init(n, seed, { rules: { laps } });
  for (let p = 0; p < n; p++) if (!humans[p]) s = G.apply(s, { p, t: 'auto' });
  s = go(s);
  const hist = humans.map(() => []);
  const cur = humans.map(() => 0);
  while (s.phase === 'play') {
    for (let p = 0; p < n; p++) {
      if (!humans[p]) continue;
      const w = human(s, p, humans[p].tgt, humans[p].rt, hist[p]);
      if (w !== cur[p]) { cur[p] = w; s = th(s, p, [s.t]); }
    }
    s = adv(s, s.t + 1);
  }
  return s;
}
{
  const N = QUICK ? 8 : 30;
  let tot = 0;
  let dr = 0;
  let cr = 0;
  for (let i = 0; i < N; i++) {
    const s = race(4, 500 + i, [null, null, null, null]);
    assert.ok(s.c.some((c) => c.d >= 5 * LAP), 'スロットカー: CPU どうしで最後まで走る');
    tot += s.t;
    dr += s.c.reduce((x, c) => x + c.dr, 0);
    cr += s.c.reduce((x, c) => x + c.cr, 0);
  }
  const sec = (tot / N) * 0.02;
  if (STATS) console.log(`スロットカー CPU4台5周: 平均 ${sec.toFixed(1)}秒・飛び出し ${(dr / N / 20).toFixed(2)}回/台/周・スピン ${(cr / N / 4).toFixed(2)}回/台`);
  assert.ok(sec > 30 && sec < 50, `スロットカー: CPU どうしの5周は 30〜50秒（${sec.toFixed(1)}秒）`);
  assert.ok(dr > 0, 'スロットカー: CPU もときどき飛び出す（弱め）');
  let good = 0;
  let wild = 0;
  for (let i = 0; i < N; i++) {
    if (G.result(race(2, 900 + i, [{ tgt: 0.99, rt: 8 }, null])).winners[0] === 0) good++;
    if (G.result(race(2, 900 + i, [{ tgt: 1.05, rt: 12 }, null])).winners[0] === 0) wild++;
  }
  if (STATS) console.log(`スロットカー 人の真似 対 CPU: 攻める人 ${good}/${N} 勝ち・無茶な人 ${wild}/${N} 勝ち`);
  assert.ok(good >= N * 0.8, 'スロットカー: 限界の近くで走る人は CPU にたいてい勝つ（CPU は弱め）');
  assert.ok(wild <= N * 0.3, 'スロットカー: カーブで飛ばしすぎる人は飛び出して負ける');
}

// まとめて送る間隔とホストの待ち（人の数で決まる。CPU の車は数えない）
{
  let s = G.init(4, 51);
  assert.deepEqual([sendMsOf(s), lagOf(s)], [1143, 78], 'スロットカー: 人4人なら 1.14秒ごとにまとめ、ホストは 1.54秒待つ');
  s = G.apply(G.apply(s, { p: 2, t: 'auto' }), { p: 3, t: 'auto' });
  assert.deepEqual([humansOf(s), sendMsOf(s)], [2, 571], 'スロットカー: 人2人なら 0.57秒ごと（CPU は数えない）');
  s = G.apply(s, { p: 1, t: 'auto' });
  assert.equal(sendMsOf(s), 300, 'スロットカー: いちばん短くて 0.3秒');
  // ゲストの時計はホストより前にあることがある: 局面より「2秒＋いちばん長い待ち」先の時刻まで、詰めずにそのまま効かせる
  assert.ok(AHEAD >= HORIZON + lagOf(G.init(4, 1)), 'スロットカー: 先すぎる時刻を詰める幅は、ホストが進める長さ＋待ちより広い');
}

// 受け付けの小さな約束（addToggles を直接）
{
  const s = clone(started(2, 41));
  assert.equal(addToggles(s, 0, -1, [0]), false, 'スロットカー: 負の回数は弾く');
  assert.equal(addToggles(s, 0, 0, []), false, 'スロットカー: 空の手は弾く');
  assert.equal(addToggles(s, 0, 0, [3, 2]), false, 'スロットカー: 時刻が戻る手は弾く');
  assert.equal(s.c[0].f, 0, 'スロットカー: 弾いた手は局面を変えない');
  assert.ok(VTOP > VLIM, 'スロットカー: 直線ではカーブより速く走れる');
  assert.equal(rankOf(s).length, 2);
}

console.log('slotcar-logic OK');
