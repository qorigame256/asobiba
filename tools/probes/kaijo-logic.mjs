// 爆弾解除（2026-12-28）の、画面に頼らない部分の確認（node tools/probes/kaijo-logic.mjs。1秒ほど。tools/test-logic.mjs からも流す）。
// 説明書の「字」だけを読んで答えを出し直し（ゲームの判定の関数は使わない）、ゲームの答えと同じかを全部の爆弾で見る。
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { since } from '../../app/js/games/party.js';
import { makeBomb, manualHtml, leftSec, cpuPlan, limitOf, timeParts, MISS_MS } from '../../app/js/games/kaijo.js';

const G = GAMES.kaijo;
const W = { 赤い: 'r', 青い: 'b', 黄色い: 'y', 白い: 'w', 黒い: 'k' }, COL = '(赤い|青い|黄色い|白い|黒い)';
const cnt = (a, c) => a.filter((x) => x === c).length;
function readWire(w, x) {
  let m;
  if (x === 'どれでもない') return true;
  if ((m = x.match(new RegExp(`^${COL}線がちょうど(\\d)本$`)))) return cnt(w, W[m[1]]) === +m[2];
  if ((m = x.match(new RegExp(`^${COL}線が無い$`)))) return !w.includes(W[m[1]]);
  if ((m = x.match(new RegExp(`^いちばん上が${COL}線$`)))) return w[0] === W[m[1]];
  if ((m = x.match(new RegExp(`^いちばん下が${COL}線$`)))) return w.at(-1) === W[m[1]];
  if ((m = x.match(new RegExp(`^${COL}線が${COL}線より多い$`)))) return cnt(w, W[m[1]]) > cnt(w, W[m[2]]);
  if (x === '同じ色の線がとなり合う') return w.some((c, i) => c === w[i + 1]);
  throw new Error('読めない行: ' + x);
}
function readCut(w, x) {
  let m;
  if ((m = x.match(/^上から(\d)本目$/))) return m[1] - 1;
  if ((m = x.match(new RegExp(`^いちばん上の${COL}線$`)))) return w.indexOf(W[m[1]]);
  if ((m = x.match(new RegExp(`^いちばん下の${COL}線$`)))) return w.lastIndexOf(W[m[1]]);
  throw new Error('読めない操作: ' + x);
}
function readBtn(b, x) {
  let m;
  if (x === 'どれでもない') return true;
  if ((m = x.match(new RegExp(`^ボタンが${COL}$`)))) return b.c === W[m[1]];
  if ((m = x.match(/^「(.)」と書いてある$/))) return b.w === m[1];
  if ((m = x.match(/^ボタンの上のランプが(\d)つ以上光る$/))) return b.l >= +m[1];
  if ((m = x.match(/^ボタンの上の光るランプが(\d)つ以下$/))) return b.l <= +m[1];
  if ((m = x.match(new RegExp(`^${COL}ボタンで「(.)」$`)))) return b.c === W[m[1]] && b.w === m[2];
  throw new Error('読めない行: ' + x);
}
const L = { 赤: 'r', 青: 'b', 緑: 'g', 消灯: 'o' };
const hits = {};
for (const [level, mods] of [['easy', 2], ['normal', 3], ['hard', 4]]) {
  for (let seed = 1; seed <= 1500; seed++) {
    const bomb = makeBomb(seed * 977, level);
    assert.equal(bomb.length, mods, '爆弾解除: 仕掛けの数');
    assert.equal(new Set(bomb.map((m) => m.t)).size, mods, '爆弾解除: 同じ仕掛けは1つの爆弾に1つ');
    for (const m of bomb) {
      const html = manualHtml(m);
      const rows = [...html.matchAll(/<li><span>(.*?)<\/span><b>(.*?)<\/b><\/li>/g)].map((x) => [x[1], x[2]]);
      let ans;
      if (m.t === 'wire') ans = readCut(m.wires, rows.find(([x]) => readWire(m.wires, x))[1]);
      if (m.t === 'button') ans = +rows.find(([x]) => readBtn(m, x))[1].match(/^(\d)回$/)[1];
      if (m.t === 'keys') {
        const cols = [...html.matchAll(/<div>(<span>.*?)<\/div>/g)].map((x) => [...x[1].matchAll(/<span>(.*?)<\/span>/g)].map((y) => y[1]));
        const fit = cols.filter((c) => m.keys.every((k) => c.includes(k)));
        assert.equal(fit.length, 1, '爆弾解除: 4つの記号が全部ある列は1つだけ');
        ans = fit[0].filter((k) => m.keys.includes(k));
        assert.notDeepEqual(ans, m.keys, '爆弾解除: 記号は左から押すだけでは解けない');
      }
      if (m.t === 'sw') {
        const up = rows.find(([, b]) => b === 'スイッチを上')[0].replace('ランプが ', '').split('・').map((x) => L[x]);
        const flip = html.includes('★の付いたスイッチは上下が逆');
        assert.equal(flip, m.star.includes(true), '爆弾解除: ★があるときだけ説明書に書く');
        ans = m.lamps.map((c, i) => up.includes(c) !== m.star[i]);
        assert.notDeepEqual(ans, m.start, '爆弾解除: スイッチは始めから合っていない');
      }
      assert.deepEqual(ans, m.ans, `爆弾解除: 説明書の字のとおりに解いた答えと同じ（${m.t}）`);
      if (m.rows) { const k = `${level}:${m.t}`; (hits[k] ??= Array(m.rows.length).fill(0))[m.hit] += 1; }
    }
  }
}
// どの行も答えになる（1行目だけ読めば解ける、とならない）
for (const [k, a] of Object.entries(hits)) { const sum = a.reduce((x, y) => x + y); assert(a.every((v) => v / sum > 0.5 / a.length), `爆弾解除: 答えの行がかたよらない ${k} ${a}`); }

