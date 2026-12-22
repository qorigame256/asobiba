// 63回目の案（2026-12-22）の、画面に頼らない部分の確認（node tools/probes/rules63-logic.mjs。数秒。tools/test-logic.mjs からも流す）。
//   はさみ将棋のかくれ大将・四目並べの続けて同じ列に置けない・競馬の予想の内緒の調子・闇鍋のあーん・一筆書きの問題を描く・間違い探しの仕込む人。
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
import { knownOf, cpuLook, HORSES } from '../../app/js/games/keiba.js';
import { isTrail, eulerPath, drawnFigure, DRAW_E } from '../../app/js/games/hitofude.js';
import { makerOf, makeScene, pickScene, CANDS } from '../../app/js/games/machigai.js';
import { mulberry32 } from '../../app/js/games/util.js';

const real = Math.random, now = performance.now.bind(performance);
let shift = 0;
performance.now = () => now() + shift;
Math.random = mulberry32(20261222);
const okBy = (G) => (s, m) => { const t = G.apply(s, m); assert.ok(t, `${G.name}: 受け付けるはずの手 ${JSON.stringify(m)}`); return t; };
const host = (t) => ({ p: -1, t });
// 盤のゲームを CPU どうしで最後まで。同じ手の一覧から同じ局面になるかも見る
function board(G, rules, seed) {
  let s = G.init({ rules, seed });
  const moves = [];
  for (let k = 0; !G.result(s); k++) {
    assert.ok(k < 700, `${G.name}: 終わらない ${JSON.stringify(rules)}`);
    const m = G.cpu(s, G.turn(s), rules);
    moves.push(m);
    s = okBy(G)(s, m);
  }
  assert.deepEqual(moves.reduce((a, m) => G.apply(a, m), G.init({ rules, seed })), s, `${G.name}: 同じ手の一覧から同じ局面`);
  return s;
}
// 全員が同時に動くゲームを CPU だけで最後まで
function party(G, n, seed, rules, see = () => {}) {
  let s = G.init(n, seed, { rules });
  const moves = [];
  for (let k = 0; !G.result(s); k++) {
    assert.ok(k < 3000, `${G.name}: 終わらない`);
    for (let p = 0; p < n; p++) if (G.canAct(s, p)) G.cpu(s, p);
    shift += 20000;
    let m = null;
    for (let p = 0; p < n && !m; p++) { const c = G.canAct(s, p) ? G.cpu(s, p) : null; if (c) m = { ...c, p }; }
    m ??= { ...G.referee(s).move, p: -1 };
    moves.push(m);
    const t = okBy(G)(s, m);
    see(s, m, t);
    s = t;
  }
  assert.deepEqual(moves.reduce((a, m) => G.apply(a, m), G.init(n, seed, { rules })), s, `${G.name}: 同じ手の一覧から同じ局面`);
  return s;
}

