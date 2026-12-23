// 2026-12-23 の網羅点検の直しの確認（盤とカードの組。画面に頼らない部分。node tools/probes/tenken1223-board-logic.mjs。数秒）。
//   大富豪の人数が減ったときの引き継ぎ・同じ点の順位（いろあわせ・大富豪・ポーカー・戦争・指スマ・リバーシ）・「待った」を出さない設定・
//   早送りで見せる長さ（ひたいカード・すごろく）・麻雀の待ちを使い切った形・すごろくの演出の間の札・あみだの足す前の点・方眼紙レースの車の動き始め・観戦の手札の印。
import assert from 'node:assert/strict';
import { mulberry32 } from '../../app/js/games/util.js';
import { GAMES, seatPoints } from '../../app/js/games/index.js';
import { endSound } from '../../app/js/sound.js';
import { _test as MJ } from '../../app/js/games/mahjong.js';
import { planOf, chipsBefore, GOAL } from '../../app/js/games/sugoroku.js';
import { beforeGot, traceAgo } from '../../app/js/games/amida.js';
import { slideOf } from '../../app/js/games/race.js';

Math.random = mulberry32(1223); // CPU のくじの種を固定する
const pn = (p) => 'P' + p;
// CPU どうしで決着まで打つ
function finish(G, n, seed, rules, max = 6000) {
  let s = G.init(n, seed, { rules });
  for (let i = 0; i < max && !G.result(s); i++) {
    const ref = G.referee?.(s);
    const p = [...Array(n).keys()].find((q) => G.canAct(s, q));
    const m = p === undefined ? null : G.cpu(s, p, rules);
    s = G.apply(s, m ? { ...m, p } : { ...ref.move, p: -1 });
    assert.ok(s, `${G.id}: CPU の手が通る`);
  }
  return s;
}
// 同じ点の人は、順位・音・成績表の点が同じになる
function sameForTies(name, res, pts) {
  for (let a = 0; a < pts.length; a++) for (let b = 0; b < a; b++) {
    if (pts[a] !== pts[b]) continue;
    const sp = seatPoints(res, pts.length);
    assert.deepEqual([res.place[a], endSound(res, a), sp[a]], [res.place[b], endSound(res, b), sp[b]], `${name}: 同じ点なら順位・音・成績表の点が同じ`);
  }
}

// 大富豪: 4人から3人に減ると前の順位が歯抜けになる。そのときは引き継がない（#67）
{
  const D = GAMES.daifugo;
  for (const [prev, why] of [[[1, 2, 3], '1位'], [[0, 1, 3], '3位'], [[0, 2, 3], '2位'], [[-1, 0, 1], '負の数']]) {
    for (const exchange of [true, false]) {
      let s = null;
      try { s = D.init(3, 7, { rules: { exchange }, prev }); } catch { /* 下で落とす */ }
      assert.ok(s && s.prevRank === null && s.phase === 'play' && s.turn >= 0, `大富豪: ${why}の人が抜けたら前の順位を引き継がない（カード交換 ${exchange}）`);
    }
  }
  assert.deepEqual(D.init(3, 7, { rules: { exchange: true }, prev: [2, 0, 1] }).prevRank, [2, 0, 1], '大富豪: 人数が同じなら引き継ぐ');
}

