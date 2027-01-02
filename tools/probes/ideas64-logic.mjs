// 2026-12-28 の64回目の案（6つの設定）の、画面に頼らない部分の確認（node tools/probes/ideas64-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   せりあい「出した札は次の人へ」・フラッシュ暗算「数字を持ち寄る」・色水づくり「みんながお手本」・爆弾解除「時間をうばう」・闇鍋「においをかぐ」・かべ置きレース「自分だけの門」
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { choicesOf, flashMs } from '../../app/js/games/anzan.js';
import { closeness, gapOf, mixColor, MAKE_DROPS } from '../../app/js/games/iromizu.js';
import { limitOf, leftSec, STEAL_MS } from '../../app/js/games/kaijo.js';
import { isWeird, smellOf, eaterOf } from '../../app/js/games/yaminabe.js';

const must = (g, s, m, why) => { const n = g.apply(s, m); assert.ok(n, `${g.name}: ${why}（手が通らない ${JSON.stringify(m)}）`); return n; };
const no = (g, s, m, why) => assert.equal(g.apply(s, m), null, `${g.name}: ${why}`);

// 進行役と CPU だけで最後まで打つ（時計は作り物。0.25秒ずつ進める）。最後に手の一覧から当て直して、同じ局面になるかも見る
const realNow = performance.now.bind(performance);
let clock = 1e6, autoNo = 0;
export function auto(g, n, seed, rules, see = () => {}) {
  performance.now = () => clock;
  try {
    let s = g.init(n, seed + ++autoNo * 1000, { rules }); // 種は呼ぶたびに変える（CPU の答える時刻は種と何問目かで覚えているので、同じ種で難しさだけ変えると、前の対局の覚えで動く）
    const first = s, moves = [];
    let key = null, at = 0;
    const put = (m) => { const a = s; s = g.apply(s, m); if (s) { moves.push(m); see(a, s, m); } else s = a; return s !== a; };
    for (let k = 0; k < 40000 && !g.result(s); k++) {
      clock += 250;
      for (let p = 0; p < n; p++) {
        if (g.result(s) || !g.canAct(s, p)) continue;
        const m = g.cpu(s, p, rules);
        if (m) assert.ok(put({ ...m, p }), `${g.name}: CPU の手が通る ${JSON.stringify(m)}`);
      }
      const r = !g.result(s) && g.referee?.(s);
      if (!r) { key = null; continue; }
      if (r.key !== key) { key = r.key; at = clock; } else if (clock - at >= r.ms) { assert.ok(put({ ...r.move, p: -1 }), `${g.name}: 進行の手が通る`); key = null; }
    }
    assert.ok(g.result(s), `${g.name}: ${n}人の CPU どうしが最後まで終わる`);
    assert.deepEqual(moves.reduce((x, m) => g.apply(x, m), first), s, `${g.name}: 手の一覧から当て直すと同じ局面になる`);
    return s;
  } finally { performance.now = realNow; }
}

// ---------- せりあい: 出した札は次の人へ ----------
{
  const G = GAMES.seri;
  let s = G.init(3, 5, { rules: { pass: true } });
  for (const [p, v] of [[0, 15], [1, 3], [2, 15]]) s = must(G, s, { p, t: 'bid', r: 0, v }, '1回目');
  const cnt = (p, v) => s.hands[p].filter((x) => x === v).length;
  assert.deepEqual([cnt(0, 15), cnt(1, 15), cnt(2, 15)], [1, 2, 0], 'せりあい: 出した札（打ち消した札も）が次の人の手札に入る');
  assert.deepEqual([cnt(1, 3), cnt(2, 3)], [0, 2], 'せりあい: 2人目の 3 が3人目へ');
  assert.ok(s.hands.every((h) => h.length === 15), 'せりあい: 手札の枚数は変わらない');
  s = must(G, s, { p: 1, t: 'bid', r: 1, v: 15 }, '2枚ある札');
  assert.equal(cnt(1, 15), 1, 'せりあい: 2枚あるうち1枚だけ減る');
  no(G, s, { p: 2, t: 'bid', r: 1, v: 15 }, '渡した札はもう出せない');
  let plain = G.init(3, 5);
  for (const [p, v] of [[0, 15], [1, 3], [2, 15]]) plain = G.apply(plain, { p, t: 'bid', r: 0, v });
  assert.deepEqual(plain.hands.map((h) => h.length), [14, 14, 14], 'せりあい: なしでは今までどおり減る');
  for (const rules of [{ pass: true }, { pass: true, two: true }, { pass: true, plus: true }]) for (const n of [2, 6]) auto(G, n, 11 + n, rules);
}

