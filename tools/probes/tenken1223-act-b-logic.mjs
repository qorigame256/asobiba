// 2026-12-23 の網羅点検の直し（大縄とび・弾幕回避・ダーツ・積み上げタワー・チキンレース）のうち、画面に頼らない部分の確認（node tools/probes/tenken1223-act-b-logic.mjs。数秒）。
//   抜けた席を CPU が代わりに打つとき、過ぎた時刻の分をまとめて打たない（大縄とび・弾幕回避・チキンレース）・10段勝負の代打の幅・投げた矢が一度消えたときの先の局面（ダーツ）・観戦のふりかえりの時速。
//   画面の分（2本目の指・矢印キー・観戦の機体・羽根つきの押せる所・ダーツの狙い）は tenken1223-act-b-two.mjs。
import assert from 'node:assert/strict';
import nawa from '../../app/js/games/nawa.js';
import danmaku from '../../app/js/games/danmaku.js';
import darts, { ahead } from '../../app/js/games/darts.js';
import tower from '../../app/js/games/tower.js';
import chicken, { speedText, finalOf } from '../../app/js/games/chicken.js';

const realNow = performance.now, realRandom = Math.random;
let clock = 1e6;
let a = 1;
const seedRandom = (v) => { a = v; Math.random = () => ((a = (a * 1103515245 + 12345) % 2147483648) / 2147483648); };
performance.now = () => clock;
// 席 p を CPU に ms の間だけ打たせる（100ms おき）。打った手の一覧と局面を返す
const drive = (G, s, p, ms) => {
  const out = [];
  for (let t = 0; t <= ms; t += 100) {
    const m = G.canAct(s, p) ? G.cpu(s, p, s.rules) : null;
    const nx = m && G.apply(s, { ...m, p });
    if (nx) { out.push(m); s = nx; }
    clock += 100;
  }
  return { s, out };
};

try {
  // 大縄とび: 60秒跳んでいた人の代わりに入っても、過ぎた縄ではひっかからない。2回目に代わったときも同じ
  let now = 0;
  for (let i = 0; i < 60; i++) {
    seedRandom(100 + i);
    clock += 1e6;
    let s = nawa.apply(nawa.init(2, 500 + i, { rules: { lives: 5 } }), { p: -1, t: 'start' });
    s = drive(nawa, s, 0, 500).s; // 時計を始める（席0は始めからの CPU）
    clock += 60000;
    const first = drive(nawa, s, 1, 300);
    now += first.out.length;
    clock += 20000;
    now += drive(nawa, { ...first.s, lives: [5, 5], out: [null, null] }, 1, 300).out.length;
  }
  assert.ok(now <= 60, `大縄とび: 途中で代わった CPU は、過ぎた縄をまとめて判定しない（60回×2で ${now} 回ひっかかった）`); // 直す前は1回の代打で3〜4回ずつ
  // ふつうの CPU（始めから 100ms おき）は今までどおり、どこかでひっかかって脱落する
  {
    seedRandom(7);
    clock += 1e6;
    const s = drive(nawa, nawa.apply(nawa.init(2, 900, { rules: { lives: 1 } }), { p: -1, t: 'start' }), 0, 130000).s;
    assert.notEqual(s.out[0], null, '大縄とび: 始めからの CPU はどこかでひっかかる');
  }

  // 弾幕回避: 一度代わったあと本人が50秒までよけたら、次に代わった CPU の当たりは50秒より後だけ
  let hits = 0;
  for (let i = 0; i < 12; i++) {
    seedRandom(300 + i);
    clock += 1e6;
    let s = danmaku.apply(danmaku.init(2, 700 + i, { rules: { lives: 3, level: 'hard' } }), { p: -1, t: 'go' });
    const t0 = clock;
    s = drive(danmaku, s, 1, 1000).s;
    const before = s.hits[1];
    clock = t0 + 50000;
    const r = drive(danmaku, s, 1, 15000);
    for (const m of r.out.filter((x) => x.t === 'hit')) { hits++; assert.ok(m.ms >= 50000, `弾幕回避: 本人がよけていた時刻で当たったことにしない（${m.ms}ms）`); }
    assert.ok(before <= 3);
  }
  assert.ok(hits > 0, '弾幕回避: 代わった CPU も、そのあとの弾には当たる');

  // チキンレース: 走り出してから代わったとき、過ぎた時刻にブレーキを押したことにしない（崖から落ちた車は落ちたまま）
  {
    const s = chicken.apply(chicken.init(2, 11, { rules: {} }), { p: -1, t: 'next' });
    seedRandom(5);
    drive(chicken, s, 0, 0); // 時計を始める
    clock += 6500;
    const { out } = drive(chicken, s, 1, 200);
    assert.equal(out[0]?.t, 'brake');
    assert.ok(finalOf(s.rs[0], out[0].ms).fell, `チキンレース: 崖に着いたあとで代わった車は落ちる（${out[0].ms}ms）`);
    seedRandom(5);
    clock += 1e6;
    const s2 = chicken.apply(chicken.init(2, 12, { rules: {} }), { p: -1, t: 'next' });
    drive(chicken, s2, 0, 0);
    clock += 60000; // ホストのタブが長く止まっていたとき
    assert.notEqual(drive(chicken, s2, 1, 200).s.brakes[1], null, 'チキンレース: ずっと遅れて代わっても、ブレーキの手が弾かれ続けない');
  }

  // 積み上げタワー: 10段勝負で CPU → 本人 → CPU と替わったら、本人が残した幅から続ける
  {
    seedRandom(9);
    clock += 1e6;
    let s = tower.apply(tower.init(2, 21, { rules: { mode: 'ten' } }), { p: -1, t: 'start' });
    while (s.h[1] < 2) s = drive(tower, s, 1, 500).s;
    while (s.h[1] < 8) s = tower.apply(s, { p: 1, t: 'up', k: s.h[1], w: 150 });
    const r = drive(tower, s, 1, 4000);
    assert.ok(r.out.length > 0);
    for (const m of r.out) assert.ok(m.t === 'over' || m.w <= 260, `積み上げタワー: 代わった CPU は局面の幅から続ける（150 → ${m.w}）`);
  }
} finally {
  performance.now = realNow;
  Math.random = realRandom;
}