// 進行と点
const go = (s, m, ok = true) => { const t = G.apply(s, m); assert.equal(!!t, ok, `爆弾解除: ${ok ? '受け付ける' : '弾く'} ${JSON.stringify(m)}`); return t ?? s; };
let s = G.init(3, 9, { rules: {} });
assert.equal(s.qs.length, 3); assert.equal(limitOf(s), 90000);
s = go(s, { p: -1, t: 'next' });
assert.equal(leftSec(90000, 55000, 0), 35, '爆弾解除: 残った秒数が点');
assert.equal(leftSec(90000, 55000, 2), 15, '爆弾解除: まちがい1回で10秒減る');
s = go(s, { p: 0, t: 'at', q: 0, k: 1, x: 0 });
go(s, { p: 0, t: 'at', q: 0, k: 1, x: 0 }, false); // 同じ手の2回目
s = go(s, { p: 0, t: 'at', q: 0, k: 1, x: 2 });
go(s, { p: 0, t: 'done', q: 0, ms: 40000, x: 1 }, false); // まちがいを減らして送れない
go(s, { p: 0, t: 'done', q: 0, ms: 70000, x: 2 }, false); // 自分の時計がもう0
go(s, { p: 0, t: 'done', q: 1, ms: 40000, x: 2 }, false);
s = go(s, { p: 0, t: 'done', q: 0, ms: 40000, x: 2 });
go(s, { p: 0, t: 'boom', q: 0 }, false);
for (const [x, want] of [[undefined, 0], [1, 1], [9, 9], [10, 0], [1.5, 0]]) assert.equal(G.apply(s, { p: 1, t: 'boom', q: 0, x }).miss[1], want, `爆弾解除: 爆発の手に載せた、最後のまちがいの数（${x}）`); // 90秒なら、9回目で0になる
s = go(s, { p: 1, t: 'boom', q: 0 });
s = go(s, { p: -1, t: 'close' });
assert.deepEqual(s.scores, [30, 0, 0], '爆弾解除: 爆発した人と締め切りまでに解けなかった人は0点');
assert.deepEqual(s.last.winners, [0]);
for (let i = 0; i < 2; i++) { s = go(s, { p: -1, t: 'next' }); s = go(s, { p: -1, t: 'close' }); }
s = go(s, { p: -1, t: 'next' });
assert.deepEqual(G.result(s), { winners: [0], scores: [30, 0, 0] });

