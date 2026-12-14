// 砂山崩し（2026-12-10）の、画面に頼らない部分の確認（node tools/probes/sunayama-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   始めの山・崩れ（となりとの差が上限以下に収まる・砂の量が減らない）・点の列の書き方・手の受け付け（番・手の数・下限・上限）・
//   まん中を削ると倒れる・すそだけなら倒れない・同じ手の一覧から同じ局面・少しずつ削っても一度に削っても同じ・CPU どうしの対局。
//   QUICK=1 では CPU どうしの対局の数を減らす。
import assert from 'node:assert/strict';
import { GAMES, seatPoints } from '../../app/js/games/index.js';
import { mulberry32 } from '../../app/js/games/util.js';
import {
  N, C, U, MAXP, DMAX, DDIAG, BURY, TAKE_MIN, TAKE_MAX, MAX_PTS,
  makeHill, support, fallen, danger, digger, digAll, encodePts, decodePts, cpuMove, AMOUNTS,
} from '../../app/js/games/sunayama.js';

const G = GAMES.sunayama;
const QUICK = !!process.env.QUICK;
const sum = (h) => h.reduce((a, b) => a + b, 0);
const dig = (s, pts) => G.apply(s, { p: s.turn, t: 'dig', k: s.k, d: encodePts(pts) });
// 崩れが収まっている（となりとの差が上限以下）
function settled(h) {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    for (const [dx, dy, lim] of [[1, 0, DMAX], [0, 1, DMAX], [1, 1, DDIAG], [-1, 1, DDIAG]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      if (Math.abs(h[y * N + x] - h[ny * N + nx]) > lim) return false;
    }
  }
  return true;
}
// 角度 an（ラジアン）・半径 r0 から r1（マス）へまっすぐなぞる点の列
const line = (an, r0, r1, step = 0.5) => {
  const out = [];
  for (let r = r0; r0 > r1 ? r >= r1 : r <= r1; r += r0 > r1 ? -step : step) out.push([Math.round((C + Math.cos(an) * r) * U), Math.round((C + Math.sin(an) * r) * U), out.length === 0]);
  return out;
};

// 始めの山
{
  const a = makeHill(7), b = makeHill(7), c = makeHill(8);
  assert.deepEqual(a, b, '砂山崩し: 同じ種から同じ山');
  assert.notDeepEqual(a, c, '砂山崩し: 種が違えば山も少し違う');
  assert.ok(a.every((v) => Number.isInteger(v) && v >= 0), '砂山崩し: 高さは0以上の整数');
  assert.ok(settled(a), '砂山崩し: 始めの山は崩れが収まっている');
  const s = G.init(3, 7);
  assert.equal(s.hb, s.h[C * N + C] - BURY, '砂山崩し: 棒はてっぺんから BURY 埋まっている');
  assert.ok(s.s0 > 0 && !fallen(support(s.h, s.hb), s.s0) && danger(support(s.h, s.hb), s.s0) < 0.15, '砂山崩し: 始めは倒れない・ほとんど傾かない');
  assert.equal(s.turn, 0, '砂山崩し: 席0から');
}

// 点の列の書き方
{
  const pts = [[0, 0, true], [MAXP, 7, false], [123, MAXP, false], [5, 5, true]];
  assert.deepEqual(decodePts(encodePts(pts)), pts, '砂山崩し: 点の列は書いて戻せる');
  for (const bad of ['', '0000', '/', '/000', '/zz00', '/00zz', '/00-1', 5, null, '/' + '0000'.repeat(MAX_PTS + 1)]) assert.equal(decodePts(bad), null, `砂山崩し: 変な点の列は読まない（${String(bad).slice(0, 12)}）`);
}

