// 盤のゲームの CPU の自動確認。使い方: node tools/test-cpu.mjs [ゲームの id ...]
// 反則の手を出さない・強さの順番どおりに勝ち越す・「つよい」のマルバツは負けない・1手にかかる時間 を確かめる。
// ゲームの id（例 kousen）を書くと、そのゲームの確認だけを流す（2026-12-01 本人の決定。全部では約7分かかるため）。
//   遊び方を変えた版（スーパーマルバツ・ポップアウト・3〜4人 など）は元のゲームの id にまとまる。最後の行は ALL OK でなく ONLY OK。
//   作業の途中は CPU を変えたゲームだけを流し、コミットの前は引数なしで全部を流す。
import assert from 'node:assert/strict';
const { GAMES } = await import('../app/js/games/index.js');
const { tictactoe: T, connect4: C, reversi: R } = GAMES;
const lv = (cpu) => ({ cpu });
const ONLY = process.argv.slice(2);
for (const id of ONLY) assert.ok(GAMES[id], `ゲームの id がありません: ${id}`);
const ran = new Set();
const on = (id) => { if (ONLY.length && !ONLY.includes(id)) return false; ran.add(id); return true; }; // このゲームの確認を流すか
const baseOf = (g) => Object.values(GAMES).find((x) => x.cpu === g.cpu)?.id ?? g.id; // 遊び方を変えた版（{ ...T, id: 'tictactoe9' } など）の元のゲーム
const results = {};
let s;

// a（先手）と b（後手）の強さで1局打って、勝った側（0 / 1 / null）を返す。1手の最長時間も記録する
let slowest = { ms: 0, id: '' };
function duel(g, a, b) {
  let s = g.init();
  let n = 0;
  while (!g.result(s)) {
    const p = g.turn(s);
    const t0 = performance.now();
    const m = g.cpu(s, p, lv(p === 0 ? a : b));
    const ms = performance.now() - t0;
    if (ms > slowest.ms) slowest = { ms, id: `${g.id}:${p === 0 ? a : b}` };
    const next = g.apply(s, m);
    assert.ok(next, `${g.id} の CPU（${p === 0 ? a : b}）が反則の手 ${m} を出した`);
    s = next;
    if (++n > 100) throw new Error(g.id + ' が終わらない');
  }
  return g.result(s).winner;
}

// 決まった局面での判断
if (on('tictactoe')) {
s = T.init();
for (const m of [0, 3, 1, 4]) s = T.apply(s, m); // ○ が 0・1、× が 3・4。○ の番
for (let k = 0; k < 20; k++) assert.equal(T.cpu(s, 0, lv('strong')), 2, 'マルバツ: 勝てる手があれば打つ');
s = T.init();
for (const m of [0, 3, 8, 4]) s = T.apply(s, m); // × が 3・4 で、5 に打たれると負け
for (let k = 0; k < 20; k++) assert.equal(T.cpu(s, 0, lv('strong')), 5, 'マルバツ: 負けそうなら止める');
}
if (on('connect4')) {
s = C.init();
for (const m of [0, 6, 0, 6, 0]) s = C.apply(s, m); // 赤が0列に3つ。黄の番
for (let k = 0; k < 10; k++) assert.equal(C.cpu(s, 1, lv('strong')), 0, 'コネクトフォー: 縦4を止める');
s = C.init();
for (const m of [3, 0, 3, 0, 3, 6]) s = C.apply(s, m); // 赤が3列に3つ。赤の番
for (let k = 0; k < 10; k++) assert.equal(C.cpu(s, 0, lv('strong')), 3,'コネクトフォー: 勝てる手は打つ');
}

