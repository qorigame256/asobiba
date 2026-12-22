// 競馬の予想（2026-12-22）の、画面に頼らない部分の確認（node tools/probes/keiba-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   馬とコース（種で決まる・得意は3頭ずつ）・当たりやすさ（いちばん条件の良い馬の1着が3回に1回ほど）・倍率（賭けた人が多いほど低い）・賭けの受け付け・
//   進行と点（レースが終わるまで足さない・2レース目から+10）・同じ手の一覧から同じ局面・CPU・走る絵の着順とゴールの時刻・追い込みの割合。
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { makeHorses, makeRace, makeOrder, weightOf, oddsOf, oddsText, WEIGHT, START, BONUS, HORSES } from '../../app/js/games/keiba.js';
import { racePlan, clockOf, posOf, orderAt, goalMs, raceMs } from '../../app/js/games/keiba-draw.js';

const G = GAMES.keiba;
const go = (s, m) => { const t = G.apply(s, m); assert.ok(t, '競馬の予想: 受け付けるはずの手 ' + JSON.stringify(m)); return t; };
const sum = (a) => a.reduce((x, y) => x + y, 0);
const bet = (p, b, r = 0) => ({ p, t: 'bet', r, b });

// 馬・コース・着順
let best = 0, tail = 0, late = 0;
const N = 12000;
for (let i = 0; i < N; i++) {
  const seed = i * 7919 + 3, round = i % 8;
  const hs = makeHorses(seed), race = makeRace(seed, round), order = makeOrder(seed, round, hs, race);
  const w = hs.map((x, h) => weightOf(x, race, h));
  if (i < 200) {
    assert.deepEqual([makeHorses(seed), makeRace(seed, round), makeOrder(seed, round, hs, race)], [hs, race, order], '競馬の予想: 同じ種なら同じ馬・コース・着順');
    assert.equal(new Set(hs.map((x) => x.name)).size, HORSES, '競馬の予想: 6頭の名前は重ならない');
    assert.ok(hs.filter((x) => x.long).length === 3 && hs.filter((x) => x.surf === 'grass').length === 3, '競馬の予想: 得意は3頭ずつ');
    assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5], '競馬の予想: 着順に6頭が1回ずつ');
    assert.ok(w.every((v) => WEIGHT.includes(v)), '競馬の予想: 重みは表のどれか');
    // 走る絵
    const plan = racePlan(seed, round, order, race.long);
    assert.deepEqual(orderAt(plan, 1), order, '競馬の予想: ゴールの絵の並びは着順と同じ');
    assert.ok(Math.abs(clockOf(plan, goalMs(plan)) - 1) < 1e-9 && goalMs(plan) < raceMs(race.long), '競馬の予想: ゴールの時刻に1着がゴールする');
    assert.ok(Math.abs(posOf(plan, order[0], 1) - plan.L) < 1e-9, '競馬の予想: 1着の鼻先がゴールの線');
    for (let h = 0; h < HORSES; h++) for (let u = 0.01, a = 0; u <= 1.12; u += 0.01) { const b = posOf(plan, h, u); assert.ok(b >= a - 1e-9, '競馬の予想: 馬は後ろへ下がらない'); a = b; }
  }
  const top = Math.max(...w), low = Math.min(...w);
  const tops = w.filter((v) => v === top).length;
  if (w[order[0]] === top) best += 1 / tops;
  if (w[order[0]] === low) tail += 1 / w.filter((v) => v === low).length;
  if (orderAt(racePlan(seed, round, order, race.long), 0.78)[0] !== order[0]) late++;
}
assert.ok(best / N > 0.29 && best / N < 0.37, '競馬の予想: いちばん条件の良い馬の1着は3回に1回ほど ' + best / N);
assert.ok(tail / N > 0.04 && tail / N < 0.1, '競馬の予想: いちばん条件の悪い馬もときどき勝つ ' + tail / N);
assert.ok(late / N > 0.6 && late / N < 0.95, '競馬の予想: 直線の入り口では、1着になる馬の前に別の馬がいることが多い ' + late / N);

// 倍率
const none = [0, 0, 0, 0, 0, 0];
assert.deepEqual(oddsOf([none, none], 200), Array(6).fill(60), '競馬の予想: だれも賭けなければ全部6倍');
const od = oddsOf([[60, 0, 0, 0, 0, 0], [60, 10, 0, 0, 0, 0]], 400); // b = 20、全部で 130 + 120 = 250
assert.deepEqual(od, [17, 83, 125, 125, 125, 125], '競馬の予想: 賭けた人が多い馬ほど倍率が低い');
assert.equal(oddsText(83), '8.3倍');
assert.ok(oddsOf([[99999, 0, 0, 0, 0, 0]], 200).every((v) => v >= 11), '競馬の予想: いちばん低くて1.1倍');