// 手の受け付け
{
  const s = G.init(2, 11);
  const ok = [...line(0, 17, 7), ...line(0.35, 17, 7)];
  const m = { p: 0, t: 'dig', k: 0, d: encodePts(ok) };
  assert.equal(G.apply(s, { ...m, p: 1 }), null, '砂山崩し: 番でない人の手は弾く');
  assert.equal(G.apply(s, { ...m, k: 1 }), null, '砂山崩し: 手の数が違う手は弾く');
  assert.equal(G.apply(s, { ...m, d: 'x' }), null, '砂山崩し: 読めない点の列は弾く');
  assert.equal(G.apply(s, { ...m, d: encodePts([[2 * U, 2 * U, true], [3 * U, 2 * U, false]]) }), null, '砂山崩し: 下限まですくっていない手は弾く');
  const s1 = G.apply(s, m);
  assert.ok(s1, '砂山崩し: すそから内へなぞる手は通る');
  assert.equal(s1.k, 1, '砂山崩し: 手の数が進む');
  assert.equal(s1.turn, 1, '砂山崩し: 次の人の番');
  assert.ok(s1.last.taken >= TAKE_MIN && s1.last.taken <= TAKE_MAX, '砂山崩し: すくった量は下限と上限の間');
  assert.equal(sum(s.h) - sum(s1.h), s1.last.taken, '砂山崩し: 減った砂はすくった分だけ（崩れで砂は増えも減りもしない）');
  assert.ok(settled(s1.h), '砂山崩し: すくったあとも崩れが収まっている');
  assert.equal(G.apply(s1, m), null, '砂山崩し: 同じ手が2回届いても2回目は弾く');
  assert.equal(s1.last.h0, s.h, '砂山崩し: なぞる前の山を覚えている（流し直し用）');
  // 上限
  const long = [0, 1, 2, 3, 4, 5].flatMap((q) => line((q * Math.PI) / 3 + 0.2, 17, 9));
  const s2 = G.apply(s, { ...m, d: encodePts(long) });
  assert.ok(s2, '砂山崩し: 長くなぞっても通る');
  assert.equal(s2.last.taken, TAKE_MAX, '砂山崩し: すくえるのは上限まで');
  assert.equal(sum(s.h) - sum(s2.h), TAKE_MAX, '砂山崩し: 上限を超えた所は削れない');
}

// 倒れる・倒れない
{
  const s = G.init(4, 21);
  const around = [...line(0, 4, -4), ...line(0, -4, 4), ...line(0, 4, -4)]; // 棒のまわりを3往復
  const s1 = dig(s, around);
  assert.ok(s1 && s1.phase === 'end' && s1.last.fell, '砂山崩し: 棒のまわりを削ると倒れる');
  const res = G.result(s1);
  assert.equal(res.loser, 0, '砂山崩し: 倒した人が負け');
  assert.deepEqual(res.winners, [1, 2, 3], '砂山崩し: ほかの人は全員勝ち');
  assert.deepEqual(seatPoints(res, 4), [0, 1, 1, 1], '砂山崩し: 成績の点は倒した人だけ0');
  assert.equal(G.apply(s1, { p: 1, t: 'dig', k: 1, d: encodePts(line(1, 17, 9)) }), null, '砂山崩し: 決着のあとは打てない');
  // すそを1回すくうだけなら、どの向きからでも倒れない
  for (let q = 0; q < 8; q++) {
    const t = dig(s, [...line((q * Math.PI) / 4, 17, 7), ...line((q * Math.PI) / 4 + 0.35, 17, 7)]);
    assert.ok(t && !t.last.fell, '砂山崩し: すそを1回すくうだけでは倒れない');
  }
  // 倒れたかの整数の比べ方と、画面の傾きの度合いが合っている
  let st = G.init(2, 5);
  for (let i = 0; i < 12 && st.phase === 'play'; i++) {
    const g = digger(st.h, st.hb, st.s0);
    for (const p of line(i * 1.7, 17, 3)) g.point(p[0], p[1], p[2]);
    const sup = support(g.h, st.hb);
    if (fallen(sup, st.s0)) assert.ok(danger(sup, st.s0) >= 0.999, '砂山崩し: 倒れたら傾きの度合いは1');
    else assert.ok(danger(sup, st.s0) < 1.001, '砂山崩し: 倒れていなければ傾きの度合いは1以下');
    st = dig(st, line(i * 1.7, 17, 9)) ?? st;
  }
}

