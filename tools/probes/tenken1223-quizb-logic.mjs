// 2026-12-23 の網羅点検の直しのうち、画面に頼らない部分の確認（node tools/probes/tenken1223-quizb-logic.mjs。数秒）。
//   間違い探しの tapOn（同時に触ったとき）・ことばさがしの strayIn（隠していない言葉が偶然できない）・記憶リレーの growOf（次に長くなる数）・○×クイズとなぞなぞの差し替え。
import assert from 'node:assert/strict';
import machigai, { makeScene, tapOn, slowPlan, seenAt } from '../../app/js/games/machigai.js';
import kotoba, { strayIn, countOf } from '../../app/js/games/kotoba.js';
import { KOTOBA } from '../../app/js/games/kotoba-data.js';
import kioku, { growOf } from '../../app/js/games/kioku.js';
import { OXQUIZ } from '../../app/js/games/oxquiz-data.js';
import { NAZO } from '../../app/js/games/nazo-data.js';

// 間違い探し: 触れてから離すまでに相手の手が届いても、自分のほうが早ければ送って自分の点になる。もう見つかった所はお手つきにしない
{
  const at = (scene, i) => scene.diffs[i].hit[0];
  const s0 = machigai.apply(machigai.init(2, 5, { rules: {} }), { p: -1, t: 'go' });
  const scene = makeScene(5, 0, 5);
  const [x, y] = at(scene, 1);
  const i = tapOn(s0, 0, scene, x, y, 5000.4);
  assert.ok(Number.isInteger(i), '間違い探し: まだ見つかっていない違いは送る');
  const s1 = machigai.apply(s0, { p: 1, t: 'find', r: 0, i, ms: 5050 });
  assert.equal(tapOn(s1, 0, scene, x, y, 5000.4), i, '間違い探し: 相手の手が先に届いても、早く触れた人の手は送る');
  const s2 = machigai.apply(s1, { p: 0, t: 'find', r: 0, i, ms: 5000 });
  assert.equal(s2.best[`0:${i}`].p, 0, '間違い探し: 早く触れた人の点になる');
  assert.equal(tapOn(s1, 0, scene, x, y, 5050.3), 'found', '間違い探し: 遅いときはお手つきにせずに終える');
  assert.equal(tapOn(s1, 1, scene, x, y, 6000), 'found', '間違い探し: 自分が見つけた所もお手つきにしない');
  assert.equal(tapOn(s1, 1, scene, x, y, 5000), 'found', '間違い探し: 自分の手は送り直さない');
  let hole = null;
  for (let v = 0; v < 1000 && !hole; v += 20) if (scene.diffs.every((d) => d.hit.every(([hx, hy, r]) => Math.hypot(hx - v, hy - 5) > r))) hole = [v, 5];
  assert.equal(tapOn(s1, 0, scene, ...hole, 5000), 'miss', '間違い探し: 違いでない所はお手つき');
  // じわじわ変わる: まだ見えていない違いは、今までどおり外れ
  const t = machigai.apply(machigai.init(2, 5, { rules: { slow: 'on' } }), { p: -1, t: 'go' });
  const see = seenAt(slowPlan(5, 0, 5, 60000), 1);
  assert.equal(tapOn(t, 0, { ...scene, diffs: scene.diffs.map((d, k) => (k === 1 ? d : { ...d, hit: [] })) }, x, y, see - 1), 'miss', '間違い探し: まだ見えていない違いは外れ');
  assert.equal(tapOn(t, 0, { ...scene, diffs: scene.diffs.map((d, k) => (k === 1 ? d : { ...d, hit: [] })) }, x, y, see + 1), 1, '間違い探し: 見えたら送れる');
}

// ことばさがし: 隠していない同じお題の言葉が、隠した言葉の中のほかに読めない（どの設定でも）
assert.equal(strayIn('かに' + 'ん'.repeat(62), ['かに'], [{ w: 'さめ', cells: [8, 9] }]), true);
assert.equal(strayIn('かに' + 'ん'.repeat(62), ['かに'], [{ w: 'かにん', cells: [0, 1, 2] }]), false, 'ことばさがし: 隠した言葉の中に含まれる分は残してよい');
for (const rules of [{}, { hard: true }, { size: 10 }, { size: 10, hard: true }]) {
  const N = rules.size ?? 8;
  for (let seed = 1; seed <= 60; seed++) for (const b of kotoba.init(2, seed, { rules }).qs) {
    const rest = KOTOBA[b.theme][1].filter((w) => !b.words.some((x) => x.w === w));
    assert.equal(strayIn(b.grid, rest, b.words, N), false, `ことばさがし: 隠していない言葉が読めない（種 ${seed}・${JSON.stringify(rules)}）`);
    for (const x of b.words) assert.equal(countOf(b.grid, x.w, N), 1, 'ことばさがし: 隠した言葉は1か所だけ');
  }
}

// 記憶リレー: 次の回でいくつ長くなるか
{
  const one = kioku.init(2, 1, { rules: {} }), two = kioku.init(2, 1, { rules: { step: 2 } });
  assert.equal(growOf({ ...one, round: 0 }), 1);
  assert.equal(growOf({ ...two, round: 0 }), 2, '記憶リレー: 2つずつでは2つ長くなる');
  assert.equal(growOf({ ...two, round: 13 }), 1, '記憶リレー: 29個の次は30個');
  const lives = kioku.settings.find((x) => x.key === 'lives');
  assert.ok(!lives.choices.some(([, l]) => l.includes('まで')), '記憶リレー: 3回目の間違いで脱落と読める言い方にする');
}

// ○×クイズ・なぞなぞ: ほかにも当てはまる問題を差し替えた
assert.ok(!OXQUIZ.some(([q, a]) => q.includes('南極') && q.includes('主張') && a === false), '○×クイズ: 領土の主張があることを×にしない');
assert.ok(!NAZO.find(([q]) => q.includes('追いこせない'))[2].includes('電車'), 'なぞなぞ: 走っても追いこせない電車を外れにしない');
assert.ok(!NAZO.find(([q]) => q.startsWith('あなだらけ'))[2].includes('じょうろ'), 'なぞなぞ: 水をためるじょうろを外れにしない');

console.log('tenken1223-quizb-logic OK');
