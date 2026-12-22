// UI・UX の37回目（2026-12-22）の、画面に頼らない部分の確認（node tools/probes/uiux37-logic.mjs。1秒ほど。tools/test-logic.mjs からも流す）。
//   競馬の予想: 来たら いくら・差し引き・「賭けてない！」が、実際に動いた点と合うか。闇鍋: 入れた具がどうなったかが、実際のごほうびと減点に合うか。
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { payOf, netOf, bluffed } from '../../app/js/games/keiba.js';
import { fateOf, eaterOf, isWeird, LEFT } from '../../app/js/games/yaminabe.js';
import { mulberry32 } from '../../app/js/games/util.js';

const K = GAMES.keiba, Y = GAMES.yaminabe;
const go = (G, s, m) => { const t = G.apply(s, m); assert.ok(t, '37回目: 受け付けるはずの手 ' + JSON.stringify(m)); return t; };
const host = (t) => ({ p: -1, t });
let lies = 0, seen = { ate: 0, self: 0, left: 0, fed: 0 };
for (let i = 0; i < 300; i++) {
  const n = 2 + (i % 9), rnd = mulberry32(i + 1), hidden = i % 2 ? 'on' : 'off';
  let s = K.init(n, i * 31 + 7, { rules: { hidden } });
  if (hidden === 'on') { for (let p = 0; p < n; p++) if (p !== 1 || i % 4 === 1) s = go(K, s, { p, t: 'tip', r: 0, h: Math.floor(rnd() * 6) }); s = go(K, s, host('tips')); }
  const before = s.pts.slice();
  for (let p = 0; p < n; p++) s = go(K, s, { p, t: 'bet', r: 0, b: Array.from({ length: 6 }, () => (rnd() < 0.4 ? Math.floor(rnd() * 16) : 0)) });
  assert.ok(before.every((_, p) => !bluffed(s, p)), '37回目 競馬: 締め切るまでは「賭けてない」が分からない');
  s = go(K, s, host('close'));
  for (let p = 0; p < n; p++) {
    const lie = hidden === 'on' && s.tips[p] >= 0 && s.bets[p][s.tips[p]] === 0;
    assert.equal(bluffed(s, p), lie, '37回目 競馬: おすすめの馬に1点も賭けていない人だけに印が付く');
    lies += lie;
  }
  const won = s.last.order[0], mid = s.pts.slice(), pay = before.map((_, p) => payOf(s.last, p, won));
  s = go(K, go(K, s, host('run')), host('done'));
  assert.deepEqual(s.pts, mid.map((v, p) => v + pay[p]), '37回目 競馬: 「来たら +◯」は、その馬が勝ったときに足される点と同じ');
  assert.deepEqual(before.map((_, p) => netOf(s.last, p)), s.pts.map((v, p) => v - before[p]), '37回目 競馬: 差し引きは、賭ける前からの持ち点の動きと同じ');

  let y = Y.init(n, i * 17 + 3, { rules: { aan: i % 3 ? 'on' : 'off' } });
  for (let p = 0; p < n; p++) y = go(Y, y, { p, t: 'put', r: 0, i: Math.floor(rnd() * 3) });
  y = go(Y, go(Y, y, host('lid')), host('took'));
  while (y.phase === 'eat') {
    for (let p = 0; p < n; p++) {
      if (!Y.canAct(y, p)) continue;
      const to = y.out.findIndex((v, q) => v === null && q !== p);
      const feed = y.fed && !y.fed[p] && to >= 0 && rnd() < 0.3;
      y = go(Y, y, { p, t: 'eat', r: 0, k: y.bite, go: feed || rnd() < 0.8, ...(feed && { to }) });
    }
    y = go(Y, y, host('close'));
    if (y.phase === 'pull') y = go(Y, y, host('took'));
  }
  for (let p = 0; p < n; p++) {
    const f = fateOf(y, p), took = y.taken.find((x) => x.by === p);
    assert.equal(f.k, y.hands[p][y.puts[p]], '37回目 闇鍋: 自分が入れた具が出る');
    assert.equal(f.eater, took ? eaterOf(took) : null, '37回目 闇鍋: 食べた人（あーんなら食べさせられた人）が出る');
    assert.equal(f.pt, y.prize[p] - y.last.left[p], '37回目 闇鍋: 点の動きは、ごほうびと減点と同じ');
    if (!took) { seen.left += isWeird(f.k); if (isWeird(f.k)) assert.equal(f.pt, -LEFT); } else if (took.to !== undefined) seen.fed += 1; else if (f.eater === p) seen.self += isWeird(f.k); else seen.ate += isWeird(f.k);
  }
}
assert.ok(lies > 50 && Object.values(seen).every((v) => v > 5), '37回目: どの場面も何回か通っている ' + lies + JSON.stringify(seen));
console.log('uiux37-logic OK');
