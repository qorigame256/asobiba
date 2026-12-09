// 2026-12-09 の57回目の案のうち、ニアピンクイズの「順番に答える」と数字タッチの「取り合い」の、画面に頼らない部分の確認
// （node tools/probes/rules57-logic.mjs。数秒。tools/test-logic.mjs からも流す。消しゴム落としの「順番にはじく」は keshigomu-logic.mjs）。
//   順番・飛ばし・同じ数の禁止・答えた順で並べる点（ニアピン）／1つの盤・速い人のもの・次より先は押せない・送り直し・取った数の点（数字タッチ）／
//   CPU どうしで最後まで進むこと（時計は performance.now を差し替えて進める）。QUICK=1 では CPU どうしの対局の数を減らす。
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { NEARPIN } from '../../app/js/games/nearpin-data.js';
import { SEQ_LIMIT, seqCur, cpuSeqGuess } from '../../app/js/games/nearpin.js';
import { ownerOf, nextOf, countsOf, lostTakes } from '../../app/js/games/numtouch.js';

const QUICK = !!process.env.QUICK;
const NP = GAMES.nearpin;
const NT = GAMES.numtouch;
const SEQ = { seq: 'on' };
const SHARE = { share: 'on' };

/* ---------- ニアピンクイズの「順番に答える」 ---------- */
{
  assert.equal('seq' in NP.init(3, 5), false, 'ニアピン: 順番なしでは局面の形が前と同じ');
  assert.equal(JSON.stringify(NP.init(3, 5, { rules: { seq: 'off' } })), JSON.stringify(NP.init(3, 5)), 'ニアピン: 順番なしの局面は設定を書かないときと同じ');
  let s = NP.apply(NP.init(3, 5, { rules: SEQ }), { p: -1, t: 'next' });
  const right = NEARPIN[s.qs[0]][1];
  assert.deepEqual([s.turnN, seqCur(s), NP.turn(s)], [0, 0, 0], 'ニアピン（順番）: 第1問は席0 から');
  assert.equal(NP.turnHead(s), `第1問 / ${s.qs.length}`);
  assert.deepEqual([0, 1, 2].map((p) => NP.canAct(s, p)), [true, false, false], 'ニアピン（順番）: 答えられるのは番の人だけ');
  assert.equal(NP.turn(NP.apply(NP.init(3, 5), { p: -1, t: 'next' })), null, 'ニアピン: いっせいのときは番が無い');
  assert.equal(NP.apply(s, { p: 1, t: 'ans', q: 0, v: 10, ms: 100 }), null, 'ニアピン（順番）: 番でない人の答えは弾く');
  assert.equal(NP.apply(s, { p: 0, t: 'ans', q: 0, v: 10, ms: SEQ_LIMIT + 301 }), null, 'ニアピン（順番）: 持ち時間を過ぎた答えは弾く');
  const r = NP.referee(s);
  assert.deepEqual([r.move.t, r.move.i, r.ms], ['pass', 0, SEQ_LIMIT + 1500], 'ニアピン（順番）: 持ち時間＋猶予で次の人へ');
  s = NP.apply(s, { p: 0, t: 'ans', q: 0, v: right - 5, ms: 9000 });
  assert.deepEqual([s.ans[0], s.turnN, seqCur(s)], [{ v: right - 5, ms: 9000, i: 0 }, 1, 1], 'ニアピン（順番）: 答えたら次の人へ（何番目かを覚える）');
  assert.equal(NP.apply(s, { p: 0, t: 'ans', q: 0, v: right, ms: 100 }), null, 'ニアピン（順番）: 同じ手が2回届いたら2回目は弾く');
  assert.equal(NP.apply(s, { p: 1, t: 'ans', q: 0, v: right - 5, ms: 100 }), null, 'ニアピン（順番）: 言われた数は言えない');
  assert.equal(NP.sound(NP.apply(NP.init(3, 5, { rules: SEQ }), { p: -1, t: 'next' }), s, { p: 0, t: 'ans' }, 1), 'turn', 'ニアピン（順番）: 次が自分なら番の音');
  s = NP.apply(s, { p: 1, t: 'ans', q: 0, v: right + 5, ms: 100 }); // 同じ近さで、速いが後に答えた
  assert.equal(NP.apply(s, { p: -1, t: 'pass', q: 0, i: 1 }), null, 'ニアピン（順番）: 済んだ番の飛ばしは弾く');
  s = NP.apply(s, { p: -1, t: 'pass', q: 0, i: 2 });
  assert.ok(s && s.turnN === 3 && seqCur(s) === null && s.ans[2] === null, 'ニアピン（順番）: 持ち時間が過ぎた人は答えなし');
  assert.equal(NP.apply(s, { p: -1, t: 'pass', q: 0, i: 3 }), null, 'ニアピン（順番）: 全員の番が済んだら飛ばせない');
  assert.deepEqual([NP.referee(s).move.t, NP.referee(s).ms], ['close', 1500], 'ニアピン（順番）: 全員の番が済んだら1.5秒で締め切る');
  s = NP.apply(s, { p: -1, t: 'close' });
  assert.deepEqual(s.scores, [3, 2, 0], 'ニアピン（順番）: 同じ近さなら先に答えた人が上（速さで並べない）');
  assert.deepEqual(s.last.near, [0], 'ニアピン（順番）: いちばん近いのは先に答えた人');
  s = NP.apply(s, { p: -1, t: 'next' });
  assert.deepEqual([s.turnN, seqCur(s), s.ans], [0, 1, [null, null, null]], 'ニアピン（順番）: 第2問は席1 から');
  // CPU の答えは言われた数を避ける
  for (let k = 0; k < 400; k++) {
    const i = k % NEARPIN.length;
    const said = [NEARPIN[i][1], NEARPIN[i][1] + 1, NEARPIN[i][1] - 1, 0, 1].map((v) => ({ v, ms: 0 }));
    const v = cpuSeqGuess(i, [...said, null]);
    assert.ok(Number.isInteger(v) && v >= 0 && v < 1e7 && !said.some((a) => a.v === v), 'ニアピン（順番）: CPU は言われた数を言わない');
  }
}

