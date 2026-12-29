// 2026-12-29 の UI・UX の42回目で足した、画面に頼らない部分の確認（node tools/probes/uiux42-logic.mjs。1秒。tools/test-logic.mjs からも、別のプロセスで流す）。
//   先に出す名前の小窓の写し（app/index.html）が元のファイルと合っているか・メダル（app/js/native.js の実績）の数え方と棚の並び・メダルの絵があるか。
//   画面の確かめは tools/probes/uiux42.mjs、壊す確認の計画は tools/break-plans/uiux42-logic.json。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from '../make-early.mjs';

const app = new URL('../../app/', import.meta.url);

assert.equal(fs.readFileSync(new URL('index.html', app), 'utf8') === build(), true, '先に出す小窓: index.html の写しが古い（style.css の小窓・色の組・MARKS を変えたら、node tools/make-early.mjs を流す）');

const box = new Map();
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
const { medals, seedMedals, initNative, notePlayed, noteResult, noteRoomSize } = await import('../../app/js/native.js');
const show = () => medals().map((m) => `${m.id}:${m.ok ? '○' : m.left}`).join(' ');
const saved = () => JSON.parse(box.get('bg-achv'));

initNative({ games: 148 });
assert.equal(show(), 'firstwin:まだ win10:0/10 win50:0/50 streak3:0/3 human:まだ kinds5:0/5 kinds20:0/20 kindsall:0/148 cpuhard:まだ room5:まだ', 'メダル: 棚の並びと、まだのときの字');
assert.deepEqual(medals().map((m) => m.name), ['初勝利', '10勝', '50勝', '3連勝', '人と対局', '5種類', '20種類', '全種類', 'つよい CPU', '5人部屋'], 'メダル: 棚の短い名前');
assert.deepEqual(fs.readdirSync(new URL('img/medal/', app)).sort(), medals().map((m) => `${m.id}.webp`).sort(), 'メダル: 絵が1つずつある（足したら node tools/make-achievement-art.mjs）');

// 前からある記録で、最初に1回だけ埋める
assert.equal(seedMedals({ wins: 21, played: ['nim', 'shogi', 'gomoku', 'mancala'], human: true, cpuhard: false }), true, 'メダル: 前からある記録で、もう取れている分がある');
assert.equal(show(), 'firstwin:○ win10:○ win50:21/50 streak3:1/3 human:○ kinds5:4/5 kinds20:4/20 kindsall:4/148 cpuhard:まだ room5:まだ', 'メダル: 前からある記録で埋まる');
assert.equal(seedMedals({ wins: 99, played: [], human: false, cpuhard: true }), false, 'メダル: 2回目からは埋めない');
assert.equal(saved().wins, 21, 'メダル: 2回目の埋め直しで数が変わらない');

// 新しく取った分だけを返す（結果のあとの札に出す）
assert.deepEqual(notePlayed('nim'), [], 'メダル: もう遊んだ遊びでは増えない');
assert.deepEqual(notePlayed('dots'), ['kinds5'], 'メダル: 5種類目');
assert.deepEqual(noteResult('a:1', { won: true, beatHardCpu: false, withHuman: false }), [], 'メダル: 1勝目では取れない（もう取ってある）');
assert.deepEqual(noteResult('a:1', { won: true, beatHardCpu: true, withHuman: false }), [], 'メダル: 同じ対局は2回数えない');
assert.equal(saved().wins, 22, 'メダル: 同じ対局を数えていない');
assert.deepEqual(noteResult('a:2', { won: true, beatHardCpu: true, withHuman: true }), ['cpuhard'], 'メダル: つよい CPU に勝った');
assert.deepEqual(noteResult('a:3', { won: false, beatHardCpu: false, withHuman: true }), [], 'メダル: 負けでは取れない');
assert.equal(saved().streak, 0, 'メダル: 負けたら連勝は0から');
assert.deepEqual(['a:4', 'a:5', 'a:6', 'a:7'].map((k) => noteResult(k, { won: true, beatHardCpu: false, withHuman: true }).join()), ['', '', 'streak3', ''], 'メダル: 3連勝は3つ目で1回だけ');
assert.deepEqual([4, 5, 6].map((n) => noteRoomSize(n).join()), ['', 'room5', ''], 'メダル: 5人そろったら1回だけ');
assert.equal(show(), 'firstwin:○ win10:○ win50:27/50 streak3:○ human:○ kinds5:○ kinds20:5/20 kindsall:5/148 cpuhard:○ room5:○', 'メダル: 棚に出る形');

// 記録の無い端末では、取れた分が無い
box.clear();
assert.equal(seedMedals({ wins: 0, played: [], human: false, cpuhard: false }), false, 'メダル: 記録の無い端末では、新しい印を付けない');
assert.equal(medals().filter((m) => m.ok).length, 0, 'メダル: 記録の無い端末では1つも取れていない');

console.log('uiux42-logic OK');
