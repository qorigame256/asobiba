// 闇鍋（2026-12-22）の、画面に頼らない部分の確認（node tools/probes/yaminabe-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   配る具と鍋の中身・受け付け・進行と点（引き上げ終わるまで足さない）・ごほうびと減点・同じ手の一覧から同じ局面・CPU・変な物を入れる損得。
import assert from 'node:assert/strict';
import { chars } from '../../app/js/games/yaminabe-draw.js';
import { GAMES } from '../../app/js/games/index.js';
import { makeHands, makePot, baseWeird, valueOf, isWeird, labelOf, FOODS, WEIRD, PER, PRIZE, LEFT } from '../../app/js/games/yaminabe.js';
import { ITEMS } from '../../app/js/games/yaminabe-draw.js';
import { mulberry32 } from '../../app/js/games/util.js';

const G = GAMES.yaminabe;
const go = (s, m) => { const t = G.apply(s, m); assert.ok(t, '闇鍋: 受け付けるはずの手 ' + JSON.stringify(m)); return t; };
const host = (t) => ({ p: -1, t });
assert.deepEqual([...FOODS, ...WEIRD].map(([k]) => k).sort(), [...ITEMS].sort(), '闇鍋: どの具にも絵がある');

// 配る具と鍋の中身
let bad = 0, all = 0;
for (let i = 0; i < 3000; i++) {
  const n = 2 + (i % 9), seed = i * 7919 + 1, r = i % 8;
  const hands = makeHands(seed, r, n);
  assert.ok(hands.every((h) => h.length === 3 && h.filter(isWeird).length === 1 && h.filter((k) => valueOf(k) >= 3).length === 1), '闇鍋: 配る3つは高い具・安い具・変な物が1つずつ');
  const puts = hands.map((h, p) => h[(p + i) % 3]);
  const pot = makePot(seed, r, puts);
  assert.equal(pot.length, PER * n, '闇鍋: 鍋の具は人数の7倍');
  puts.forEach((k, p) => assert.deepEqual(pot.filter((x) => x.by === p), [{ k, by: p }], '闇鍋: 入れた具が入れた人の名前つきで1つずつ入っている'));
  assert.equal(pot.filter((x) => x.by < 0 && isWeird(x.k)).length, baseWeird(n), '闇鍋: ゲームが足す変な物の数は画面に出す数と同じ');
  bad += pot.filter((x) => isWeird(x.k)).length; all += pot.length;
}
assert.ok(bad / all > 0.15 && bad / all < 0.24, '闇鍋: 変な物は5つに1つほど ' + bad / all);

// 受け付け
let s = G.init(3, 5, { rules: {} });
const put = (p, i, r = 0) => ({ p, t: 'put', r, i });
assert.equal(G.apply(s, put(0, 3)), null, '闇鍋: 手元に無い具は入れられない');
assert.equal(G.apply(s, put(0, 0, 1)), null, '闇鍋: ほかの回の手は弾く');
s = go(s, put(0, 0));
assert.equal(G.apply(s, put(0, 1)), null, '闇鍋: 同じ人の2回目は弾く');
assert.equal(G.referee(s).key, 'put0');
s = go(s, host('lid'));
assert.ok([1, 2].every((p) => valueOf(s.hands[p][s.puts[p]]) >= 3), '闇鍋: 選ばなかった人は高い具を入れる');
assert.equal(s.drawn.length, 3, '闇鍋: 最初の1口は全員が食べる');
assert.deepEqual([s.bank, s.out, s.prize], [[0, 0, 0], [null, null, null], [0, 0, 0]], '闇鍋: 引き上げ終わるまで、点もアウトも局面に入れない');