// ---------- フラッシュ暗算: 数字を持ち寄る ----------
{
  const G = GAMES.anzan;
  for (const level of ['easy', 'normal', 'hard', 'oni']) {
    for (const n of [2, 4, 10]) {
      let s = G.init(n, 77 + n, { rules: { level, bring: true, rounds: 5 } });
      const base = s.qs.map((x) => x.length)[0];
      s = must(G, s, { p: -1, t: 'next' }, '始め');
      assert.equal(s.phase, 'pick', 'フラッシュ暗算: 流れる前に選ぶ場面がある');
      no(G, s, { p: 0, t: 'ans', q: 0, v: 1, ms: 10 }, '選ぶ場面では答えられない');
      s = must(G, s, { p: 0, t: 'put', q: 0, i: 8 }, '数字を入れる');
      no(G, s, { p: 0, t: 'put', q: 0, i: 1 }, '2回は入れられない');
      s = must(G, s, { p: -1, t: 'go' }, 'まぜる');
      const nums = s.qs[0], by = s.by[0];
      assert.equal(nums.length, Math.max(base, n), 'フラッシュ暗算: 流れる数');
      assert.equal(flashMs(s) / nums.length, flashMs(G.init(2, 1, { rules: { level } })) / base, 'フラッシュ暗算: 流れる長さは数に合わせる');
      for (let p = 0; p < n; p++) assert.equal(by.filter((x) => x === p).length, 1, 'フラッシュ暗算: 全員の数字が1つずつ入る（選ばなかった人はくじ）');
      assert.equal(nums[by.indexOf(0)], choicesOf(s, 0)[8], 'フラッシュ暗算: 選んだ数字が入る');
      for (let p = 0; p < n; p++) assert.ok(choicesOf(s, p).includes(nums[by.indexOf(p)]), 'フラッシュ暗算: 入る数字は選べる9つのどれか');
      assert.equal(new Set(choicesOf(s, 1)).size, 9, 'フラッシュ暗算: 選べる数字は9つとも違う');
      s = must(G, s, { p: 0, t: 'ans', q: 0, v: nums.reduce((a, v) => a + v, 0), ms: 900 }, '答える');
      s = must(G, s, { p: -1, t: 'close' }, '締め切り');
      assert.equal(s.scores[0], 2, 'フラッシュ暗算: まぜたあとの合計が正解');
      s = must(G, s, { p: -1, t: 'next' }, '次の問題');
      assert.ok(s.phase === 'pick' && s.put.every((v) => v === null), 'フラッシュ暗算: 次の問題でも選び直す');
    }
    auto(G, 4, 3, { level, bring: true, rounds: 5 });
  }
  // むずかしいは、選べる9つが人ごとに違う。まぜたあとは同じ数字が続かない
  {
    const st = { ...G.init(4, 5, { rules: { level: 'hard', bring: true } }), q: 0 };
    assert.equal(new Set([0, 1, 2, 3].map((p) => choicesOf(st, p).join())).size, 4, 'フラッシュ暗算: むずかしいで選べる9つは人ごとに違う');
    for (let seed = 1; seed <= 40; seed++) {
      let s = must(G, G.init(4, seed, { rules: { level: 'easy', bring: true } }), { p: -1, t: 'next' }, '始め');
      for (let p = 0; p < 4; p++) s = must(G, s, { p, t: 'put', q: 0, i: p % 2 }, '1か2を入れる');
      const nums = must(G, s, { p: -1, t: 'go' }, 'まぜる').qs[0];
      assert.ok(nums.every((v, i) => !i || v !== nums[i - 1]), `フラッシュ暗算: まぜたあと、同じ数字が続かない（${nums}）`);
    }
  }
  const off = G.init(3, 9);
  assert.ok(!('put' in off) && !('by' in off) && G.apply(off, { p: -1, t: 'next' }).phase === 'open', 'フラッシュ暗算: なしでは今までと同じ');
}