// 賭けの受け付け
let s = G.init(3, 77, { rules: {} });
assert.deepEqual(s.pts, [START, START, START]);
assert.equal(G.apply(s, bet(0, [50, 51, 0, 0, 0, 0])), null, '競馬の予想: 持ち点より多くは賭けられない');
assert.equal(G.apply(s, bet(0, [-5, 10, 0, 0, 0, 0])), null, '競馬の予想: マイナスは賭けられない');
assert.equal(G.apply(s, bet(0, [1.5, 0, 0, 0, 0, 0])), null, '競馬の予想: 端数は賭けられない');
assert.equal(G.apply(s, bet(0, [1, 0, 0])), null, '競馬の予想: 6頭ぶんそろっていない手は弾く');
assert.equal(G.apply(s, bet(0, none, 1)), null, '競馬の予想: ほかのレースの賭けは弾く');
const win = makeOrder(77, 0, s.horses, s.race)[0];
const all = none.slice(); all[win] = 40; all[(win + 1) % 6] = 60;
s = go(s, bet(0, all));
assert.equal(G.apply(s, bet(0, all)), null, '競馬の予想: 同じ手が2回届いても2回目は弾く');
s = go(s, bet(1, none));
assert.equal(G.referee(s).key, 'bet0', '競馬の予想: 全員が決めるまでは時間を待つ');
const lose = none.slice(); lose[(win + 2) % 6] = 100;
s = go(s, bet(2, lose));
assert.equal(G.referee(s).key, 'all0', '競馬の予想: 全員が決めたら締め切る');
s = go(s, { p: -1, t: 'close' });
const gain = Math.floor((40 * s.last.odds[win]) / 10);
assert.deepEqual(s.last.gain, [gain, 0, 0], '競馬の予想: 1着の馬に賭けた分だけが増える');
assert.deepEqual(s.pts, [0, 100, 0], '競馬の予想: 締め切ったら賭けた点を引く');
assert.equal(G.apply(s, bet(1, none)), null, '競馬の予想: 締め切ったあとは賭けられない');
s = go(s, { p: -1, t: 'run' });
assert.deepEqual(s.pts, [0, 100, 0], '競馬の予想: レースが終わるまで、もらえる点を持ち点に足さない');
assert.ok(G.referee(s).ms > raceMs(s.race.long), '競馬の予想: レースの絵が終わってから結果にする');
s = go(s, { p: -1, t: 'done' });
assert.deepEqual(s.pts, [gain, 100, 0], '競馬の予想: レースが終わったら点が増える');
s = go(s, { p: -1, t: 'next' });
assert.deepEqual(s.pts, [gain + BONUS, 100 + BONUS, BONUS], '競馬の予想: 2レース目の前に全員が10点もらえる');
assert.ok(G.canAct(s, 2), '競馬の予想: 0点になった人も次のレースで賭けられる');

// 最後まで（レースの数・同じ手から同じ局面・CPU）
for (const [n, rounds, seed] of [[2, 3, 5], [4, 5, 6], [10, 8, 9]]) {
  const now = performance.now.bind(performance);
  let shift = 0;
  performance.now = () => now() + shift; // CPU が決めるまでの待ちを飛ばす
  let t = G.init(n, seed, { rules: { rounds } });
  const moves = [];
  for (let k = 0; !G.result(t); k++) {
    assert.ok(k < 400, '競馬の予想: 終わらない');
    for (let p = 0; p < n; p++) { G.cpu(t, p); }
    shift += 20000;
    let m = null;
    for (let p = 0; p < n && !m; p++) { const c = G.cpu(t, p); if (c) m = { ...c, p }; }
    m ??= { ...G.referee(t).move, p: -1 };
    if (m.t === 'bet') assert.ok(sum(m.b) <= Math.max(1, t.pts[m.p] * 0.5) && (t.pts[m.p] === 0 || sum(m.b) > 0), '競馬の予想: CPU は持ち点の半分までを賭ける');
    moves.push(m);
    t = go(t, m);
    assert.ok(t.pts.every((v) => Number.isInteger(v) && v >= 0), '競馬の予想: 持ち点は0以上の整数');
  }
  performance.now = now;
  assert.equal(t.log.length, rounds, '競馬の予想: 決めた数のレースで終わる');
  assert.deepEqual(moves.reduce((a, m) => G.apply(a, m), G.init(n, seed, { rules: { rounds } })), t, '競馬の予想: 同じ手の一覧から同じ局面');
  const r = G.result(t);
  assert.deepEqual(r.winners, t.pts.map((v, p) => (v === Math.max(...t.pts) ? p : -1)).filter((p) => p >= 0), '競馬の予想: 持ち点のいちばん多い人の勝ち');
}
console.log('keiba OK');