// 進行と点を、鍋の中身を決めて確かめる
const lab = (pot, n = 2, extra = {}) => ({ ...go(G.init(n, 9, { rules: { rounds: 3 } }), host('lid')), pot, drawn: pot.slice(0, n).map((x, p) => ({ p, ...x })), ...extra });
const it = (k, by = -1) => ({ k, by });
const eat = (p, k, v) => ({ p, t: 'eat', r: 0, k, go: v });
let t = lab([it('niku'), it('negi'), it('ebi'), it('nagagutsu', 0), it('tofu'), it('taiya', 1), it('negi')]);
t = go(t, host('took'));
assert.deepEqual([t.bank, t.pts, t.phase], [[5, 1], [0, 0], 'eat'], '闇鍋: 食べた点はその回の点に入り、合計にはまだ入らない');
assert.equal(G.apply(t, eat(0, 2, true)), null, '闇鍋: ほかの口の手は弾く');
t = go(t, eat(0, 1, true));
assert.equal(G.apply(t, eat(0, 1, false)), null, '闇鍋: 決めたあとは変えられない');
t = go(go(t, eat(1, 1, true)), host('close'));
assert.deepEqual(t.drawn.map((x) => x.k), ['ebi', 'nagagutsu'], '闇鍋: 鍋の順に1つずつ引く');
t = go(t, host('took'));
assert.deepEqual([t.bank, t.out], [[9, 0], [null, 'bust']], '闇鍋: 変な物を引いたらその回の点が消えて、その回は終わり');
assert.equal(t.prize[0], PRIZE, '闇鍋: 入れた変な物をほかの人が引いたら、ごほうび');
assert.equal(G.canAct(t, 1), false, '闇鍋: アウトの人はもう決められない');
t = go(t, host('close'));
assert.equal(t.phase, 'shown', '闇鍋: 決めなかった人は「ごちそうさま」');
assert.deepEqual(t.last, { gain: [9 + PRIZE, -LEFT], left: [0, LEFT] }, '闇鍋: 鍋に残った変な物は、入れた人の減点');
assert.deepEqual(t.pts, [9 + PRIZE, -LEFT]);
t = go(t, host('next'));
assert.deepEqual([t.round, t.phase, t.bank, t.pts], [1, 'put', [0, 0], [9 + PRIZE, -LEFT]], '闇鍋: 次の回は合計だけ引き継ぐ');
t = go(lab([it('nagagutsu', 0), it('taiya', 0), it('ebi')]), host('took'));
assert.equal(t.prize[0], PRIZE, '闇鍋: 自分で入れた変な物を自分で引いても、ごほうびは無い');
assert.equal(t.phase, 'shown', '闇鍋: 全員アウトならその回は終わり');
t = go(lab([it('ebi'), it('ebi'), it('ebi')]), host('took'));
assert.equal(t.phase, 'shown', '闇鍋: 残りが食べる人数より少なければその回は終わり');

// 最後まで（CPU だけで打つ・回数・同じ手から同じ局面）。CPU は Math.random を使うので種で固定する
const real = Math.random, now = performance.now.bind(performance);
let shift = 0, bites = 0, rounds = 0;
performance.now = () => now() + shift;
try {
  Math.random = mulberry32(20261222);
  for (let q = 0; q < 60; q++) {
    const n = 2 + (q % 9), rules = { rounds: [3, 5, 8][q % 3] };
    let u = G.init(n, 1000 + q, { rules });
    const moves = [];
    for (let k = 0; !G.result(u); k++) {
      assert.ok(k < 2000, '闇鍋: 終わらない');
      for (let p = 0; p < n; p++) G.cpu(u, p);
      shift += 20000;
      let m = null;
      for (let p = 0; p < n && !m; p++) { const c = G.cpu(u, p); if (c) m = { ...c, p }; }
      m ??= { ...G.referee(u).move, p: -1 };
      moves.push(m);
      u = go(u, m);
      if (u.last && m.p === -1) { bites += u.taken.length / n; rounds++; }
    }
    assert.equal(u.round + 1, rules.rounds, '闇鍋: 決めた回数で終わる');
    assert.deepEqual(moves.reduce((a, m) => G.apply(a, m), G.init(n, 1000 + q, { rules })), u, '闇鍋: 同じ手の一覧から同じ局面');
    assert.deepEqual(G.result(u).winners, u.pts.map((v, p) => (v === Math.max(...u.pts) ? p : -1)).filter((p) => p >= 0), '闇鍋: 合計点のいちばん多い人の勝ち');
  }
} finally { Math.random = real; performance.now = now; }
assert.ok(bites / rounds > 1.8 && bites / rounds < 4.5, '闇鍋: CPU は1口でやめず、食べすぎもしない ' + bites / rounds);
assert.ok([...FOODS, ...WEIRD].every(([k]) => labelOf(k)));
// 鍋のまわりの名前を縮めるとき、絵文字を半分に切らない（2026-12-22 の点検）
assert.deepEqual(chars('さく🌸👨‍👩‍👧'), ['さ', 'く', '🌸', '👨‍👩‍👧'], '闇鍋: 名前は見た目の1文字ずつに分ける');
console.log('yaminabe OK 1人あたりの口数', (bites / rounds).toFixed(2));