// ---------- 色水づくり: みんながお手本 ----------
{
  const G = GAMES.iromizu;
  const paint = (s0, p, mix, r) => { // mix の滴を落として決定
    let s = s0;
    mix.forEach((v, c) => { for (let i = 0; i < v; i++) s = must(G, s, { p, t: 'drop', r, c, k: s.acts[p] }, '落とす'); });
    return must(G, s, { p, t: 'ok', r, k: s.acts[p] }, '決定');
  };
  let s = must(G, G.init(3, 4, { rules: { author: 'on' } }), { p: -1, t: 'next' }, '始め');
  assert.equal(s.phase, 'make', '色水づくり: 始めに作る場面');
  s = must(G, s, { p: 0, t: 'drop', r: -1, c: 0, k: 0 }, '1滴');
  no(G, s, { p: 0, t: 'ok', r: -1, k: 1 }, '1色だけではお手本にできない');
  s = paint(s, 0, [2, 1, 0, 0], -1); // 赤3・黄1
  let t = s;
  for (let i = 0; i < MAKE_DROPS; i++) t = must(G, t, { p: 1, t: 'drop', r: -1, c: i % 2, k: i }, '10滴まで');
  no(G, t, { p: 1, t: 'drop', r: -1, c: 0, k: MAKE_DROPS }, '11滴目は落とせない');
  s = paint(s, 1, [0, 2, 2, 0], -1);
  s = must(G, s, { p: -1, t: 'close' }, '締め切り'); // 3人目は何も作っていない
  assert.equal(s.targets.length, 3, '色水づくり: 1人1回');
  assert.deepEqual(s.authors.slice().sort(), [0, 1, 2], '色水づくり: 全員が1回ずつお手本の人');
  assert.deepEqual(s.targets[s.authors.indexOf(0)], [3, 1, 0, 0], '色水づくり: 作った色がお手本になる');
  assert.ok(s.targets[s.authors.indexOf(2)].filter((v) => v > 0).length >= 2, '色水づくり: 作らなかった人の分はくじの色');
  while (s.phase !== 'end') {
    const by = s.authors[s.q], q = s.q;
    assert.ok(!G.canAct(s, by), '色水づくり: お手本の人は作らない');
    const [a, b] = [0, 1, 2].filter((p) => p !== by);
    const before = s.scores.slice();
    s = paint(s, a, s.targets[q], q); // a はぴったり、b は何もしない
    s = must(G, s, { p: -1, t: 'close' }, '締め切り');
    assert.deepEqual([s.scores[a] - before[a], s.scores[b] - before[b], s.scores[by] - before[by]], [3, 0, 1], '色水づくり: 作れた人3点・作れなかった人の数がお手本の人の点');
    s = must(G, s, { p: -1, t: 'next' }, '次へ');
  }
  // 2人: 90%に届くかどうかで3点のやりとり
  for (const hit of [true, false]) {
    let d = must(G, G.init(2, 8, { rules: { author: 'on' } }), { p: -1, t: 'next' }, '始め');
    d = paint(paint(d, 0, [3, 1, 0, 0], -1), 1, [3, 1, 0, 0], -1);
    d = must(G, d, { p: -1, t: 'close' }, '締め切り');
    const by = d.authors[0], me = 1 - by, mix = hit ? [3, 1, 0, 0] : [0, 0, 3, 0];
    assert.equal(closeness(gapOf(mixColor(mix), mixColor(d.targets[0]))) >= 90, hit);
    d = must(G, paint(d, me, mix, 0), { p: -1, t: 'close' }, '締め切り');
    assert.deepEqual([d.scores[me], d.scores[by]], hit ? [3, 0] : [0, 3], '色水づくり: 2人のときの点');
  }
  // 5人でだれも作れなくても、お手本の人は3点まで。出す順はくじ（席の順のままにしない）
  const orders = new Set();
  for (let seed = 1; seed <= 8; seed++) {
    let d = must(G, G.init(5, seed, { rules: { author: 'on' } }), { p: -1, t: 'next' }, '始め');
    for (let p = 0; p < 5; p++) d = paint(d, p, [3, 1, 0, 0], -1);
    d = must(G, d, { p: -1, t: 'close' }, '締め切り');
    orders.add(d.authors.join());
    const by = d.authors[0];
    d = must(G, d, { p: -1, t: 'close' }, 'だれも作らない');
    assert.equal(d.scores[by], 3, '色水づくり: だれも作れなくても、お手本の人は3点まで');
  }
  assert.ok(orders.size > 3, '色水づくり: お手本を出す順はくじ');
  for (const n of [2, 5, 10]) auto(G, n, 20 + n, { author: 'on' });
  assert.ok(!('authors' in G.init(3, 1)), '色水づくり: なしでは今までと同じ');
}

