// 2026-12-23 の網羅点検の直し（早押しの組）のうち、画面に頼らない部分の確認（node tools/probes/tenken1223-quick-logic.mjs。数秒）。
//   締め切りの猶予（#41）・難読漢字の別の読み（#99）・シルエットの総称（#100）・ならべかえ言葉の2通りの答え（#105）。画面の分は tenken1223-quick-two.mjs。
import assert from 'node:assert/strict';
import kage, { choicesOf } from '../../app/js/games/kage.js';
import kanji, { isRight } from '../../app/js/games/kanji.js';
import kanjiplus from '../../app/js/games/kanjiplus.js';
import mannaka from '../../app/js/games/mannaka.js';
import narabe from '../../app/js/games/narabe.js';
import { since } from '../../app/js/games/party.js';
import { KAGE } from '../../app/js/games/kage-data.js';
import { KANJI } from '../../app/js/games/kanji-data.js';
import { KANJIPLUS } from '../../app/js/games/kanjiplus-data.js';
import { MANNAKA } from '../../app/js/games/mannaka-data.js';
import { NARABE } from '../../app/js/games/narabe-data.js';

let now = 1000;
performance.now = () => now;

// 締め切りの猶予: だれかが正解したら、短い帯の長さ＋1.5秒で締め切る。制限時間が近ければ、制限時間＋1.5秒より後ろへは延ばさない。帯が0になったら CPU は答えない
const SPECS = [
  [kage, 'シルエット', 15000, 4000, (s) => ({ t: 'ans', c: KAGE[s.qs[0].i][1] })],
  [kanjiplus, '漢字たし算', 20000, 5000, (s) => ({ t: 'ans', c: KANJIPLUS[s.qs[0].i][1] })],
  [mannaka, 'まんなか', 20000, 5000, (s) => ({ t: 'ans', c: MANNAKA[s.qs[0].i][0] })],
  [narabe, 'ならべかえ', 30000, 6000, (s) => ({ t: 'ok', w: NARABE[s.qs[0].i][0] })],
  [kanji, '難読漢字', 25000, 5000, (s) => ({ t: 'try', text: s.qs[0][1][0], n: 1 })],
];
for (const [G, name, limit, after, right] of SPECS) {
  const open = (seed) => G.apply(G.init(3, seed), { p: -1, t: 'next' });
  const solve = (s, ms) => G.apply(s, { ...right(s), p: 0, q: 0, ms });
  const s = open(11);
  const key = `${G.id}:11:0`;
  since(key);
  now += 3000;
  const s1 = solve(s, 3000);
  assert.equal(s1.solved[0], 3000);
  assert.equal(G.referee(s1).ms, after + 1500, `${name}: 締め切りに猶予1.5秒を足す`);
  since(key + ':after'); // 画面に短い帯が出た
  now += after - 1; // 帯が0になる直前。CPU はまだ答えてよい（答える時刻は乱数なので、いちばん早い形にして確かめる）
  const rnd = Math.random;
  Math.random = () => 0;
  assert.ok(G.cpu(s1, 1), `${name}: 帯が残っている間は CPU が答える`);
  now += 1;
  assert.equal(G.cpu(s1, 2), null, `${name}: 帯が0になったら CPU は答えない`);
  Math.random = rnd;
  // 制限時間の間際
  const t = open(12);
  since(`${G.id}:12:0`);
  now += limit - 1000;
  assert.equal(G.referee(solve(t, limit - 1000)).ms, 2500, `${name}: 制限時間＋猶予より長く待たない`);
}

// 難読漢字: 辞書にある別の読みも正解にする。最初の読み（4つから選ぶの札）は前のまま
const yomi = new Map(Object.values(KANJI).flat().map(([w, ys]) => [w, ys]));
for (const x of ['眼鏡:めがね/がんきょう', '火傷:やけど/かしょう', '黒子:ほくろ/くろこ', '蝸牛:かたつむり/かぎゅう', '蜻蛉:とんぼ/かげろう', '秋桜:こすもす/あきざくら', '蛙:かえる/かわず',
  '鳩尾:みぞおち/みずおち', '百日紅:さるすべり/ひゃくじつこう', '祝詞:のりと/しゅくし', '鼯鼠:むささび/ももんが', '沈丁花:じんちょうげ/ちんちょうげ', '一言居士:いちげんこじ/いちごんこじ']) {
  const [w, ys] = x.split(':');
  const [first, more] = ys.split('/');
  assert.equal(yomi.get(w)[0], first, `難読漢字: ${w} の最初の読みは変えない`);
  assert.ok(isRight(yomi.get(w), more), `難読漢字: ${w} は ${more} でも正解`);
}

// シルエット: 総称と、その具体名が一緒に並ばない
const GENERAL = { さかな: ['ふぐ', 'さめ'], ふね: ['ヨット', 'カヌー', 'きゃくせん'], じどうしゃ: ['トラック', 'バス', 'じょうようしゃ'] };
const idx = KAGE.map((x, i) => (x[2] === 'sea' || x[2] === 'ride' ? i : -1)).filter((i) => i >= 0);
for (let seed = 1; seed <= 200; seed++) for (const i of idx) for (const n of [4, 6]) {
  const opts = choicesOf(seed, seed % 10, i, n);
  assert.equal(new Set(opts).size, n, 'シルエット: 札の数がそろう');
  assert.ok(opts.includes(KAGE[i][1]));
  for (const [g, names] of Object.entries(GENERAL)) {
    if (KAGE[i][1] === g) assert.ok(!opts.some((o) => names.includes(o)), `シルエット: ${g}の影に具体名が並ばない`);
    if (names.includes(KAGE[i][1])) assert.ok(!opts.includes(g), `シルエット: ${KAGE[i][1]}の影に ${g} が並ばない`);
  }
}

// ならべかえ言葉: 並べ替えるとほかの食べものになる言葉を入れない（やきたまご）
const sorted = (w) => [...w].sort().join('');
assert.ok(!NARABE.some(([w]) => sorted(w) === sorted('やきたまご')), 'ならべかえ: 「やきたまご」とも並べられる言葉が無い');

console.log('tenken1223-quick OK');
