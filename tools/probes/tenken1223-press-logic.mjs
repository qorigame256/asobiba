// 2026-12-23 の網羅点検の直しのうち、画面に頼らない部分の確認（node tools/probes/tenken1223-press-logic.mjs。数秒）。
//   色水づくりの自分の操作の一覧（joinOps・mixOf と局面の ops）・マッチ棒の問題の使い回し・ヨットの帯の字体。押し方と画面は tenken1223-press.mjs。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GAMES } from '../../app/js/games/index.js';
import { joinOps, mixOf } from '../../app/js/games/iromizu.js';
import { FONT_TEXT, FONT_SOURCES } from '../font-texts.mjs';
import { mulberry32 } from '../../app/js/games/util.js';

// 色水づくり: ゲストが滴を落とすたびに、その滴がまだ入っていないホストの一覧が先に届いても、全部の滴がホストに入る
{
  const G = GAMES.iromizu;
  const open = (seed) => G.apply(G.init(2, seed, { rules: {} }), { p: -1, t: 'next' });
  const moveOf = (x, k) => (typeof x === 'number' ? { p: 1, t: 'drop', r: 0, c: x, k } : { p: 1, t: x, r: 0, k });
  const rnd = mulberry32(1223);
  for (let run = 0; run < 40; run++) {
    let host = open(run);
    let mine = [];
    const wire = []; // まだホストに届いていないゲストの手
    const pressed = [];
    for (let i = 0; i < 12; i++) {
      const seen = host.ops[1]; // 遅れて届いたホストの一覧（送ったばかりの滴が入っていない）
      mine = joinOps(mine, seen);
      const x = i === 6 ? 'reset' : Math.floor(rnd() * 4);
      mine = [...mine, x];
      pressed.push(x);
      for (let k = seen.length; k < mine.length; k++) wire.push(moveOf(mine[k], k));
      while (wire.length && rnd() < 0.6) host = G.apply(host, wire.shift()) ?? host;
    }
    mine = [...mine, 'ok'];
    wire.push(moveOf('ok', 12));
    for (const m of wire) host = G.apply(host, m) ?? host;
    assert.deepEqual(host.ops[1], [...pressed, 'ok'], '色水づくり: 押した順のまま全部の滴がホストに入る');
    assert.deepEqual(host.mix[1], mixOf(mine), '色水づくり: 端末の一覧から数えた滴が局面と同じ');
    assert.equal(host.acts[1], 13);
    assert.ok(host.done[1], '色水づくり: 決定が最後に入る');
  }
  assert.deepEqual(joinOps([1, 2], [1, 2, 3]), [1, 2, 3], '色水づくり: 読み込み直したときは局面の一覧から続ける');
  assert.deepEqual(joinOps([1, 2, 3], [1, 0]), [1, 0], '色水づくり: 違う手が入っていたら局面に合わせる');
  const s = open(3);
  const t = G.apply(s, moveOf(2, 0));
  assert.deepEqual([s.ops[1], t.ops[1]], [[], [2]], '色水づくり: 前の局面の一覧を書き換えない');
  const next = G.apply(G.apply(t, { p: -1, t: 'close' }), { p: -1, t: 'next' });
  assert.deepEqual(next.ops, [[], []], '色水づくり: 次の回で一覧を空に戻す');
  console.log('OK  色水づくりの操作の一覧');
}

// マッチ棒: 同じ種・同じ設定の init は、作った問題を使い回す（手のたびに作り直さない）。種か設定が違えば別の問題
{
  const M = GAMES.matchbo;
  const at = (seed, rules = {}) => M.init(3, seed, { rules }).qs;
  assert.equal(at(7, { bonus: true }), at(7, { bonus: true }), 'マッチ棒: 作った問題を使い回す');
  const base = JSON.stringify(at(7));
  for (const r of [{ bonus: true }, { take: true }, { times: true }, { rounds: 5 }]) assert.notEqual(JSON.stringify(at(7, r)), base, `マッチ棒: 設定が違えば別の問題（${JSON.stringify(r)}）`);
  assert.notEqual(JSON.stringify(at(8)), base);
  // 一局打っても、使い回す問題は変わらない
  let s = M.init(2, 7, { rules: {} });
  for (let q = 0; q < s.qs.length; q++) {
    s = M.apply(s, { p: -1, t: 'next' });
    s = M.apply(s, { p: 0, t: 'done', q, ms: 5000, mv: s.qs[q].sol });
    s = M.apply(s, { p: -1, t: 'close' });
  }
  assert.equal(JSON.stringify(at(7)), base, 'マッチ棒: 手を当てても問題を書き換えない');
  console.log('OK  マッチ棒の問題の使い回し');
}

// 帯の字体: cutin を持つゲームを全部集めていて、ヨットの帯の字が切り出した字に入っている
{
  const have = Object.entries(GAMES).filter(([, g]) => typeof g.cutin === 'function').map(([id]) => id).sort();
  assert.deepEqual([...FONT_SOURCES.cutinGames].sort(), have, '字体: cutin を持つゲームの字を全部集める');
  const made = JSON.parse(fs.readFileSync(new URL('../font-chars.json', import.meta.url), 'utf8'));
  const Y = GAMES.yacht;
  let seen = 0;
  for (let cat = 7; cat < 12; cat++) {
    const s = Y.init(2, 1, { rules: {} });
    const dice = [[4, 4, 4, 4, 2], [3, 3, 3, 2, 2], [1, 2, 3, 4, 6], [1, 2, 3, 4, 5], [5, 5, 5, 5, 5]][cat - 7];
    s.pl[0] = { ...s.pl[0], dice, rolls: 1 };
    const m = { p: 0, t: 'score', r: 0, cat };
    const c = Y.cutin(s, Y.apply(s, m), m);
    if (!c) continue;
    seen++;
    for (const ch of c.text.replace(/\s/g, '')) assert.ok(FONT_TEXT.dela.includes(ch) && made.dela.includes(ch), `字体: ヨットの帯の「${ch}」が入っている（${c.text}）`);
  }
  assert.equal(seen, 5, 'ヨットの5つの役の帯を見た');
  console.log('OK  ヨットの帯の字体');
}
console.log('2026-12-23 の点検（press）OK');