// ---------- 爆弾解除: 時間をうばう ----------
{
  const G = GAMES.kaijo;
  let s = must(G, G.init(3, 6, { rules: { steal: true } }), { p: -1, t: 'next' }, '始め');
  assert.equal(s.phase, 'aim', '爆弾解除: ねらう相手を決める場面');
  no(G, s, { p: 0, t: 'aim', q: 0, to: 0 }, '自分はねらえない');
  s = must(G, s, { p: 0, t: 'aim', q: 0, to: 2 }, 'ねらう');
  no(G, s, { p: 0, t: 'aim', q: 0, to: 1 }, '決め直せない');
  s = must(G, s, { p: -1, t: 'go' }, '始まり');
  assert.deepEqual(s.aim, [2, 2, 0], '爆弾解除: 決めなかった人は次の席の人');
  s = must(G, s, { p: 0, t: 'at', q: 0, k: 0, x: 1 }, 'まちがい');
  assert.deepEqual(s.adj, [0, 0, 0], '爆弾解除: まちがえただけでは、うばえない');
  s = must(G, s, { p: 0, t: 'at', q: 0, k: 2, x: 1 }, '2つ解く');
  assert.deepEqual(s.adj, [2 * STEAL_MS, 0, -2 * STEAL_MS], '爆弾解除: 1つにつき3秒');
  const lim = limitOf(s);
  let d = must(G, s, { p: 2, t: 'done', q: 0, ms: 50000, x: 0 }, '解除');
  assert.equal(d.left[2], leftSec(lim - 2 * STEAL_MS + 3 * STEAL_MS, 50000, 0), '爆弾解除: うばわれた分と、うばった分が点に入る');
  assert.equal(d.adj[0], -STEAL_MS, '爆弾解除: 解除するときの最後の仕掛けでも3つ分うばう');
  const e = must(G, d, { p: 1, t: 'at', q: 0, k: 1, x: 0 }, '解除した人をねらう');
  assert.deepEqual(e.adj, d.adj, '爆弾解除: もう解除した人からは、うばえない');
  // うばわれた知らせと行き違いに解除した手: うばい合いのあとの残りは0より下（-6秒と+9秒で、持ち時間は lim+3秒）
  assert.equal(must(G, s, { p: 2, t: 'done', q: 0, ms: lim + 4000, x: 0 }, '行き違い').left[2], 1, '爆弾解除: 行き違っても1点は付く');
  no(G, s, { p: 2, t: 'done', q: 0, ms: lim + 5 * STEAL_MS, x: 0 }, 'ありえない遅さ');
  const two = G.apply(G.init(2, 6, { rules: { steal: true } }), { p: -1, t: 'next' });
  assert.ok(two.phase === 'open' && two.aim[0] === 1 && two.aim[1] === 0, '爆弾解除: 2人では決める場面を飛ばす');
  for (const n of [2, 4, 10]) for (const level of ['easy', 'normal', 'hard']) auto(G, n, 30 + n, { steal: true, level });
  assert.ok(!('adj' in G.init(3, 1)) && G.apply(G.init(3, 1), { p: -1, t: 'next' }).phase === 'open', '爆弾解除: なしでは今までと同じ');
}