try {
  /* ---------- はさみ将棋: かくれ大将 ---------- */
  {
    const G = GAMES.hasami, go = okBy(G), at = (r, c) => r * 9 + c, mv = (a, b) => a * 81 + b;
    assert.equal('king' in G.init({ rules: {} }), false, 'かくれ大将: なしのときは今までと同じ局面');
    const s0 = G.init({ rules: { king: 'on' } });
    assert.equal(G.apply(s0, mv(at(8, 0), at(7, 0))), null, 'かくれ大将: 大将を選ぶまで駒は動かせない');
    assert.equal(G.apply(s0, { king: at(0, 0) }), null, 'かくれ大将: 相手の駒は大将にできない');
    let s = go(s0, { king: at(8, 4) });
    assert.equal(s.turn, 1);
    s = go(s, { king: at(0, 4) });
    assert.deepEqual([s.turn, s.ply, s.king], [0, 0, [at(8, 4), at(0, 4)]], 'かくれ大将: 選び終えたら1番手から。手数には数えない');
    assert.equal(G.apply(s, { king: at(8, 1) }), null, 'かくれ大将: あとから選び直せない');
    assert.equal(G.judge(s), null, 'かくれ大将: 決着まで形勢を数えない（大将が分かるため）');
    s = go(s, mv(at(8, 4), at(5, 4)));
    assert.equal(s.king[0], at(5, 4), 'かくれ大将: 大将は駒に付いていく');
    // と が (5,3) と (5,5) ではさむと、1個でも決着
    const lab = { ...s, board: s.board.map((v, i) => (i === at(5, 3) ? 1 : v)) };
    lab.board[at(0, 3)] = null;
    const w = go(lab, mv(at(0, 5), at(5, 5)));
    assert.deepEqual([w.taken, w.won], [[0, 1], { winner: 1, king: true }], 'かくれ大将: 大将を取られたらその場で負け');
    const no = go({ ...lab, king: [at(8, 0), at(0, 4)] }, mv(at(0, 5), at(5, 5)));
    assert.equal(no.won, null, 'かくれ大将: 大将でない駒なら1個では決まらない');
    // CPU は相手の大将がどれかで手を変えない（同じ乱数なら同じ手）
    // （(5,4) の1個か、(3,6)(3,7) の2個を取れる盤。のぞいていれば、大将が (5,4) のときだけ1個の方を取る）
    const two = { ...lab, board: lab.board.slice() };
    for (const [a, b] of [[at(8, 6), at(3, 6)], [at(8, 7), at(3, 7)], [at(0, 2), at(3, 5)]]) { two.board[b] = two.board[a]; two.board[a] = null; }
    for (let i = 0; i < 20; i++) {
      const pick = (k) => { Math.random = mulberry32(i); return G.cpu({ ...two, turn: 1, king: [k, at(0, 4)] }, 1, { cpu: 'normal' }); };
      assert.equal(pick(at(5, 4)), pick(at(8, 0)), 'かくれ大将: CPU はほかの人の大将を見ない');
    }
    Math.random = mulberry32(7);
    // 3人: 大将を取られたら脱落して駒が消え、続く
    let t = G.init({ rules: { king: 'on', players: 3 } });
    for (const k of [at(8, 4), at(4, 8), at(4, 0)]) t = go(t, { king: k });
    const b3 = t.board.slice(); b3[at(4, 8)] = null; b3[at(4, 4)] = 1; b3[at(4, 3)] = 0; b3[at(8, 5)] = 0;
    const u = go({ ...t, board: b3, king: [at(8, 4), at(4, 4), at(4, 0)] }, mv(at(8, 5), at(4, 5)));
    assert.deepEqual([u.alive, u.out, u.won, u.turn, u.board.includes(1)], [[true, false, true], [{ p: 1, why: 'king' }], null, 2, false], 'かくれ大将: 3人では脱落して駒が消え、次の人の番');
    let byKing = 0;
    for (let i = 0; i < 12; i++) { const r = board(G, { king: 'on', size: 7, players: 2 + (i % 2) }, i); byKing += r.won.king || r.out?.some((x) => x.why === 'king') ? 1 : 0; }
    assert.ok(byKing > 0, 'かくれ大将: CPU どうしで大将が取られて決まることがある');
  }

  /* ---------- 四目並べ: 続けて同じ列に置けない ---------- */
  {
    const G = GAMES.connect4, go = okBy(G);
    assert.equal('prev' in G.init({ rules: {} }), false, '続けて同じ列: なしのときは今までと同じ局面');
    let s = go(G.init({ rules: { lastcol: 'on' } }), 3);
    s = go(s, 3);
    assert.equal(G.apply(s, 3), null, '続けて同じ列: 自分が前の番に落とした列には落とせない');
    s = go(go(s, 0), 1);
    assert.ok(G.apply(s, 3), '続けて同じ列: 1回ほかの列に落とせば、また落とせる');
    const full = G.init({ rules: { lastcol: 'on' } });
    const one = { ...full, grid: full.grid.map((_, i) => (i % 7 === 2 && i < 14 ? null : (Math.floor(i / 7) + Math.floor((i % 7) / 2)) % 2)), prev: [2, null] };
    assert.ok(G.apply(one, 2), '続けて同じ列: そこしか残っていなければ落とせる');
    let p = go(go(G.init({ rules: { lastcol: 'on', pop: 'on' } }), 3), 2);
    assert.equal(G.apply(p, 3), null, '続けて同じ列: ポップアウトでも効く');
    p = go(p, { pop: 3 });
    assert.equal(p.prev[0], null, '続けて同じ列: 抜いた次の番はどの列にも落とせる');
    for (const rules of [{}, { cpu: 'normal' }, { pop: 'on' }, { players: 3 }, { players: 4, block: 'on' }]) for (let i = 0; i < 4; i++) board(G, { ...rules, lastcol: 'on' }, i);
  }

  /* ---------- 競馬の予想: 内緒の調子 ---------- */
  {
    const G = GAMES.keiba, go = okBy(G);
    const off = G.init(3, 5, { rules: { hidden: 'off' } });
    assert.deepEqual([off.phase, 'tips' in off, 'hidden' in off.rules], ['bet', false, false], '内緒の調子: なしのときは今までと同じ局面');
    for (let i = 0; i < 300; i++) {
      const k = Array.from({ length: 10 }, (_, p) => knownOf(i * 77 + 1, i % 8, p));
      assert.ok(k.every((v) => v.length === 3 && new Set(v).size === 3 && v.every((h) => h >= 0 && h < HORSES)), '内緒の調子: 3頭ずつ見える');
      assert.equal(new Set(k.map((v) => v.slice().sort().join())).size, 10, '内緒の調子: 見える3頭は人ごとに違う');
      assert.equal(new Set([...k[0], ...k[1]]).size, 6, '内緒の調子: 2人なら、どの馬もどちらか1人が知っている');
    }
    let s = G.init(3, 5, { rules: { hidden: 'on', rounds: 3 } });
    assert.equal(s.phase, 'tip');
    assert.equal(G.apply(s, { p: 0, t: 'bet', r: 0, b: [1, 0, 0, 0, 0, 0] }), null, '内緒の調子: おすすめの間は賭けられない');
    s = go(s, { p: 0, t: 'tip', r: 0, h: 4 });
    assert.equal(G.apply(s, { p: 0, t: 'tip', r: 0, h: 1 }), null, '内緒の調子: おすすめは1回だけ');
    assert.equal(G.apply(s, { p: 1, t: 'tip', r: 0, h: 6 }), null);
    s = go(s, host('tips'));
    assert.deepEqual([s.phase, s.tips], ['bet', [4, -1, -1]], '内緒の調子: 言わなかった人は −1');
    assert.equal(G.apply(s, { p: 1, t: 'tip', r: 0, h: 1 }), null, '内緒の調子: 賭ける場面ではもう言えない');
    // CPU は知らない馬の調子を見ない
    const know = knownOf(s.seed, 0, 1), hid = [0, 1, 2, 3, 4, 5].find((h) => !know.includes(h));
    const cond = (h, v) => ({ ...s, race: { ...s.race, cond: s.race.cond.map((c, i) => (i === h ? v : c)) } });
    assert.deepEqual(cpuLook(cond(hid, 0), 1), cpuLook(cond(hid, 4), 1), '内緒の調子: CPU は知らない馬の調子を見ない');
    assert.notDeepEqual(cpuLook(cond(know[0], 0), 1), cpuLook(cond(know[0], 4), 1), '内緒の調子: CPU は知っている馬の調子を見る');
    s = go(go(go(go(s, host('close')), host('run')), host('done')), host('next'));
    assert.deepEqual([s.phase, s.tips], ['tip', [null, null, null]], '内緒の調子: 次のレースもおすすめから');
    for (const n of [2, 5, 10]) party(G, n, n * 31, { hidden: 'on', rounds: 3 });
  }

  /* ---------- 闇鍋: あーん ---------- */
  {
    const G = GAMES.yaminabe, go = okBy(G);
    const off = G.init(3, 9, { rules: { aan: 'off' } });
    assert.deepEqual(['fed' in off, 'feeds' in off, 'aan' in off.rules], [false, false, false], 'あーん: なしのときは今までと同じ局面');
    const it = (k, by = -1) => ({ k, by });
    const eat = (p, v, to) => ({ p, t: 'eat', r: 0, k: 1, go: v, ...(to !== undefined && { to }) });
    // 1口目: 0=お肉5・1=たまご3・2=ねぎ1。2口目からの具を決めて試す
    const start = (rest, rules = { aan: 'on' }) => {
      const s = go(G.init(3, 9, { rules }), host('lid'));
      const pot = [it('niku'), it('tamago'), it('negi'), ...rest, ...Array(9).fill(it('negi'))];
      return go({ ...s, pot, drawn: pot.slice(0, 3).map((x, p) => ({ p, ...x })) }, host('took'));
    };
    const bite = (s, ms) => go(go(ms.reduce(go, s), host('close')), host('took'));
    assert.equal(G.apply(start([], {}), eat(0, true, 1)), null, 'あーん: なしのときは使えない');
    const s0 = start([]);
    assert.equal(G.apply(s0, eat(0, true, 0)), null, 'あーん: 自分にはできない');
    assert.equal(G.apply(s0, eat(0, false, 1)), null, 'あーん: ごちそうさまと一緒には使えない');
    let s = bite(start([it('niku'), it('negi'), it('negi')]), [eat(0, true, 1), eat(1, true), eat(2, true)]);
    assert.deepEqual([s.bank, s.fed], [[5 + 3, 3 + 1 + 2, 2], [true, false, false]], 'あーん: 食べ物は半分ずつ（割り切れない分は食べさせた人）');
    assert.equal(G.apply(s, { p: 0, t: 'eat', r: 0, k: 2, go: true, to: 1 }), null, 'あーん: 1局に1回だけ');
    s = bite(start([it('taiya', 2), it('niku'), it('negi')]), [eat(0, true, 1), eat(1, true), eat(2, true)]);
    assert.deepEqual([s.bank, s.out], [[5, 0, 2], [null, 'bust', null]], 'あーん: 変な物なら食べさせられた人だけアウト（同じ口の食べ物の点も消える）');
    assert.equal(s.prize[2], 4, 'あーん: 変な物を入れた人のごほうびは入る');
    s = bite(start([it('taiya', 1), it('niku'), it('negi')]), [eat(0, true, 1), eat(1, true), eat(2, true)]);
    assert.equal(s.prize[1], 0, 'あーん: 自分が入れた変な物を食べさせられたら、ごほうびは無い');
    s = bite(start([it('taiya'), it('niku')]), [eat(0, true, 1), eat(1, false), eat(2, true)]);
    assert.deepEqual([s.bank, s.out, s.fed[0]], [[0, 3, 6], ['bust', 'stop', null], false], 'あーん: 相手がごちそうさまなら自分で食べる（使わなかったことになる）');
    let fed = 0;
    for (let i = 0; i < 12; i++) party(G, 2 + (i % 9), 50 + i, { aan: 'on', rounds: 3 }, (a, m, b) => { if (m.t === 'close') fed += b.drawn.filter((x) => x.to !== undefined).length; });
    assert.ok(fed > 0, 'あーん: CPU も使う');
  }

  /* ---------- 一筆書き: 問題を描く ---------- */
  {
    const G = GAMES.hitofude, go = okBy(G);
    const off = G.init(3, 5, { rules: { author: 'off' } });
    assert.deepEqual([off.qs.length, 'figs' in off, 'author' in off.rules], [3, false, false], '問題を描く: なしのときは今までと同じ局面');
    // やさしい（3×3 の点）: 0 1 2 / 3 4 5 / 6 7 8
    const fig = (path) => drawnFigure('easy', path, mulberry32(1));
    const good = [0, 1, 2, 5, 8, 7, 6, 3, 0];
    assert.equal(fig(good).edges.length, 8);
    assert.ok(isTrail(fig(good), eulerPath(fig(good))), '問題を描く: 描いた図は一筆で描ける');
    assert.equal(fig([0, 1, 2, 5, 8]), null, '問題を描く: 線が少なすぎる図は出せない');
    assert.equal(fig([0, 2, 5, 8, 7, 6, 3, 0]), null, '問題を描く: 離れた点へは線を引けない');
    assert.equal(fig([0, 1, 0, 3, 6, 7, 8, 5]), null, '問題を描く: 同じ線は2回引けない');
    assert.equal(fig([0, 4, 1, 3, 6, 7, 8, 5]), null, '問題を描く: ななめどうしは交わらせない');
    assert.equal(fig([0, 1, 2, 4, 6, 3, 4, 5, 8, 7, 4, 0, 3]), null, '問題を描く: 線が多すぎる図は出せない');
    assert.ok(DRAW_E.easy[0] <= 8);
    let s = go(G.init(3, 5, { rules: { level: 'easy', author: 'on' } }), host('next'));
    assert.equal(s.phase, 'draw');
    s = go(s, { p: 1, t: 'fig', path: good });
    assert.equal(G.apply(s, { p: 1, t: 'fig', path: good }), null, '問題を描く: 出せるのは1回だけ');
    s = go(go(s, { p: 0, t: 'fig', path: null }), host('close'));
    assert.deepEqual([s.phase, s.q, s.qs.length, s.authors.slice().sort()], ['open', 0, 3, [0, 1, 2]], '問題を描く: 1人1問ずつ。描かなかった人もゲームが作った図で出題する');
    assert.deepEqual(s.qs[s.authors.indexOf(1)], s.figs[1], '問題を描く: 描いた図がその人の問題になる');
    const by = s.authors[0], [a, b] = [0, 1, 2].filter((p) => p !== by), path = eulerPath(s.qs[0]);
    assert.equal(G.apply(s, { p: by, t: 'done', q: 0, path, ms: 900 }), null, '問題を描く: 出題した人は自分の問題を解けない');
    s = go(go(go(s, { p: a, t: 'done', q: 0, path, ms: 900 }), { p: b, t: 'pass', q: 0 }), host('close'));
    assert.deepEqual([s.scores[by], s.scores[a], s.scores[b]], [1, 3, 0], '問題を描く: 解けなかった人の数だけ、出題した人に点');
    for (const [n, level] of [[2, 'easy'], [4, 'normal'], [7, 'hard']]) { const e = party(G, n, n, { author: 'on', level }); assert.equal(e.log.length, n, '問題を描く: 人数と同じ数の問題で終わる'); }
  }

  /* ---------- 間違い探し: 仕込む人 ---------- */
  {
    const G = GAMES.machigai, go = okBy(G);
    const off = G.init(3, 5, { rules: { maker: 'off' } });
    assert.deepEqual(['made' in off, 'miss' in off, 'maker' in off.rules], [false, false, false], '仕込む人: なしのときは今までと同じ局面');
    for (let i = 0; i < 200; i++) {
      const full = makeScene(i * 13 + 1, i % 10, CANDS);
      assert.equal(full.diffs.length, CANDS, '仕込む人: 候補がそろう');
      assert.equal(new Set(full.diffs.map((d) => d.item)).size, CANDS);
      const pic = pickScene(full, [1, 4, 9]);
      const diff = pic.left.map((v, k) => (JSON.stringify(v) === JSON.stringify(pic.right[k]) ? -1 : k)).filter((k) => k >= 0);
      assert.deepEqual(diff, [1, 4, 9].map((c) => full.diffs[c].item).sort((x, y) => x - y), '仕込む人: 選んだ所だけが違いになる');
    }
    let s = go(G.init(3, 5, { rules: { maker: 'on', diffs: '3' } }), host('go'));
    assert.deepEqual([s.phase, makerOf(s)], ['make', 0]);
    assert.deepEqual([0, 1, 2].map((p) => G.canAct(s, p)), [true, false, false], '仕込む人: 仕込むのは1人だけ');
    const mk = (p, c) => ({ p, t: 'make', r: 0, c });
    for (const m of [mk(1, [0, 1, 2]), mk(0, [0, 1]), mk(0, [0, 1, 1]), mk(0, [0, 1, CANDS])]) assert.equal(G.apply(s, m), null, '仕込む人: おかしな仕込みは弾く ' + JSON.stringify(m));
    s = go(s, mk(0, [7, 2, 5]));
    assert.deepEqual([s.phase, s.made[0]], ['play', [2, 5, 7]]);
    const find = (p, i) => ({ p, t: 'find', r: 0, i, ms: 1000 });
    assert.equal(G.apply(s, find(0, 0)), null, '仕込む人: 仕込んだ人は探せない');
    s = go(go(s, find(1, 2)), host('next'));
    assert.deepEqual(s.miss, [2, 0, 0], '仕込む人: 見つからなかった数だけ点');
    s = go(go(s, host('go')), host('next'));
    assert.deepEqual([s.phase, s.r, s.made[1].length, new Set(s.made[1]).size, makerOf(s)], ['play', 1, 3, 3, 1], '仕込む人: 決めなければくじで選ぶ');
    for (const n of [2, 3, 6]) {
      const e = party(G, n, n * 3, { maker: 'on', slow: n === 3 ? 'on' : 'off' });
      assert.equal(e.r + 1, n === 2 ? 4 : n, '仕込む人: 全員が同じ回数だけ仕込む');
      assert.equal(G.result(e).scores.reduce((x, y) => x + y, 0), (e.r + 1) * 5, '仕込む人: 見つけた数と見つからなかった数の合計は、違いの数の合計');
    }
  }
} finally { Math.random = real; performance.now = now; }
console.log('rules63 OK');