/* ---------- 数字タッチの「取り合い」 ---------- */
{
  assert.equal('share' in NT.init(3, 5), false, '数字タッチ: 取り合いなしでは局面の形が前と同じ');
  let s = NT.apply(NT.init(3, 5, { rules: SHARE }), { p: -1, t: 'next' });
  assert.equal(s.tk.length, 25, '数字タッチ（取り合い）: 5×5 の25の数');
  assert.equal(nextOf(s), 1);
  const take = (x, p, v, ms) => NT.apply(x, { p, t: 'take', q: x.q, v, ms });
  assert.equal(take(s, 0, 2, 900), null, '数字タッチ（取り合い）: 次より先の数は押せない');
  assert.equal(take(s, 0, 1, 99), null, '数字タッチ（取り合い）: つぎになってから0.1秒より速い手は弾く');
  assert.equal(NT.apply(s, { p: 0, t: 'done', q: 0, ms: 9000 }), null, '数字タッチ（取り合い）: 押し終えた手は使わない');
  s = take(s, 0, 1, 500);
  assert.deepEqual([ownerOf(s, 1), nextOf(s)], [0, 2], '数字タッチ（取り合い）: 押した人のもの・次の数へ');
  assert.equal(take(s, 0, 1, 500), null, '数字タッチ（取り合い）: 同じ手が2回届いたら2回目は弾く');
  s = take(s, 1, 1, 400);
  assert.equal(ownerOf(s, 1), 1, '数字タッチ（取り合い）: あとから届いても速い手のもの');
  s = take(s, 2, 1, 600);
  assert.equal(ownerOf(s, 1), 1, '数字タッチ（取り合い）: 遅い手では取り替わらない');
  s = take(s, 2, 2, 400);
  assert.equal(ownerOf(take(s, 0, 2, 400), 2), 0, '数字タッチ（取り合い）: 同じ速さなら席の番号の小さい人');
  // ms は盤が出てからでなく、その数がつぎになってから押すまで（3つ目でも 0.15秒で通る）
  const t3 = take(s, 1, 3, 150);
  assert.ok(t3 && ownerOf(t3, 3) === 1, '数字タッチ（取り合い）: ms はその数がつぎになってから数える');
  assert.deepEqual(lostTakes(s, 0, [{ seed: s.seed, q: 0, v: 1, ms: 500 }, { seed: s.seed, q: 0, v: 2, ms: 700 }]), [{ t: 'take', q: 0, v: 2, ms: 700 }], '数字タッチ（取り合い）: 局面に入っていない手だけ送り直す');
  assert.deepEqual(lostTakes(s, 0, [{ seed: s.seed, q: 1, v: 3, ms: 700 }]), [], '数字タッチ（取り合い）: 前の回の手は送り直さない');
  assert.equal(NT.referee(s).move.t, 'close');
  assert.ok(NT.referee(s).ms > 1500, '数字タッチ（取り合い）: 途中は制限時間まで待つ');
  for (let v = 3; v <= 25; v++) s = take(s, v % 3, v, v * 200);
  assert.equal(nextOf(s), 26);
  assert.deepEqual([NT.referee(s).move.t, NT.referee(s).ms], ['close', 1500], '数字タッチ（取り合い）: 全部取られたら1.5秒で締め切る');
  const cnt = countsOf(s);
  assert.equal(cnt.reduce((a, b) => a + b, 0), 25);
  s = NT.apply(s, { p: -1, t: 'close' });
  assert.deepEqual(s.scores, cnt, '数字タッチ（取り合い）: 取った数がそのまま点');
  assert.deepEqual(s.last.winners, [cnt.indexOf(Math.max(...cnt))], '数字タッチ（取り合い）: いちばん多く取った人');
  s = NT.apply(s, { p: -1, t: 'next' });
  assert.ok(s.tk.every((c) => c.length === 0) && s.q === 1, '数字タッチ（取り合い）: 次の回は盤が空');
}