// ---------- 闇鍋: においをかぐ ----------
{
  const G = GAMES.yaminabe;
  let hit = 0, bad = 0, skip = 0;
  for (let seed = 1; seed <= 300; seed++) {
    let s = G.init(4, seed, { rules: { nioi: 'on', aan: 'on' } });
    s = must(G, must(G, s, { p: -1, t: 'lid' }, 'ふた'), { p: -1, t: 'took' }, '1口目');
    const act = [0, 1, 2, 3].filter((p) => s.out[p] === null);
    if (act.length < 3 || s.phase !== 'eat') continue;
    const [a, b, c] = act;
    const mul = s.pot.map((x) => `${x.k}:${x.by}`).sort();
    s = must(G, s, { p: b, t: 'smell', r: 0, k: 1 }, 'かぐ');
    no(G, s, { p: b, t: 'smell', r: 0, k: 1 }, '1局に1回');
    s = must(G, s, { p: c, t: 'smell', r: 0, k: 1 }, '別の人もかぐ');
    assert.notEqual(s.hold[b], s.hold[c], '闇鍋: 2人が同じ具を取り置かない');
    const [sb, sc] = [smellOf(s, b), smellOf(s, c)];
    assert.equal(smellOf(s, a), null, '闇鍋: かいでいない人には分からない');
    const stop = seed % 2 === 0; // 半分の回は、前の席の a がごちそうさまをする（取り置かないと、ここで具がずれる）
    for (const p of act) s = must(G, s, { p, t: 'eat', r: 0, k: 1, go: !(stop && p === a) }, '決める');
    s = must(G, s, { p: -1, t: 'close' }, '引く');
    for (const [p, w] of [[b, sb], [c, sc]]) { assert.equal(isWeird(s.drawn.find((x) => x.p === p).k), w, '闇鍋: かいだとおりの具を引く'); if (w) bad += 1; else hit += 1; }
    if (stop) skip += 1;
    assert.deepEqual(s.pot.map((x) => `${x.k}:${x.by}`).sort(), mul, '闇鍋: 鍋の中身は変わらない');
    s = must(G, s, { p: -1, t: 'took' }, '食べる');
    assert.deepEqual(s.taken.map((x) => x.k), s.pot.slice(0, s.taken.length).map((x) => x.k), '闇鍋: 引いた順と鍋の順がそろっている');
    assert.ok(s.hold.every((v) => v === null), '闇鍋: 取り置きは1口ごとに消える');
  }
  assert.ok(hit > 50 && bad > 10 && skip > 50, `闇鍋: 確かめた数（食べ物 ${hit}・変な物 ${bad}・となりがやめた ${skip}）`);
  { // かいだあと、だれも引かない1口でも、取り置きは消える（残ると、次の回の具が分かる）
    let s = G.init(3, 7, { rules: { nioi: 'on' } });
    for (let seed = 7; ; seed++) {
      s = must(G, must(G, G.init(3, seed, { rules: { nioi: 'on' } }), { p: -1, t: 'lid' }, 'ふた'), { p: -1, t: 'took' }, '1口目');
      if (s.phase === 'eat' && s.out.every((v) => v === null)) break;
    }
    s = must(G, s, { p: 1, t: 'smell', r: 0, k: 1 }, 'かぐ');
    for (let p = 0; p < 3; p++) s = must(G, s, { p, t: 'eat', r: 0, k: 1, go: false }, 'ごちそうさま');
    s = must(G, s, { p: -1, t: 'close' }, 'だれも引かない');
    assert.ok(s.hold.every((v) => v === null), '闇鍋: だれも引かない1口でも、取り置きは消える');
  }
  let smells = 0;
  for (let i = 0; i < 12; i++) {
    auto(G, 2 + i % 9, 40 + i, { nioi: 'on', aan: i % 2 ? 'on' : 'off' }, (a, b, m) => {
      if (m.t === 'smell') smells += 1;
      if (m.t === 'eat' && smellOf(a, m.p) === true && m.go) assert.ok(m.to !== undefined, '闇鍋: CPU は変な物と知って自分で食べない');
    });
  }
  assert.ok(smells > 5, '闇鍋: CPU もかぐ');
  void eaterOf;
  assert.ok(!('hold' in G.init(3, 1)), '闇鍋: なしでは今までと同じ');
}