// 少しずつ削っても一度に削っても同じ（自分の手の下書き・ほかの人の様子・流し直しが apply と同じ山を出す）
{
  const s = G.init(3, 33);
  const pts = [...line(0.4, 17, 6), ...line(2.5, 16, 8), ...line(4, 17, 9)];
  const all = digAll(s, pts);
  const g = digger(s.h, s.hb, s.s0);
  for (const p of pts) g.point(p[0], p[1], p[2]);
  assert.deepEqual(g.h, all.h, '砂山崩し: 1点ずつ足しても同じ山');
  const half = digAll(s, pts, Math.floor(pts.length / 2));
  for (let i = Math.floor(pts.length / 2); i < pts.length; i++) half.point(pts[i][0], pts[i][1], pts[i][2]);
  assert.deepEqual(half.h, all.h, '砂山崩し: 途中から続けても同じ山');
  const s1 = dig(s, pts);
  assert.deepEqual(s1.h, all.h, '砂山崩し: apply と下書きが同じ山');
  assert.deepEqual(s.h, makeHill(33), '砂山崩し: 削っても前の局面の山は変わらない');
}

// 「量を決める」（詳細設定 amt。2026-12-10 の58回目の案）
{
  const off = G.init(3, 41), on = G.init(3, 41, { rules: { amt: true } });
  assert.deepEqual(Object.keys(G.init(3, 41, { rules: {} })), Object.keys(off), '量を決める: なしでは局面の形が今までと同じ');
  assert.ok(!('amt' in off) && !('lim' in off), '量を決める: なしでは amt・lim を持たない');
  assert.equal(on.lim, 1, '量を決める: 最初の人はふつう');
  const two = [...line(0, 17, 7), ...line(0.35, 17, 7)];
  const s1 = dig(on, two);
  assert.ok(s1 && s1.phase === 'pick' && s1.turn === 0, '量を決める: すくったら同じ人が量を選ぶ場面');
  assert.equal(s1.last.mx, TAKE_MAX, '量を決める: 手の記録にそのときの上限が残る');
  assert.equal(dig(off, two).last.mx, undefined, '量を決める: なしでは上限を残さない');
  assert.equal(G.apply(s1, { p: 0, t: 'dig', k: 1, d: encodePts(line(2, 17, 9)) }), null, '量を決める: 選ぶ場面ではすくえない');
  assert.equal(G.apply(s1, { p: 1, t: 'amt', a: 2 }), null, '量を決める: ほかの人は選べない');
  for (const a of [3, -1, 1.5, '2', undefined]) assert.equal(G.apply(s1, { p: 0, t: 'amt', a }), null, `量を決める: 変な量は弾く（${a}）`);
  assert.equal(G.apply(on, { p: 0, t: 'amt', a: 2 }), null, '量を決める: すくう前には選べない');
  const s2 = G.apply(s1, { p: 0, t: 'amt', a: 2 });
  assert.ok(s2 && s2.phase === 'play' && s2.turn === 1 && s2.lim === 2 && s2.k === s1.k && s2.last.a === 2, '量を決める: 選ぶと次の人の番になり、量が決まる（手の数は進めない）');
  assert.equal(G.apply(s2, { p: 0, t: 'amt', a: 0 }), null, '量を決める: 同じ選ぶ手が2回届いても2回目は弾く');
  assert.equal(G.result(s2), null, '量を決める: 選んでも決着しない');
  // たくさん: ふつうの上限を超えてすくえ、下限も上がる
  const long = [0, 1, 2, 3, 4, 5].flatMap((q) => line((q * Math.PI) / 3 + 0.2, 17, 9));
  const big = G.apply(s2, { p: 1, t: 'dig', k: s2.k, d: encodePts(long) });
  assert.ok(big && big.last.taken > TAKE_MAX && big.last.taken <= AMOUNTS[2].max, '量を決める: たくさんはふつうの上限より多くすくえる');
  assert.equal(big.last.mx, AMOUNTS[2].max, '量を決める: たくさんの上限が手の記録に残る');
  const g = digger(big.last.h0, big.hb, big.s0, big.last.mx);
  for (const p of decodePts(big.last.d)) g.point(p[0], p[1], p[2]);
  assert.deepEqual(g.h, big.h, '量を決める: 手の記録の上限で削り直すと同じ山（ほかの人の画面の流し直し）');
  const few = digAll(s2, two);
  if (!few.fell && few.taken < AMOUNTS[2].min) assert.equal(G.apply(s2, { p: 1, t: 'dig', k: s2.k, d: encodePts(two) }), null, '量を決める: たくさんの下限まですくわない手は弾く');
  else assert.fail('量を決める: 確かめに使う手がたくさんの下限に届いてしまう');
  // 少し: 1本でも通り、上限は小さい
  const s3 = G.apply(s1, { p: 0, t: 'amt', a: 0 });
  const small = G.apply(s3, { p: 1, t: 'dig', k: s3.k, d: encodePts(two) });
  assert.ok(small && small.last.taken <= AMOUNTS[0].max && small.last.taken >= AMOUNTS[0].min, '量を決める: 少しは少しの上限まで');
  // CPU: 8回すくって減った山で「たくさん」を言われても、道をつないで倒さずに下限まですくえる
  //   （道を1本しかつながないと、20回中13回倒した。今の作りは0回。2026-12-10 の実測）
  let safe = 0, tried = 0;
  for (let i = 0; i < 8; i++) {
    const rnd = mulberry32(77 + i);
    let s = G.init(2, 300 + i, { rules: { amt: true } });
    for (let k = 0; k < 8 && s.phase === 'play'; k++) {
      const t = G.apply(s, { ...cpuMove(s, rnd), p: s.turn });
      s = t.phase === 'end' ? t : G.apply(t, { p: t.turn, t: 'amt', a: k === 7 ? 2 : 1 });
    }
    if (s.phase !== 'play') continue;
    tried++;
    const t = G.apply(s, { ...cpuMove(s, rnd), p: s.turn });
    assert.ok(t, '量を決める: CPU のたくさんの手は通る');
    if (!t.last.fell) safe++;
    assert.ok(t.last.fell || t.last.taken >= AMOUNTS[2].min, '量を決める: CPU はたくさんの下限まですくう');
  }
  assert.ok(tried >= 6 && safe >= tried - 1, '量を決める: CPU は減った山でたくさんを言われてもたいてい倒さない');
  // CPU どうし: 量を選ぶ手も含めて決着まで進み、同じ手の一覧から同じ局面
  const picks = [0, 0, 0];
  for (let gi = 0; gi < 2; gi++) {
    const n = 2 + (gi % 5);
    let s = G.init(n, 700 + gi, { rules: { amt: true } });
    const moves = [];
    while (s.phase !== 'end' && moves.length < 160) {
      const m = { ...G.cpu(s, s.turn), p: s.turn };
      const t = G.apply(s, m);
      assert.ok(t, `量を決める: CPU の手はいつも通る（${m.t}）`);
      if (m.t === 'amt') picks[m.a]++;
      moves.push(m);
      s = t;
    }
    assert.equal(s.phase, 'end', '量を決める: CPU どうしでも決着する');
    let r = G.init(n, 700 + gi, { rules: { amt: true } });
    for (const m of moves) r = G.apply(r, m);
    assert.deepEqual(r.h, s.h, '量を決める: 同じ手の一覧から同じ山');
  }
  assert.ok(picks[2] > 0 && picks[1] + picks[0] > 0, '量を決める: CPU はたくさんもほかの量も選ぶ');
}