// CPU: 仕掛けの数に見合った時間で、制限時間の中に収まる
for (const level of ['easy', 'normal', 'hard']) {
  const s1 = G.init(4, 77, { rules: { level } });
  let sum = 0, n = 0;
  for (let q = 0; q < 200; q++) { const c = cpuPlan(s1, q, q % 4); sum += Math.max(0, leftSec(limitOf(s1), c.at, c.miss)); n++; }
  console.log(`kaijo ${level} CPU の平均の点`, (sum / n).toFixed(1), '/', limitOf(s1) / 1000);
  assert(sum / n > 15 && sum / n < limitOf(s1) / 1000 * 0.5, '爆弾解除: CPU は弱めで、点も取る');
}
assert.equal(MISS_MS, 10000);
// 結果の棒（UI・UX の39回目）: 3つを足すと持っていた秒・残りは点・爆発した人は残り0・うばった秒とうばわれた秒も入る
{
  const s = { level: 'normal', miss: [0, 1, 2, 9, 0], last: { pts: [70, 60, 0, 0, 1] }, adj: [9000, -9000, 0, 0, -9000] };
  const t = s.miss.map((_, p) => timeParts(s, p));
  t.forEach((x, p) => { assert.equal(x.used + x.miss + x.left, x.all, `棒の合計 ${p}`); assert.equal(x.left, s.last.pts[p], `棒の残り ${p}`); assert.ok(x.used >= 0 && x.miss >= 0); });
  assert.deepEqual(t[0], { used: 29, miss: 0, left: 70, all: 99 }, 'うばった人の棒');
  assert.deepEqual(t[1], { used: 11, miss: 10, left: 60, all: 81 }, 'まちがえて、うばわれた人の棒');
  assert.deepEqual(t[2], { used: 70, miss: 20, left: 0, all: 90 }, '爆発した人の棒');
  assert.deepEqual(timeParts({ ...s, adj: undefined }, 0), { used: 20, miss: 0, left: 70, all: 90 }, '時間をうばう なしの棒');
}
// 人の席を途中から代わった CPU（own = false）は、その人のまちがいだけを引き継ぐ: 残り時間があるのに爆発しない・まちがいを足さない（足すと、戻った人の解除が弾かれて0点になった）
{
  const real = performance.now;
  let clock = 1e6, seen = 5e8;
  performance.now = () => clock;
  try {
    for (const level of ['easy', 'normal', 'hard']) for (let i = 0; i < 60; i++) for (const left of [5000, 9000, 30000]) {
      let s = G.apply(G.init(2, 300 + i * 17, { rules: { level } }), { p: -1, t: 'next' });
      if (i % 2) s = G.apply(s, { p: 1, t: 'at', q: 0, k: 1, x: 1 });
      const was = s.miss[1];
      s = { ...s, seed: (seen += 1) }; // 時計は問題ごとに1回だけ始まるので、場面ごとに種を変える
      since(`kaijo:${s.seed}:0`);
      clock += limitOf(s) - was * MISS_MS - left;
      const took = clock;
      for (let t = 0; t < left && s.left[1] === null; t += 250) {
        clock += 250;
        const m = G.cpu(s, 1, s.rules, took, false);
        if (!m) continue;
        assert.ok(m.t !== 'boom' && m.x === was, `爆弾解除: 代わった CPU が、残り${(left - t) / 1000}秒で ${JSON.stringify(m)}（${level}）`);
        s = G.apply(s, { ...m, p: 1 });
      }
      assert.ok(s.left[1] > 0, '爆弾解除: 代わった CPU は、残り時間の中で解除する');
      clock += 1e6;
    }
  } finally { performance.now = real; }
}
console.log('kaijo OK', JSON.stringify(hits));