// ---------- かべ置きレース: 自分だけの門 ----------
{
  const G = GAMES.kabe;
  const C = 81, W = 128;
  const H = (r, c) => r * 8 + c; // よこの壁
  const s0 = G.init({ rules: { gate: true } });
  // 1番手（下・列4）の目の前（7段と8段の間、列4〜5）に門を置く: 自分は通れる
  let s = must(G, s0, C + W + H(7, 4), '門を置く');
  assert.deepEqual([s.gates, s.left], [[0, 1], [10, 10]], 'かべ置き: 門だけが減る');
  s = must(G, s, 4 + 9, '2番手が進む');
  assert.ok(G.apply(s, 7 * 9 + 4), 'かべ置き: 自分の門は通れる');
  no(G, s, C + W + H(3, 3), '門は1人1枚');
  no(G, s, C + H(7, 4), '門に重ねて壁は置けない');
  // 2番手の目の前に1番手の門: 2番手は通れない
  let t = must(G, s0, C + W + H(0, 4), '相手の前に門');
  no(G, t, 4 + 9, '相手の門は通れない');
  // 同じ所に門と壁で、ゴールまでの数の変わり方が違う（info の数）
  const goal = (x) => G.info(x).replace(/<span class="kw-up"[^>]*--to:(\d+)[^>]*><\/span>/g, '$1').split('ゴールまで')[1].match(/<\/b> (\d+)/g).map((v) => +v.slice(5));
  assert.deepEqual(goal(must(G, s0, C + W + H(7, 4), '門')), [8, 9], 'かべ置き: 自分の門は、自分は遠くならず、向かいから来る相手だけ遠くなる');
  assert.ok(goal(must(G, s0, C + H(7, 4), '壁'))[0] > 8, 'かべ置き: 壁なら遠くなる');
  no(G, G.init(), C + W + H(7, 4), 'なしでは門を置けない');
  assert.ok(!('gates' in G.init()), 'かべ置き: なしでは今までと同じ局面');
  // CPU どうしが最後まで終わり、門を使う。どの局面でも全員に道が残る
  let used = 0;
  const games = [2, 3, 4].flatMap((players) => ['weak', 'normal'].flatMap((cpu) => [0, 1, 2].map((i) => [players, cpu, i])));
  for (let n = 0; n < games.length || (used <= 5 && n < 60); n++) { // 門をあまり使わない回が続くことがある（18局で4枚だった）ので、足りなければ対局を足す
    const [players, cpu, i] = games[n] ?? [4, 'normal', n];
    const rules = { players, size: 7, gate: true, cpu };
    let x = G.init({ rules, seed: i });
    const ms = [];
    while (!G.result(x)) {
      const m = G.cpu(x, G.turn(x), rules), y = G.apply(x, m);
      assert.ok(y, 'かべ置き: CPU の手が通る');
      if (m >= 49 + 72) used += 1;
      assert.ok(!/Infinity/.test(G.info(y)), 'かべ置き: 全員に道が残る');
      x = y; ms.push(m);
    }
    assert.deepEqual(ms.reduce((a, m) => G.apply(a, m), G.init({ rules, seed: i })), x);
  }
  assert.ok(used > 5, `かべ置き: CPU も門を使う（${used}枚）`);
  // 同じ効き目なら、ふつうの壁を先に使う（門は壁より強いので取っておく）
  let placed = 0, early = 0;
  for (let i = 0; i < 8; i++) {
    const rules = { players: 2, size: 7, gate: true, cpu: 'strong' };
    let x = G.init({ rules, seed: i });
    while (!G.result(x)) {
      const m = G.cpu(x, G.turn(x), rules);
      if (m >= 49) { placed += 1; if (m >= 49 + 72) early += 1; break; }
      x = G.apply(x, m);
    }
  }
  assert.ok(placed >= 4 && early * 2 < placed, `かべ置き: CPU は門を取っておく（最初に置いたのが門 ${early}/${placed}）`);
}
console.log('ideas64 OK');