// チキンレース: 順番に走るのふりかえりは、観戦では走った人の速さの幅、席があれば自分の速さ
{
  const s = { rs: [{ T: 3600 }], log: [{ ts: [2000, 4000] }, { ts: [3000, 3000] }] };
  const v = [speedText(s, 0, 0), speedText(s, 0, 1)].map(Number);
  assert.ok(v[0] > v[1]);
  assert.equal(speedText(s, 0, null), `${v[1]}〜${v[0]}`, 'チキンレース: 観戦の時速は走った人の幅');
  assert.equal(speedText(s, 1, null), speedText(s, 1, 0), 'チキンレース: 全員同じ速さなら1つだけ出す');
  assert.equal(speedText({ rs: s.rs, log: [{}] }, 0, null), String(speedText({ rs: s.rs, log: [{}] }, 0, 1)), 'チキンレース: 同時に走るときはその回の速さ');
}

// ダーツ: 届いた一覧に自分の投げがまだ無くても、投げた分を足した局面で描く。届いたら足さない
for (const mode of ['count', '301']) {
  const T = (s, p, d) => darts.apply(s, { p, t: 'throw', q: s.q, d: s.darts[p].length, ...d });
  const s0 = darts.apply(darts.init(2, 3, { rules: { mode } }), { p: -1, t: 'next' });
  const d1 = { x: 10, y: 20, s: 50 }, d2 = { x: 0, y: -1000, s: 60 }, d3 = { x: 5, y: 5, s: 50 };
  const other = T(s0, 1, d2); // ほかの人の投げだけが入った一覧
  const v = ahead(darts.apply, other, 0, [d1]);
  assert.deepEqual(v.darts, [[d1], [d2]], 'ダーツ: 届く前の自分の矢を足す');
  assert.equal(ahead(darts.apply, v, 0, [d1]), v, 'ダーツ: もう届いている矢は足さない');
  assert.equal(ahead(darts.apply, other, 0, [d1, d2, d3]).done[0], true, 'ダーツ: 3本目が届く前でも投げ終えたと見る');
  if (mode === '301') assert.equal(ahead(darts.apply, { ...s0, left: [40, 301], start: [40, 301] }, 0, [d1]).bust[0], true, 'ダーツ: 届く前の減らしすぎも数える');
}
assert.match(darts.settings[0].desc, /10ラウンド/, 'ダーツ: 301 の打ち切りが設定の説明にある');

console.log('OK  tenken1223-act-b');