// 「削った分が点」（詳細設定 score。2026-12-14 の59回目の案）: なしは局面の形が今までと同じ・すくった量の点・倒した人は0点でいちばん下・量を決めると一緒でも動く
{
  const { ptsOf } = await import('../../app/js/games/sunayama.js');
  assert.ok(!('pts' in G.init(3, 41, { rules: {} })), '削った分が点: なしでは pts を持たない');
  const on = G.init(3, 41, { rules: { score: true } });
  assert.deepEqual(on.pts, [0, 0, 0]);
  const two = [...line(0, 17, 7), ...line(0.35, 17, 7)];
  const s1 = dig(on, two);
  assert.ok(s1.pts[0] === ptsOf(s1.last.taken) && s1.pts[0] >= ptsOf(TAKE_MIN) && s1.pts[1] === 0, '削った分が点: すくった量の点が入る');
  assert.deepEqual(on.pts, [0, 0, 0], '削った分が点: 前の局面の点は変わらない');
  const s2 = dig(s1, [...line(2.1, 17, 7), ...line(2.45, 17, 7)]);
  assert.ok(s2.pts[1] > 0 && s2.pts[0] === s1.pts[0], '削った分が点: 次の人の点');
  // まん中を削って倒す → 倒した人は0点・いちばん下・ほかは点の多い人が勝ち
  const s3 = dig(s2, [...line(0, 4, -4), ...line(0, -4, 4), ...line(0, 4, -4)]);
  assert.ok(s3.phase === 'end' && s3.last.fell && s3.last.p === 2, '削った分が点: 確かめの手で倒れる');
  const res = G.result(s3);
  assert.equal(s3.pts[2], 0, '削った分が点: 倒した人は0点');
  const top = s1.pts[0] >= s2.pts[1] ? 0 : 1;
  assert.deepEqual(res.winners, s1.pts[0] === s2.pts[1] ? [0, 1] : [top], '削った分が点: 倒した人のほかで点の多い人の勝ち');
  assert.equal(res.place[2], 3, '削った分が点: 倒した人はいちばん下');
  assert.equal(seatPoints(res, 3)[2], 0, '削った分が点: 成績表の点も倒した人がいちばん下');
  // 最初の人がいきなり倒しても、ほかの人（0点どうし）が勝ち
  const r0 = G.result(dig(on, [...line(0, 4, -4), ...line(0, -4, 4), ...line(0, 4, -4)]));
  assert.deepEqual([r0.winners, r0.place], [[1, 2], [3, 1, 1]], '削った分が点: いきなり倒したらほかの人が勝ち');
  // 量を決めると一緒: 選ぶ手で点は変わらない・CPU どうしで決着
  let s = G.init(4, 702, { rules: { score: true, amt: true } });
  for (let i = 0; i < 200 && s.phase !== 'end'; i++) {
    const t = G.apply(s, { ...G.cpu(s, s.turn), p: s.turn });
    assert.ok(t, '削った分が点: CPU の手はいつも通る');
    if (s.phase === 'pick') assert.deepEqual(t.pts, s.pts, '削った分が点: 量を選ぶ手では点は変わらない');
    s = t;
  }
  assert.ok(s.phase === 'end' && G.result(s).scores.reduce((a, b) => a + b, 0) > 0, '削った分が点: CPU どうしで決着して点が付く');
}