// 同じ点の順位（#46）
{
  const C = GAMES.colors;
  const c = C.init(4, 3, { rules: { match: 3 } });
  const res = C.result({ ...c, winner: 1, match: { ...c.match, pts: [0, 90, 0, 0], final: true } });
  assert.deepEqual(res.place, [2, 1, 2, 2], 'いろあわせ: 0点の3人は全員2位');
  assert.deepEqual([0, 1, 2, 3].map((p) => endSound(res, p)), ['lose', 'win', 'lose', 'lose'], 'いろあわせ: 0点の3人の音がそろう');
  assert.match(C.resultText(res, 3, pn), /^あなたは2位（0点）/);
  sameForTies('いろあわせ', res, res.pts);

  const D = GAMES.daifugo;
  const d = finish(D, 4, 5, { match: 3 });
  const dr = D.result({ ...d, match: { ...d.match, pts: [2, 5, 5, 6] } });
  assert.deepEqual(dr.place, [4, 2, 2, 1], '大富豪: 同じ合計点は同じ順位');
  assert.match(D.resultText(dr, 2, pn), /^あなたは2位（5点）/);
  sameForTies('大富豪', dr, dr.pts);

  const P = GAMES.poker;
  const q = finish(P, 4, 9, {});
  const pr = P.result({ ...q, wins: [1, 2, 5, 2], ranking: [2, 1, 3, 0] });
  assert.deepEqual(pr.place, [4, 2, 1, 2], 'ポーカー: 同じ勝ち数は同じ順位');
  assert.deepEqual([1, 3].map((p) => P.resultText(pr, p, pn)), ['あなたは2位', 'あなたは2位'], 'ポーカー: 文も同じ順位');
  sameForTies('ポーカー', pr, pr.pts);
  // チップを賭ける形: 残っている人は持ち点で、脱落した人は並びの順のまま
  const ch = { ...q, rules: { ...q.rules, mode: 'chips' }, chips: [300, 0, 300, 900, 0], n: 5, outAt: [null, 2, null, null, 4], outOrder: [1, 4], ranking: [3, 0, 2, 4, 1], over: true };
  const cr = P.result(ch);
  assert.deepEqual(cr.place, [2, 5, 2, 1, 4], 'ポーカー（チップ）: 同じ持ち点は同じ順位、脱落した人は後の人ほど上');
  assert.deepEqual([0, 2].map((p) => P.resultText(cr, p, pn)), ['あなたは2位', 'あなたは2位']);
  const tie = P.result({ ...ch, chips: [500, 0, 500, 500, 0], ranking: [0, 2, 3, 4, 1] });
  assert.deepEqual([tie.winners, tie.place], [[0, 2, 3], [1, 5, 1, 1, 4]], 'ポーカー（チップ）: 同点優勝は全員1位');
}

// 戦争の引き分け（#1）・指スマの「最初に抜けた人の勝ち」（#2）
{
  const S = GAMES.sensou;
  let draws = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const n = 2 + (seed % 3);
    const s = finish(S, n, seed, {});
    const r = S.result(s);
    if (!r.draw) { assert.equal(r.place[r.winner], 1); continue; }
    draws++;
    const out = new Set(s.out);
    r.place.forEach((v, p) => assert.ok(out.has(p) ? v > 1 : v === 1, '戦争: 引き分けで残った人は全員1位、抜けた人は続きの順位'));
  }
  assert.ok(draws > 5, `戦争: 引き分けの対局が出る（${draws}）`);

  const Y = GAMES.yubisuma;
  for (let seed = 1; seed <= 40; seed++) {
    const n = 2 + (seed % 4);
    const r = Y.result(finish(Y, n, seed, { end: 'first' }));
    assert.deepEqual(r.place, r.place.map((_, p) => (p === r.winner ? 1 : 2)), '指スマ: 最初に抜けた人のほかは全員同じ順位');
    assert.deepEqual(seatPoints(r, n), r.place.map((v) => (v === 1 ? n - 1 : 0)), '指スマ: 抜けていない人の成績表の点は全員0点');
    assert.deepEqual(r.place.map((_, p) => endSound(r, p)), r.place.map((v) => (v === 1 ? 'win' : 'lose')), '指スマ: 音もそろう');
  }
  assert.equal(Y.result(finish(Y, 4, 3, { end: 'last' })).place, undefined, '指スマ: 最後の1人までは今までどおり抜けた順');
}