// マルバツの「つよい」は負けない
const tally = (g, a, b, n) => {
  const r = { win: 0, lose: 0, draw: 0 };
  for (let k = 0; k < n; k++) {
    // 先手と後手を交互に入れ替える
    const w = k % 2 ? duel(g, b, a) : duel(g, a, b);
    const aSide = k % 2 ? 1 : 0;
    if (w === null) r.draw++; else if (w === aSide) r.win++; else r.lose++;
  }
  return r;
};
if (on('tictactoe')) {
let r = tally(T, 'strong', 'weak', 60);
assert.equal(r.lose, 0, 'マルバツ: つよいは よわい に負けない');
r = tally(T, 'strong', 'strong', 10);
assert.equal(r.draw, 10, 'マルバツ: つよい同士は必ず引き分け');
results.tictactoe = tally(T, 'normal', 'weak', 60);
}

// スーパーマルバツ: 反則を出さない・強さの順に勝ち越す・1手の時間
const TS = { ...T, id: 'tictactoe9', init: () => T.init({ rules: { size: 'super' } }) };
if (on('tictactoe')) {
s = TS.init();
s = { ...s, board: Object.assign(Array(81).fill(null), { 36: 0, 37: 0 }), next: 4 };
for (let k = 0; k < 10; k++) assert.equal(TS.cpu(s, 0, lv('strong')), 38, 'スーパーマルバツ: 小さい盤を取れる手を打つ');
}

// 消えるマルバツ・ポップアウト
const TV = { ...T, id: 'tictactoe-vanish', init: () => T.init({ rules: { size: 'vanish' } }) };
const TG = { ...T, id: 'tictactoe-gobble', init: () => T.init({ rules: { size: 'gobble' } }) };
const CP = { ...C, id: 'connect4-pop', init: () => C.init({ rules: { pop: 'on' } }) };
const RS = { ...R, id: 'reversi-corners', init: () => R.init({ rules: { corners: true } }) }; // 四隅封印
const RC = { ...R, id: 'reversi-corner', init: () => R.init({ rules: { corner: true } }) }; // 角でもう1手
if (on('tictactoe')) {
s = TV.init();
for (const m of [0, 3, 1, 4]) s = TV.apply(s, m); // ○ が 0・1、× が 3・4。○ の番
for (let k = 0; k < 10; k++) assert.equal(TV.cpu(s, 0, lv('strong')), 2, '消えるマルバツ: 勝てる手があれば打つ');
}