// CPU どうし（同じ手の一覧から同じ局面・決着まで進む・倒れるまでの長さ）
{
  const games = QUICK ? 6 : 14;
  const lens = [];
  for (let gi = 0; gi < games; gi++) {
    const n = 2 + (gi % 7);
    let s = G.init(n, 500 + gi);
    const moves = [];
    while (s.phase === 'play' && moves.length < 80) {
      const m = { ...cpuMove(s), p: s.turn };
      const t = G.apply(s, m);
      assert.ok(t, '砂山崩し: CPU の手はいつも通る');
      moves.push(m);
      s = t;
    }
    assert.equal(s.phase, 'end', '砂山崩し: CPU どうしでも決着する');
    lens.push(moves.length);
    if (gi < 3) {
      let r = G.init(n, 500 + gi);
      for (const m of moves) r = G.apply(r, m);
      assert.deepEqual(r.h, s.h, '砂山崩し: 同じ手の一覧から同じ山');
      assert.deepEqual(G.result(r), G.result(s), '砂山崩し: 同じ手の一覧から同じ結果');
    }
  }
  lens.sort((a, b) => a - b);
  const mid = lens[lens.length >> 1];
  assert.ok(mid >= 8 && mid <= 30, `砂山崩し: CPU どうしの対局はほどよい長さ（真ん中 ${mid} 手）`);
}

console.log('sunayama OK');