// リバーシ3〜4人の「順位で点」（#24）
{
  const R = GAMES.reversi;
  const s = R.init({ rules: { players: 4 }, seed: 1 });
  const board = (c) => { const b = Array(s.board.length).fill(null); let i = 0; c.forEach((k, p) => { for (let j = 0; j < k; j++) b[i++] = p; }); return b; };
  const pts = (c) => seatPoints(R.result({ ...s, over: true, board: board(c) }), 4);
  assert.deepEqual(pts([11, 22, 11, 20]), [0, 3, 0, 2], 'リバーシ4人: 2位にも点が入る');
  assert.deepEqual(pts([18, 14, 14, 18]), [2, 0, 0, 2], 'リバーシ4人: 1位が並んだら下とだけ差が付く');
}

// 「待った」を出さない設定（#22。main.js は noUndo が true か noUndo(詳細設定) が true のとき出さない）
for (const [id, key] of [['sukumi', 'fuse'], ['tasuu', 'together'], ['akari', 'hide']]) {
  const G = GAMES[id];
  assert.ok(G.settings.some((x) => x.key === key), `${G.name}: 詳細設定の鍵 ${key} がある`);
  assert.equal(typeof G.noUndo, 'function', `${G.name}: noUndo は詳細設定で決める`);
  assert.deepEqual([G.noUndo({ [key]: true }), G.noUndo({ [key]: false }), G.noUndo({}), G.noUndo(undefined)], [true, false, false, false], `${G.name}: 隠すものがあるときだけ待ったを出さない`);
}

// ひたいカード: 脱落した人が出た回の結果は、早送りでも 3.2秒見せる（#49）
{
  const H = GAMES.hitai;
  const s = H.init(3, 4, { rules: {} });
  const end = { ...s, phase: 'end', act: ['bet', 'bet', 'bet'], outOrder: [0] };
  assert.equal(H.ffDelay(end), H.cpuDelay(end), 'ひたいカード: 脱落した人が出た回の結果は、いつもと同じだけ見せる');
  assert.equal(H.ffDelay({ ...end, outOrder: [] }), 200, 'ひたいカード: だれも脱落しない回は早送り');
  assert.equal(H.ffDelay({ ...end, cards: [null, s.cards[1], s.cards[2]] }), 200, 'ひたいカード: 前の回に脱落した人だけなら早送り');
  assert.equal(H.ffDelay({ ...end, phase: 'bet' }), 200, 'ひたいカード: 選ぶ番は早送り');
}

// すごろく: 早送りでも前の手の演出を見せ終わる（#29）・演出の間の札は振る前（#30）
{
  const G = GAMES.sugoroku;
  let skips = 0, ends = 0;
  for (let seed = 1; seed <= 30; seed++) {
    let s = G.init(2 + (seed % 3), seed, { rules: {} });
    while (!G.result(s)) {
      const m = G.cpu(s, s.turn);
      const nx = G.apply(s, { ...m, p: s.turn });
      const plan = planOf(nx.last);
      assert.ok(G.ffDelay(nx) >= (plan?.total ?? 0) + 200, 'すごろく: 早送りでも前の手の演出を見せ終わる');
      if (plan) {
        assert.deepEqual(chipsBefore(nx, nx.last), { pos: s.pos, rest: s.rest }, 'すごろく: 演出の間の札は振る前のマスと1回休み');
        if (nx.last.skipped.length) skips++;
        if (nx.pos.includes(GOAL)) ends++;
      }
      s = nx;
    }
  }
  assert.ok(skips > 5 && ends === 30, `すごろく: 休みで飛ばす手（${skips}）とゴールの手（${ends}）を見た`);
}

