// 2026-12-06 の UI・UX の24回目で足した、画面に頼らない部分の確認（node tools/probes/uiux24-logic.mjs。1秒かからない。tools/test-logic.mjs からも流す）。
//   ゲームを探す欄の「もしかして」（app/js/near.js）: 打ちまちがいから近いゲームを選ぶ決め方。
//   壊す確認の計画は tools/break-plans/uiux24-logic.json。
import assert from 'node:assert/strict';
import { nearSoft, within1, nearScore, nearTable, nearPick, NEAR_MAX, NEAR_COMMON } from '../../app/js/near.js';

// そろえ方: 濁点・半濁点を外し、小さい字を大きい字に
assert.equal(nearSoft('しょうぎ'), 'しようき', 'もしかして: 濁点と小さい字をそろえる');
assert.equal(nearSoft('ぽーかー'), 'ほーかー', 'もしかして: 半濁点を外す（のばす音はそのまま）');
assert.equal(nearSoft('まっちぼう'), 'まつちほう', 'もしかして: 小さい「っ」は大きい「つ」に');

// 1文字ちがい
assert.ok(within1('しよき', 'しようき'), 'もしかして: 1文字ぬけ');
assert.ok(within1('しようきき', 'しようき'), 'もしかして: 1文字多い');
assert.ok(within1('しようけ', 'しようき'), 'もしかして: 1文字の入れ替え');
assert.ok(!within1('しき', 'しようき'), 'もしかして: 2文字ぬけは近くない');
assert.ok(!within1('しおえき', 'しようき'), 'もしかして: 2文字の入れ替えは近くない');

// 近さの段
assert.equal(nearScore('しようき', 'しようき'), 0, 'もしかして: 同じ字は 0');
assert.equal(nearScore('たいひんく', 'たいひんくはやうち'), 0.1, 'もしかして: 言葉の中にそのままあれば 0.1');
assert.equal(nearScore('しよき', 'しようき'), 0.2, 'もしかして: 頭の字が合う1文字ちがいは 0.2');
assert.equal(nearScore('しよき', 'はさみしようき'), 1, 'もしかして: 言葉の一部と1文字ちがい（頭と終わりが合う）は 1');
assert.equal(nearScore('しようけ', 'はさみしようき'), 2, 'もしかして: 4文字以上で頭だけ合う同じ長さの一部は 2');
assert.equal(nearScore('しよき', 'ちよき'), 9, 'もしかして: 頭の字がちがう1文字ちがいは近くない');
assert.equal(nearScore('しよき', 'しき'), 9, 'もしかして: 2文字の言葉とは比べない');
assert.equal(nearScore('ほかー', 'ないんほーる'), 9, 'もしかして: 2文字の一部とは比べない');
assert.equal(nearScore('しよけ', 'はさみしようき'), 9, 'もしかして: 3文字では、終わりの字がちがう一部は近くない');

// ゲームの表から選ぶ（ひらがなの言葉を渡す。そろえるのは near.js）
const words = {
  shogi: ['しょうぎ', 'ばん'],
  hasami: ['はさみしょうぎ', 'ばん'],
  sukumi: ['さんすくみのこま', 'ちょき', 'ばん'],
  matchbo: ['まっちぼうぱずる', 'しき'],
  typing: ['たいぴんぐはやうち'],
  meoshi: ['めおしそろえ', 'たいみんぐ'],
  hane: ['はねつき', 'たいみんぐ'],
  poker: ['ぽーかー'],
  billiards: ['びりやーど', 'ないんぼーる'],
  a1: ['えーいち', 'あくしょん'], a2: ['えーに', 'あくしょん'], a3: ['えーさん', 'あくしょん'], a4: ['えーよん', 'あくしょん'], a5: ['えーご', 'あくしょん'],
};
const order = Object.keys(words);
const table = nearTable(words);
const pick = (q, ids = order) => nearPick(q, table, ids);
assert.deepEqual(pick('しょぎ'), ['shogi', 'hasami'], 'もしかして: 「しょぎ」は将棋・はさみ将棋（近い順）');
assert.deepEqual(pick('しょうき'), ['shogi', 'hasami'], 'もしかして: 濁点ぬけは同じ字として当たり、言葉ぜんたいが同じ方が先');
assert.deepEqual(pick('たいぴんく'), ['typing'], 'もしかして: そのまま入っている言葉があれば、1文字ちがい（たいみんぐ）の組は出さない');
assert.deepEqual(pick('たいみんく'), ['meoshi', 'hane'], 'もしかして: 同じ近さなら渡した順');
assert.deepEqual(pick('ぽかー'), ['poker'], 'もしかして: 「ぽかー」はポーカーだけ');
assert.deepEqual(pick('しょ'), [], 'もしかして: 2文字では出さない');
assert.deepEqual(pick('ぬぬぬぬ'), [], 'もしかして: 近いものが無ければ空');
assert.deepEqual(pick('しょぎ', ['hasami', 'poker']), ['hasami'], 'もしかして: 渡されたゲームからだけ選ぶ');
assert.equal(Object.values(table).filter((ws) => ws.includes('あくしよん')).length, 0, `もしかして: ${NEAR_COMMON} つより多くのゲームに付く言葉は比べない`);
assert.deepEqual(pick('あくしよん'), [], 'もしかして: 多くのゲームに付く言葉では出さない');
assert.ok(table.shogi.includes('はん') && pick('ばんん').length === 0, 'もしかして: 2文字の言葉（ばん）は表に残っても当たらない');
const many = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`g${i}`, [`おなじことば${'あいうえおかきくけこ'[i]}`]]));
assert.equal(nearPick('おなじことば', nearTable(many), Object.keys(many)).length, NEAR_MAX, `もしかして: 出すのは ${NEAR_MAX} 個まで`);

console.log('uiux24 OK');