/* ---------- CPU どうし（performance.now を差し替えて時計を進める） ---------- */
function cpuGame(G, n, seed, rules) {
  const real = performance.now.bind(performance);
  let now = 1e9 + seed * 1e7; // since() の鍵ごとの時刻と重ならないよう、遠い時刻から始める
  performance.now = () => now;
  let rejected = 0;
  let moves = 0;
  try {
    let s = G.init(n, seed, { rules });
    let ref = null;
    for (let i = 0; i < 200000 && !G.result(s); i++) {
      now += 50;
      const r = G.referee(s);
      if (r && ref?.key !== r.key) ref = { key: r.key, at: now + r.ms };
      if (ref && now >= ref.at) {
        const r2 = G.referee(s);
        if (r2?.key === ref.key) { const t = G.apply(s, { ...r2.move, p: -1 }); assert.ok(t, '進行役の手は通る'); s = t; }
        ref = null;
      }
      for (let p = 0; p < n; p++) {
        if (!G.canAct(s, p)) continue;
        const m = G.cpu(s, p);
        if (!m) continue;
        const t = G.apply(s, { ...m, p });
        if (!t) { rejected += 1; continue; }
        moves += 1;
        s = t;
      }
    }
    return { s, rejected, moves };
  } finally { performance.now = real; }
}
{
  const games = QUICK ? 2 : 6;
  for (let g = 0; g < games; g++) {
    const n = 2 + (g % 4);
    const a = cpuGame(NP, n, 70 + g, { seq: 'on', rounds: 10 });
    assert.ok(NP.result(a.s), 'ニアピン（順番）: CPU どうしで最後まで進む');
    assert.equal(a.rejected, 0, 'ニアピン（順番）: CPU の答えはいつも通る');
    assert.equal(a.moves, n * 10, 'ニアピン（順番）: CPU は全部の番で答える');
    assert.ok(a.s.log.every((x) => new Set(x.ans.filter(Boolean).map((y) => y.v)).size === x.ans.filter(Boolean).length), 'ニアピン（順番）: 1問の中で同じ数は出ない');
    const b = cpuGame(NT, n, 90 + g, { share: 'on', size: 4 });
    assert.ok(NT.result(b.s), '数字タッチ（取り合い）: CPU どうしで最後まで進む');
    assert.equal(b.rejected, 0, '数字タッチ（取り合い）: CPU の手はいつも通る');
    assert.ok(b.s.log.every((x) => x.cnt.reduce((u, v) => u + v, 0) === 16), '数字タッチ（取り合い）: CPU どうしで毎回全部の数が取られる');
  }
  // CPU の手の ms は、次の数を見てから押すまでの長さ（4×4 は 0.95秒の 0.8〜1.8倍）。盤が出てからの時間ではない
  const real = performance.now.bind(performance);
  let now = 5e9;
  performance.now = () => now;
  try {
    let s = NT.apply(NT.init(2, 4242, { rules: { share: 'on', size: 4 } }), { p: -1, t: 'next' });
    for (let v = 1; v <= 3; v++) s = NT.apply(s, { p: 0, t: 'take', q: s.q, v, ms: 500 });
    assert.equal(NT.cpu(s, 1), null, '数字タッチ（取り合い）: CPU は見てすぐには押さない'); // ここで 4 を見る
    now += 2000; // 見てから2秒（前の作りでは ms がこの2秒になった）
    const m = NT.cpu(s, 1);
    assert.ok(m && m.v === 4 && m.ms >= 760 && m.ms <= 1710, '数字タッチ（取り合い）: CPU の ms は見てから押すまで');
  } finally { performance.now = real; }
}

console.log('rules57-logic OK');