// あみだくじ陣取り: 光がたどっている間の点は、この回の点を足す前（#30）
{
  const A = GAMES.amida;
  let s = A.init(3, 11, { rules: { minus: true } });
  let seen = 0;
  for (let i = 0; i < 200 && !A.result(s); i++) {
    const p = [0, 1, 2].find((q) => A.canAct(s, q));
    const nx = A.apply(s, p === undefined || s.phase === 'shown' ? { ...A.referee(s).move, p: -1 } : { ...A.cpu(s, p), p });
    if (nx.phase === 'shown') { assert.deepEqual(beforeGot(nx), s.scores, 'あみだ: 光がたどる間は前の回までの点'); seen++; }
    s = nx;
  }
  assert.equal(seen, 3);
  const r = { seed: 5, round: 1 };
  assert.equal(traceAgo(r, true, 1000), 0, 'あみだ: 新しく届いた手で光がたどり始める');
  assert.equal(traceAgo(r, false, 1800), 800, 'あみだ: 途中で描き直しても続きから');
  assert.equal(traceAgo({ seed: 5, round: 2 }, false, 9000), Infinity, 'あみだ: 読み込み直した画面では待たせずに結果を出す');
}

// 方眼紙レース: 車が滑り始めるのは一斉に動いた手だけ。だれかが決めた手では始めない（#21）
{
  const G = GAMES.race;
  const run = (s, t, fresh = true) => slideOf(s, fresh, t);
  let s = G.init(3, 21, { rules: {} });
  run(s, 0);
  s = G.apply(s, { p: -1, t: 'next' });
  assert.ok(run(s, 100).moved.every((v) => !v), '方眼紙レース: 始まりでは動かさない');
  let t = 1000;
  let still = 0; // 休み・ぶつかったで動かなかった車
  for (let k = 0; k < 12 && s.phase === 'open'; k++) {
    for (let p = 0; p < 3; p++) {
      if (!G.canAct(s, p)) continue;
      const a = [0, 1].map(() => Math.floor(Math.random() * 3) - 1); // はみ出しも起きるように、向きはくじで選ぶ（選べない所なら CPU の手）
      s = G.apply(s, { p, t: 'go', k: s.k, a }) ?? G.apply(s, { ...G.cpu(s, p), p });
      const r = run(s, t += 700);
      assert.ok(r.ago > 450, '方眼紙レース: だれかが決めただけの手では、車を動かし直さない');
    }
    const before = s.trails.map((x) => x.length);
    s = G.apply(s, { p: -1, t: 'close' });
    const r = run(s, t += 700);
    assert.equal(r.ago, 0, '方眼紙レース: 一斉に動いた手で滑り始める');
    assert.deepEqual(r.moved, s.trails.map((x, p) => x.length > before[p]), '方眼紙レース: 走った車だけ');
    still += r.moved.filter((v) => !v).length;
    assert.equal(run(s, t + 200, false).ago, 200, '方眼紙レース: 途中で描き直しても続きから');
  }
  assert.ok(still > 0, '方眼紙レース: 動かない車がいる手も見た');
  const other = { ...s, seed: s.seed + 1 };
  assert.ok(run(other, t, false).ago > 450, '方眼紙レース: 途中から開いた画面では動かさない');
}