// 強い方が勝ち越す。対局数は [つよい-よわい, ふつう-よわい]。
// 対局数の決め方（このファイルの勝ち負けの確認すべてで同じ）: 1局ごとの勝ち負けの割合を数百〜6000局測り、
// 運で落ちる率が確認1つにつき0.1%前後になるようにした（2026-10-11。全体で1〜2%）。CPU の強さを変えたら測り直す
for (const [g, sn, nn] of [[C, 20, 26], [R, 12, 20], [RS, 16, 24], [RC, 12, 20], [TS, 12, 12], [TV, 20, 20], [CP, 12, 16], [TG, 20, 20]].filter(([g]) => on(baseOf(g)))) {
  const sw = tally(g, 'strong', 'weak', sn);
  const nw = tally(g, 'normal', 'weak', nn);
  results[g.id] = { strongVsWeak: sw, normalVsWeak: nw };
  assert.ok(sw.win > sw.lose * 2, `${g.id}: つよいが よわい に大きく勝ち越す ${JSON.stringify(sw)}`);
  assert.ok(nw.win > nw.lose, `${g.id}: ふつうが よわい に勝ち越す ${JSON.stringify(nw)}`);
}
// 3〜4人のマルバツ: 勝てる手を打つ・次の人の勝ちをふさぐ・つよい1人が よわい2人より多く勝つ
if (on('tictactoe')) {
  const rules3 = { players: 3 };
  let w = { ...T.init({ rules: rules3 }) };
  w = { ...w, board: Object.assign(Array(25).fill(null), { 0: 0, 1: 0, 10: 1, 11: 1 }), turn: 0 };
  for (let k = 0; k < 10; k++) assert.equal(T.cpu(w, 0, lv('strong')), 2, '3人マルバツ: 並べられる所に置く');
  // × が 6・18 にあり、真ん中の 12 に置かれると ななめに3つ。点数の計算だけでは別のマスを選ぶ局面（機械で探した）
  w = { ...w, board: Object.assign(Array(25).fill(null), { 3: 0, 5: 0, 6: 1, 18: 1, 0: 2, 8: 2 }), turn: 0 };
  for (let k = 0; k < 10; k++) assert.equal(T.cpu(w, 0, lv('strong')), 12, '3人マルバツ: 次の人の3つ目をふさぐ');
  for (const [n, wide] of [[3, 'auto'], [4, 'auto'], [3, '9-3']]) {
    const G = 150;
    let strongWins = 0;
    for (let g = 0; g < G; g++) {
      const seat = g % n; // つよいの席を回す
      let x = T.init({ rules: { players: n, wide } });
      let guard = 0;
      while (!T.result(x)) {
        const m = T.cpu(x, x.turn, { players: n, wide, cpu: x.turn === seat ? 'strong' : 'weak' });
        x = T.apply(x, m);
        assert.ok(x, '3人マルバツ: 反則を出さない');
        assert.ok(++guard <= 81);
      }
      if (T.result(x).winner === seat) strongWins++;
    }
    results['tictactoe' + n + ':' + wide] = { strongWinRate: Math.round(strongWins / G * 100) + '%' };
    assert.ok(strongWins / G > 1.5 / n, `${n}人マルバツ(${wide}): つよいが よわい より多く勝つ ${strongWins}/${G}`);
  }
  // 2人の広い盤（4つ並べ。22回目の案）: 強さの順。先手を交互に入れ替える（6×6 は先手がかなり有利なため）
  for (const [a, b] of [['normal', 'weak'], ['strong', 'normal']]) {
    const G = 80;
    let aWins = 0;
    let bWins = 0;
    for (let g = 0; g < G; g++) {
      const seat = g % 2;
      let x = T.init({ rules: { size: 'wide' } });
      while (!T.result(x)) {
        x = T.apply(x, T.cpu(x, x.turn, { size: 'wide', cpu: x.turn === seat ? a : b }));
        assert.ok(x, '2人の広い盤: 反則を出さない');
      }
      const win = T.result(x).winner;
      if (win === seat) aWins++; else if (win !== null) bWins++;
    }
    results['tictactoe2wide:' + a + '-' + b] = aWins + '勝' + bWins + '敗';
    assert.ok(aWins > bWins * 1.5, `2人の広い盤マルバツ: ${a} が ${b} に勝ち越す ${aWins}勝${bWins}敗`);
  }
}
// 3〜4人のコネクトフォー: 勝てる手を打つ・次の人の4つ目をふさぐ・上に乗せられて負ける所へ落とさない・つよい1人が よわい2人より多く勝つ
if (on('connect4')) {
  const base = C.init({ rules: { players: 3 } }); // 9列×7段。下の段はマス 54〜62
  const at = (o) => ({ ...base, grid: Object.assign(Array(63).fill(null), o), turn: 0 });
  let w = at({ 54: 0, 55: 0, 56: 0, 60: 1, 61: 2 });
  for (let k = 0; k < 10; k++) assert.equal(C.cpu(w, 0, lv('strong')), 3, '3人コネクトフォー: 並べられる所に落とす');
  // 次の人（黄）が 3列目、その次（緑）が 8列目で並べられる。先に番が来る黄をふさぐ
  w = at({ 54: 1, 55: 1, 56: 1, 62: 2, 53: 2, 44: 2, 58: 0, 59: 0 });
  for (let k = 0; k < 10; k++) assert.equal(C.cpu(w, 0, lv('strong')), 3, '3人コネクトフォー: 次の人の4つ目をふさぐ');
  // 5列目に落とすと、その上に黄が乗せて並ぶ。点数の計算だけでは5列目を選ぶ局面（機械で探した）
  w = at({ 39: 0, 40: 1, 43: 2, 48: 1, 49: 0, 50: 2, 52: 1, 53: 2, 54: 1, 56: 1, 57: 0, 58: 2, 59: 2, 61: 0, 62: 0 });
  for (let k = 0; k < 20; k++) assert.notEqual(C.cpu(w, 0, lv('strong')), 5, '3人コネクトフォー: 上に乗せられて負ける所へ落とさない');
  for (const n of [3, 4]) {
    const G = 150;
    let strongWins = 0;
    for (let g = 0; g < G; g++) {
      const seat = g % n; // つよいの席を回す
      let x = C.init({ rules: { players: n } });
      let guard = 0;
      while (!C.result(x)) {
        const t0 = performance.now();
        const m = C.cpu(x, x.turn, { players: n, cpu: x.turn === seat ? 'strong' : 'weak' });
        const ms = performance.now() - t0;
        if (ms > slowest.ms) slowest = { ms, id: 'connect4-' + n };
        x = C.apply(x, m);
        assert.ok(x, n + '人コネクトフォー: 反則を出さない');
        assert.ok(++guard <= 99);
      }
      if (C.result(x).winner === seat) strongWins++;
    }
    results['connect4-' + n] = { strongWinRate: Math.round(strongWins / G * 100) + '%' };
    assert.ok(strongWins / G > 1.5 / n, `${n}人コネクトフォー: つよいが よわい より多く勝つ ${strongWins}/${G}`);
  }
}
// 3〜4人のリバーシ: 隅を取る・次の人に隅を渡さない・つよい1人が よわい2人より多く勝つ（角でもう1手でも）
if (on('reversi')) {
  const base = R.init({ rules: { players: 3 } });
  const at = (o) => ({ ...base, board: Object.assign(Array(64).fill(null), o), turn: 0 });
  // 黒は 0（隅）・12・34 で白を挟める。隅を取る
  let w = at({ 9: 1, 18: 0, 27: 1, 28: 2, 35: 2, 36: 0, 20: 1 });
  for (let k = 0; k < 10; k++) assert.equal(R.cpu(w, 0, lv('strong')), 0, '3人リバーシ: 隅を取る');
  // 置いた後の石の点数だけなら 43 を選ぶが、43 に置くと次の白が隅を取れるようになる局面（機械で探した）
  w = at({ 11: 0, 20: 0, 21: 1, 27: 0, 28: 2, 29: 1, 35: 2, 36: 1, 37: 1, 42: 2, 44: 2, 45: 0, 49: 2 });
  for (let k = 0; k < 20; k++) assert.notEqual(R.cpu(w, 0, lv('strong')), 43, '3人リバーシ: 次の人に隅を渡さない');
  // 角でもう1手では、つよいの勝ちが 3人 7割ほど・4人 5割強（隅の値打ちが上がるので差が広がる）
  // 4人（角でもう1手なし）は つよいの勝ちが 42% で基準（37.5%）との差が小さいので多く打つ（1局 4ミリ秒ほど）
  for (const [n, corner, G] of [[3, false, 240], [4, false, 1200], [3, true, 150], [4, true, 150]]) {
    const id = 'reversi-' + n + (corner ? '-corner' : '');
    let strongWins = 0;
    for (let g = 0; g < G; g++) {
      const seat = g % n;
      let x = R.init({ rules: { players: n, corner } });
      let guard = 0;
      while (!R.result(x)) {
        const t0 = performance.now();
        const m = R.cpu(x, x.turn, { players: n, corner, cpu: x.turn === seat ? 'strong' : 'weak' });
        const ms = performance.now() - t0;
        if (ms > slowest.ms) slowest = { ms, id };
        x = R.apply(x, m);
        assert.ok(x, id + ': 反則を出さない');
        assert.ok(++guard <= 64);
      }
      if (R.result(x).winner === seat) strongWins++;
    }
    results[id] = { strongWinRate: Math.round(strongWins / G * 100) + '%' };
    assert.ok(strongWins / G > 1.5 / n, `${id}: つよいが よわい より多く勝つ ${strongWins}/${G}`);
  }
}