// 麻雀: 待ちの牌を自分で4枚とも使っている形は「テンパイ」と出さない（#57）
{
  const M = GAMES.mahjong;
  const used = () => { const n = {}; return (str) => { const out = []; for (const [, d, c] of str.matchAll(/(\d+)([mpsz])/g)) for (const x of d) { const k = 'mpsz'.indexOf(c) * 9 + Number(x) - 1; n[k] = (n[k] ?? 0) + 1; out.push(k * 4 + n[k] - 1); } return out; }; };
  const view = (str, { pon = null, sel = null } = {}) => {
    const s = M.init(4, 5, { rules: {} });
    const t = used();
    if (pon) { const tiles = t(pon); s.h.melds[0] = [{ type: 'pon', tiles, from: 1, called: tiles[0] }]; }
    s.h.hands[0] = t(str);
    const id = sel === null ? null : s.h.hands[0].findLast((x) => MJ.kindOf(x) === used()(sel)[0] >> 2);
    return { v: MJ.shantenView(s, 0, id), w: MJ.waitsOf(s, 0) };
  };
  assert.deepEqual(view('1111m456p789p234s'), { v: { n: 1, after: false }, w: [] }, '麻雀: 一萬4枚の単騎待ちはテンパイでない');
  assert.equal(view('1z456p789p234s', { pon: '111z' }).v.n, 1, '麻雀: ポンした東の4枚目の単騎待ちはテンパイでない');
  assert.deepEqual(view('1111m456p789p234s5z', { sel: '5z' }).v, { n: 1, after: true }, '麻雀: 切ると待ちが無い形になる牌を選んだとき');
  assert.deepEqual(view('1111m456p789p234s5z').v, { n: 0, after: false }, '麻雀: 14枚で、一萬を切れば白の単騎待ちになる形はテンパイ');
  assert.deepEqual(view('1111m456p789p234s1z', { sel: '1m' }).v, { n: 0, after: true }, '麻雀: 一萬を切って東の単騎待ち');
  assert.equal(view('1112m456p789p234s').v.n, 0, '麻雀: ふつうのテンパイは 0 のまま');
  assert.equal(view('1112m456p789p234s2m').v.n, -1, '麻雀: 和了りの形は -1 のまま');
  assert.equal(view('1133557799m112p').v.n, 0, '麻雀: 七対子のテンパイ');
  assert.equal(view('19m19p19s1234567z').v.n, 0, '麻雀: 国士無双の13面待ち');
  // 1回の重さ（テンパイの14枚の形で、選ぶ前がいちばん重い）
  const t0 = performance.now();
  for (let i = 0; i < 50; i++) view('1111m456p789p234s5z');
  const ms = (performance.now() - t0) / 50;
  assert.ok(ms < 20, `麻雀: 1回 ${ms.toFixed(2)}ms（画面を描くたびに呼ぶので重くしない）`);
  if (process.argv.includes('-v')) console.log(`shantenView ${ms.toFixed(2)}ms`);
}

// 観戦の「みんなの手札を開く」の印（#47。札の絵は要らないので、document は文字を覚えるだけの入れ物にする）
{
  const mk = () => ({ kids: [], style: { setProperty() {} }, dataset: {}, classList: { add() {} }, setAttribute() {}, append(...x) { this.kids.push(...x); }, set innerHTML(v) { this.kids.push(v); }, set textContent(v) { this.kids.push(v); } });
  const text = (e) => (typeof e === 'string' ? e : e?.kids ? e.kids.map(text).join('|') : '');
  const had = globalThis.document;
  globalThis.document = { createElement: mk };
  const o = { names: ['い', 'ろ', 'は', 'に'] };
  try {
    const C = GAMES.colors, V = GAMES.sevens, D = GAMES.daifugo;
    const c = C.init(4, 1, { rules: { cap: true } });
    const t1 = text(C.peekHands({ ...c, hands: [[], [], c.hands[2], c.hands[3]], out: [true, false, false, false] }, o));
    assert.ok(t1.includes('脱落') && t1.includes('上がり'), 'いろあわせ: 脱落した人は「脱落」、出し切った人は「上がり」');
    const v = V.init(4, 1, { rules: {} });
    const t2 = text(V.peekHands({ ...v, hands: [[], [], v.hands[2], v.hands[3]], outs: [0] }, o));
    assert.ok(t2.includes('失格') && t2.includes('上がり'), '七並べ: 失格した人は「失格」');
    const d = D.init(4, 1, { rules: {} });
    const t3 = text(D.peekHands({ ...d, hands: [[], [], d.hands[2], d.hands[3]], fouls: [0], out: [1] }, o));
    assert.ok(t3.includes('最下位') && t3.includes('上がり'), '大富豪: 反則上がりの人は「最下位」');
  } finally { globalThis.document = had; }
}

console.log('OK tenken1223-board');