// 五目並べ・点と線: 反則を出さない・強さの順に勝ち越す（rules を渡せる版の duel。席ごとの強さ）
{
  const { gomoku: G, dots: D } = GAMES;
  const play = (g, rules, levels) => {
    let x = g.init(rules.gold || rules.blocks || g.id === 'shio' ? { rules, seed: Math.floor(Math.random() * 1e9) } : { rules }); // 金の四角・五目並べのじゃま石・満ち潮の島の高さは対局ごとに変える
    let guard = 0;
    while (!g.result(x)) {
      const p = g.turn(x);
      const t0 = performance.now();
      const m = g.cpu(x, p, { ...rules, cpu: levels[p] });
      const ms = performance.now() - t0;
      if (ms > slowest.ms) slowest = { ms, id: `${g.id}:${levels[p]}` };
      x = g.apply(x, m);
      assert.ok(x, `${g.id} の CPU（${levels[p]}）が反則の手 ${m} を出した`);
      assert.ok(++guard <= 400, g.id + ' が終わらない');
    }
    return g.result(x).winner;
  };
  // 五目並べ: 4つ並んだら止める・5つ目を置けるなら置く
  if (on('gomoku')) {
  let x = G.init();
  for (const m of [112, 0, 113, 1, 114, 2, 115]) x = G.apply(x, m); // 黒が 7段目の列7〜10に4つ（両端が空いている）。白の番
  for (let k = 0; k < 10; k++) assert.ok([111, 116].includes(G.cpu(x, 1, lv('weak'))), '五目並べ: よわいでも五をふさぐ');
  x = G.apply(x, 111);
  for (let k = 0; k < 10; k++) assert.equal(G.cpu(x, 0, lv('weak')), 116, '五目並べ: 5つ目を置ける所に置く');
  }
  // 点と線: 取れる四角は取る（つよい）・3辺目を渡さない
  if (on('dots')) {
  let y = D.init();
  for (const m of [0, 4, 20]) y = D.apply(y, m); // 左上の四角が3辺。青の番
  for (let k = 0; k < 10; k++) assert.equal(D.cpu(y, 1, lv('strong')), 21, '点と線: 4辺目を引いて四角を取る');
  y = D.init();
  for (const m of [0, 4]) y = D.apply(y, m); // 左上の四角が2辺。20・21を引くと3辺目になる
  for (let k = 0; k < 20; k++) assert.ok(![20, 21].includes(D.cpu(y, 0, lv('strong'))), '点と線: 3辺目を引かない');
  }

  // 対局数は2つの組み合わせで同じ数か、[ふつう-よわい, つよい-ふつう（3人以上は つよい-よわい）]。決め方は上の「強い方が勝ち越す」と同じ。
  // 差の小さいもの: 海戦の ふつう-よわい（2400局を48回測って平均 55.4%・1回ごとのばらつき 1.0%。合格の線は約52.4%。2400局で1回落ちたので 4800局にした。2026-12-23）・五目並べの つよい-ふつう（引き分けが3〜5割）・はさみ取りの ふつう-よわい（勝ち 57%）・入れ替えの点と線の つよい-ふつう（勝ち 36% 負け 26%）
  for (const [g, rules, n, counts, id] of [[G, {}, 2, [80, 500], 'gomoku'], [D, {}, 2, 100, 'dots'], [D, { players: 3 }, 3, 90, 'dots-3'], [D, { players: 4 }, 4, 80, 'dots-4'], [GAMES.mancala, {}, 2, 60, 'mancala'], [GAMES.mancala, { players: 3 }, 3, 60, 'mancala-3'], [GAMES.mancala, { players: 4 }, 4, 30, 'mancala-4p'], [GAMES.kaisen, {}, 2, [4800, 300], 'kaisen'], [GAMES.kaisen, { size: 8 }, 2, [1000, 300], 'kaisen-8'], [GAMES.kaisen, { apart: 'on' }, 2, [1000, 300], 'kaisen-apart'], [GAMES.kaisen, { size: 8, apart: 'on' }, 2, 300, 'kaisen-8-apart'], [GAMES.kaisen, { salvo: 'on' }, 2, 300, 'kaisen-salvo'], [GAMES.kaisen, { size: 8, salvo: 'on' }, 2, 300, 'kaisen-8-salvo'],
    [G, { exact: true }, 2, [80, 260], 'gomoku-exact'], [G, { capture: true }, 2, [960, 100], 'gomoku-capture'], [G, { blocks: true }, 2, [80, 200], 'gomoku-blocks'], [G, { blocks: true, size: 13 }, 2, [80, 320], 'gomoku-blocks-13'], [D, { swap: true }, 2, [100, 1900], 'dots-swap'], [D, { gold: true }, 2, 100, 'dots-gold'], [GAMES.mancala, { nocap: true }, 2, 60, 'mancala-nocap'], [GAMES.mancala, { pits: 4 }, 2, 60, 'mancala-4'], [GAMES.mancala, { pits: 5 }, 2, 60, 'mancala-5'], [GAMES.hasami, {}, 2, 30, 'hasami'], [GAMES.hasami, { size: 7 }, 2, 30, 'hasami-7'],
    [GAMES.cube4, {}, 2, 30, 'cube4'], [GAMES.cube4, { free: true }, 2, 30, 'cube4-free'], // 立体四目並べ（2026-10-30）: ふつう-よわい 約83%・つよい-ふつう 約90% 勝つ（40局ずつの試算）ので30局で足りる
    // マンカラの4人（2026-12-23）。200局の実測で強い方の勝ち・ほかの3人の勝ち: ふつう-よわい 131・63、つよい-よわい 159・40（つよい-ふつう 68・118。4人の勝ち越しの線は約27%）
    // 3人（2026-10-30）。200〜300局の実測で、強い方の勝ち／弱い2人の勝ち: 五目並べ（4つ並べ）ふつう 28%／35%・つよい 30%／34%（引き分けが多く差が小さいので多め）、
    // 立体四目 72%／24%・つよい 82%／14%（重力なし 66%／11%・75%／5%）、はさみ将棋 70%／30%・つよい 100%／0%（7×7 もほぼ同じ）
    [G, { players: 3 }, 3, [480, 300], 'gomoku-3'], [GAMES.cube4, { players: 3 }, 3, 30, 'cube4-3'], [GAMES.cube4, { players: 3, free: true }, 3, 30, 'cube4-3-free'],
    [GAMES.hasami, { players: 3 }, 3, 30, 'hasami-3'], [GAMES.hasami, { players: 3, size: 7 }, 3, 30, 'hasami-3-7'],
    // かべ置きレース（2026-11-25）。120局の実測で強い方の勝ち: 2人 ふつう-よわい 78%・つよい-ふつう 82%（7×7 は 77%・78%）、3人 84%・88%、4人 52%・60%（4人の勝ち越しの線は約27%）
    [GAMES.kabe, {}, 2, 30, 'kabe'], [GAMES.kabe, { size: 7 }, 2, 30, 'kabe-7'], [GAMES.kabe, { players: 3 }, 3, 30, 'kabe-3'], [GAMES.kabe, { players: 4 }, 4, 40, 'kabe-4'],
    // 灯りの陣取り（2026-11-27）。120局の実測で強い方の勝ち: 2人 ふつう-よわい 89%・つよい-ふつう 78%、3人 63%・74%、4人 41%・58%（4人の勝ち越しの線は約14%）
    [GAMES.akari, {}, 2, 30, 'akari'], [GAMES.akari, { players: 3 }, 3, 30, 'akari-3'], [GAMES.akari, { players: 4 }, 4, 40, 'akari-4'],
    // 重さの手番（2026-11-27）。40局の実測で強い方の勝ち: ふつう-よわい 37・負け 3、つよい-ふつう 39・負け 0
    [GAMES.omosa, {}, 2, 30, 'omosa'],
    // 多数決の陣地（2026-11-27）。120局の実測で強い方の勝ち・負け: 2人 ふつう-よわい 103・12、つよい-ふつう（60局）37・0、3人 102・11・107・4、4人 93・15・102・11
    [GAMES.tasuu, {}, 2, 30, 'tasuu'], [GAMES.tasuu, { players: 3 }, 3, 30, 'tasuu-3'], [GAMES.tasuu, { players: 4 }, 4, 30, 'tasuu-4'],
    // 色うつり四目（2026-11-27）。実測で強い方の勝ち・負け・引き分け: ふつう-よわい 23・4・3（30局）、つよい-ふつう 6・0・14（20局。つよいどうしはほとんど引き分けになる遊び）
    [GAMES.utsuri, {}, 2, 30, 'utsuri'],
    // 矢印の盤（2026-11-30）。実測で強い方の勝ち・負け・引き分け: ふつう-よわい 18・0・2（20局）、つよい-ふつう 10・0・0（10局）。1局およそ70手
    [GAMES.yajirushi, {}, 2, [20, 10], 'yajirushi'],
    // 三すくみの駒（2026-11-30）。実測で強い方の勝ち・負け: ふつう-よわい 24・6（30局）、つよい（3手読み）-ふつう 19・1（20局）。つよいは4手読みで1手が最長1秒ほどなので局数を少なく
    [GAMES.sukumi, {}, 2, [30, 10], 'sukumi'],
    // 満ち潮の島（2026-11-30）。実測で強い方の勝ち・負け: 2人 ふつう-よわい 191・5（200局）、つよい-ふつう 101・41（200局。引き分け58）、
    // 3人（1番手が強い方・60局）ふつう-よわい 56・2・つよい-よわい 59・1、4人 57・3・53・5。つよいどうし・ふつうどうしは点がほぼ並び、引き分けが2〜4割
    [GAMES.shio, {}, 2, [30, 80], 'shio'], [GAMES.shio, { players: 3 }, 3, 30, 'shio-3'], [GAMES.shio, { players: 4 }, 4, 30, 'shio-4'],
    // 傾ける盤（2026-12-01）。実測で強い方の勝ち・負け（席を入れ替えた2組の合計）: 2人 ふつう-よわい 48・12（60局）、つよい-ふつう 49・11（60局）、
    // 3人（強い方の勝ち・弱い2人の勝ち。30局）ふつう-よわい 17・13・つよい-よわい 23・7、4人（40局）16・24・22・18
    [GAMES.katamuki, {}, 2, 30, 'katamuki'], [GAMES.katamuki, { players: 3 }, 3, 30, 'katamuki-3'], [GAMES.katamuki, { players: 4 }, 4, 40, 'katamuki-4'],
    // 光線の鏡（2026-12-01）。実測で強い方の勝ち・負け（席を入れ替えた2組の合計）: ふつう-よわい 77・3（80局）、つよい-ふつう 49・7（60局。引き分け4）
    [GAMES.kousen, {}, 2, 20, 'kousen']].filter(([g]) => on(g.id))) {
    // 3人以上の点と線は、つよいとふつうの差が小さい（適当に引く1割だけ）ので、よわいとの差だけを見る
    for (const [i, [a, b]] of (n === 2 ? [['normal', 'weak'], ['strong', 'normal']] : [['normal', 'weak'], ['strong', 'weak']]).entries()) {
      const games = Array.isArray(counts) ? counts[i] : counts;
      let aw = 0;
      let bw = 0;
      for (let k = 0; k < games; k++) {
        const seat = k % n; // 強い方の席を回す
        const levels = Array.from({ length: n }, (_, p) => (p === seat ? a : b));
        const w = play(g, rules, levels);
        if (w === seat) aw++; else if (w !== null) bw++;
      }
      results[`${id} ${a}-${b}`] = { win: aw, lose: bw, games };
      assert.ok(aw > (bw / (n - 1)) * 1.1, `${id}: ${a} が ${b} に勝ち越す（${aw} 対 ${bw}）`);
    }
  }
}

assert.ok(slowest.ms < 2000,`CPU の1手が遅すぎる（${slowest.id} ${Math.round(slowest.ms)}ms）`);
console.log('results', JSON.stringify(results));
console.log('slowest move', slowest.id, Math.round(slowest.ms) + 'ms');
const none = ONLY.filter((id) => !ran.has(id));
assert.ok(!none.length, `このゲームの CPU の確認はありません: ${none.join(', ')}`);
console.log(ONLY.length ? `ONLY OK（${ONLY.join('・')} だけ。コミットの前は引数なしで全部を流す）` : 'ALL OK');
